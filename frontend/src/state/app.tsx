import '@/platform/crypto';
import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from 'expo-network';
import { createContext, use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { ApiClient } from '@/core/api';
import { newUuid } from '@/core/codes';
import { LocalDatabase } from '@/core/database';
import { migrate } from '@/core/schema';
import { Store } from '@/core/store';
import { ApiError, NetworkError, SyncEngine, type SyncState } from '@/core/sync';
import type { Session } from '@/core/types';
import { DEFAULT_API_URL } from '@/platform/config';
import { photoFile } from '@/platform/files';
import { openDriver } from '@/platform/sqlite';
import { readToken, saveToken } from '@/platform/token';

export interface Services { db: LocalDatabase; store: Store; api: ApiClient; sync: SyncEngine }

type Boot = { step: 'starting' } | { step: 'waiting' } | { step: 'failed'; message: string } | { step: 'ready' };

interface AppValue {
  boot: Boot;
  session: Session | null;
  /** The server ended the session. Local work stays available until the user signs in again. */
  expired: boolean;
  online: boolean;
  serverUrl: string;
  /** Throws `OtherServerError` while this device holds unsent work for another server, unless told to discard it. */
  signIn(email: string, password: string, discardUnsent?: boolean): Promise<void>;
  createFirstAccount(input: { name: string; email: string; password: string }, discardUnsent?: boolean): Promise<void>;
  signOut(): Promise<void>;
  setServerUrl(url: string): Promise<void>;
}

const AppContext = createContext<AppValue | null>(null);
const ServicesContext = createContext<Services | null>(null);

export const DEVICE_NAME = Platform.select({ web: 'Web browser', android: 'Android device', default: 'Mobile device' });

// A network check that fails to answer must not stop syncing, so only a clear "no" counts as offline.
const isOnline = (state: NetworkState) => state.isConnected !== false && state.isInternetReachable !== false;
// Without internet the server may still be reachable on the local network.
const LOCAL_SERVER = /^https?:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

/** The live values behind the services. Kept outside React state because sync reads them mid-request. */
interface Live { session: Session | null; token: string | null; serverUrl: string }

export function AppProvider({ children }: { children: ReactNode }) {
  const [boot, setBoot] = useState<Boot>({ step: 'starting' });
  const [services, setServices] = useState<Services | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [expired, setExpired] = useState(false);
  const [online, setOnline] = useState(true);
  const [serverUrl, setUrl] = useState(DEFAULT_API_URL);
  const live = useRef<Live>({ session: null, token: null, serverUrl: DEFAULT_API_URL });

  useEffect(() => {
    let cancelled = false;
    const cleanups: (() => void)[] = [];
    (async () => {
      const db = new LocalDatabase(await openDriver(() => !cancelled && setBoot({ step: 'waiting' })));
      await migrate(db);
      let deviceId = await db.getMeta('device_id');
      if (!deviceId) {
        deviceId = newUuid();
        await db.write(() => db.setMeta('device_id', deviceId));
      }
      const saved = await db.getMeta('session');
      live.current = { session: saved ? (JSON.parse(saved) as Session) : null, token: await readToken(), serverUrl: (await db.getMeta('server_url')) ?? DEFAULT_API_URL };
      const store = new Store(db, deviceId, () => live.current.session);
      const api = createApi(live, deviceId);
      const sync = new SyncEngine(store, api, () => live.current.session, () => setExpired(true));
      sync.state.lastSuccess = await db.getMeta('last_sync');
      if (cancelled) return;

      const applyNetwork = (state: NetworkState) => {
        const reachable = isOnline(state) || (state.isConnected !== false && LOCAL_SERVER.test(live.current.serverUrl)) || /^https?:\/\/(localhost|127\.)/.test(live.current.serverUrl);
        setOnline(reachable);
        sync.setOnline(reachable);
      };
      const network = addNetworkStateListener(applyNetwork);
      const foreground = AppState.addEventListener('change', (state) => state === 'active' && live.current.session && void sync.sync());
      const written = db.onChange(async () => {
        const waiting = await db.first("SELECT 1 FROM outbox WHERE status = 'pending' AND attempts = 0 LIMIT 1");
        if (waiting && sync.state.phase === 'idle') sync.schedule(1);
      });
      cleanups.push(() => network.remove(), () => foreground.remove(), written, () => sync.stop());

      setServices({ db, store, api, sync });
      setSession(live.current.session);
      setUrl(live.current.serverUrl);
      setBoot({ step: 'ready' });
      applyNetwork(await getNetworkStateAsync().catch(() => ({})));
      if (live.current.session) void sync.sync();
    })().catch((error: Error) => !cancelled && setBoot({ step: 'failed', message: error.message }));
    return () => {
      cancelled = true;
      cleanups.forEach((stop) => stop());
    };
  }, []);

  const value = useMemo<AppValue>(() => {
    const begin = async (result: { user: Session; token?: string }, installation: string) => {
      const { db, sync } = services!;
      const { uuid, name, email, role } = result.user;
      const user: Session = { uuid, name, email, role };
      const [previousRole, previousInstallation] = [await db.getMeta('last_role'), await db.getMeta('installation_id')];
      if (previousInstallation && previousInstallation !== installation) await clearLocalRecords(db);
      await saveToken(result.token ?? null);
      live.current = { ...live.current, session: user, token: result.token ?? null };
      await db.write(async () => {
        await db.setMeta('session', JSON.stringify(user));
        await db.setMeta('installation_id', installation);
        await db.setMeta('signed_out_offline', null);
        // Roles see different details, so the local copy is fetched again for this role.
        if (previousRole !== role) await db.setMeta('cursor', '0');
        await db.setMeta('last_role', role);
      });
      setSession(user);
      setExpired(false);
      void sync.sync();
    };
    /** Refuses to mix records of two servers. Unsent work is thrown away only when the user says so. */
    const checkInstallation = async (discardUnsent = false): Promise<string> => {
      const { db, api } = services!;
      const { installation_id } = await api.status();
      const known = await db.getMeta('installation_id');
      if (known && known !== installation_id && !discardUnsent) {
        const waiting = await db.first<{ n: number }>('SELECT (SELECT COUNT(*) FROM outbox) + (SELECT COUNT(*) FROM attachments WHERE server_id IS NULL AND deleted_at IS NULL) AS n');
        if (waiting?.n) throw new OtherServerError(waiting.n);
      }
      return installation_id;
    };
    return {
      boot, session, expired, online, serverUrl,
      async signIn(email, password, discardUnsent) {
        const installation = await checkInstallation(discardUnsent);
        await begin(await services!.api.login({ email, password, device_name: DEVICE_NAME }), installation);
      },
      async createFirstAccount(input, discardUnsent) {
        const installation = await checkInstallation(discardUnsent);
        await begin(await services!.api.setup({ ...input, device_name: DEVICE_NAME }), installation);
      },
      async signOut() {
        const { api, db, sync } = services!;
        sync.stop();
        let reached = true;
        await api.logout().catch((error) => { reached = !(error instanceof NetworkError); });
        await saveToken(null);
        live.current = { ...live.current, session: null, token: null };
        await db.write(async () => {
          await db.setMeta('session', null);
          await db.setMeta('signed_out_offline', reached ? null : '1');
        });
        setExpired(false);
        setSession(null);
      },
      async setServerUrl(url) {
        const { db } = services!;
        await db.write(() => db.setMeta('server_url', url));
        live.current = { ...live.current, serverUrl: url };
        setUrl(url);
      },
    };
  }, [boot, session, expired, online, serverUrl, services]);

  // Signing out without a connection leaves the browser cookie valid. It is ended at the next chance.
  useEffect(() => {
    if (!services || session || !online) return;
    void services.db.getMeta('signed_out_offline').then(async (flag) => {
      if (!flag) return;
      const done = await services.api.logout().then(() => true, (error) => error instanceof ApiError);
      if (done) await services.db.write(() => services.db.setMeta('signed_out_offline', null));
    });
  }, [services, session, online]);

  return (
    <AppContext value={value}>
      <ServicesContext value={services}>{children}</ServicesContext>
    </AppContext>
  );
}

function createApi(live: { current: Live }, deviceId: string): ApiClient {
  return new ApiClient({ baseUrl: () => live.current.serverUrl, web: Platform.OS === 'web', deviceId, token: () => live.current.token, photoFile });
}

/** This device still holds entries that belong to another server, or to data the server no longer has. */
export class OtherServerError extends Error {
  constructor(readonly unsent: number) {
    super(`This device still holds ${unsent} unsent ${unsent === 1 ? 'entry' : 'entries'} for another server.`);
  }
}

async function clearLocalRecords(db: LocalDatabase): Promise<void> {
  const tables = await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT IN ('meta', 'sqlite_sequence')");
  await db.write(async () => {
    for (const { name } of tables) await db.run(`DELETE FROM ${name}`);
    await db.setMeta('cursor', '0');
    await db.setMeta('last_sync', null);
  });
}

export function useApp(): AppValue {
  const value = use(AppContext);
  if (!value) throw new Error('useApp needs AppProvider.');
  return value;
}

export function useServices(): Services {
  const value = use(ServicesContext);
  if (!value) throw new Error('The local database is not open yet.');
  return value;
}

/** For screens behind the sign-in, where a user is always present. */
export function useUser(): Session {
  const { session } = useApp();
  if (!session) throw new Error('Nobody is signed in.');
  return session;
}

export function useSyncState(): SyncState {
  const { sync } = useServices();
  const [state, setState] = useState(sync.state);
  useEffect(() => sync.subscribe(setState), [sync]);
  return state;
}
