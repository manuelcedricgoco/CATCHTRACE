import type { LocalDatabase } from './database';
import { newUuid } from './codes';
import { toIso } from './format';
import { COLUMNS, type Entity } from './schema';
import { type Fields, type Store, toSql } from './store';
import type { Attachment, OutboxRow, Session } from './types';

/** The request never got an answer. Whether the server acted on it is unknown. */
export class NetworkError extends Error {}

/** The server answered with an error. */
export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string, readonly errors?: Record<string, string[]>, readonly body?: unknown) {
    super(message);
  }
}

export interface PushOperation { op_id: string; entity: string; action: string; uuid: string; base_version: number | null; payload: Fields; created_at: string }
export interface PushResult { op_id: string; status: 'applied' | 'duplicate' | 'conflict' | 'rejected' | 'error'; code?: string; message?: string; version?: number; server_id?: number; record?: Fields; conflict_uuid?: string }
export interface PullPage { records: { entity: string; record: Fields }[]; cursor: number; has_more: boolean; server_time: string }

export interface SyncApi {
  push(deviceId: string, operations: PushOperation[]): Promise<PushResult[]>;
  pull(deviceId: string, cursor: number, limit: number): Promise<PullPage>;
  uploadPhoto(photo: Attachment): Promise<Fields>;
  resolveConflict(uuid: string, keep: 'server' | 'client'): Promise<Fields>;
}

export type SyncPhase = 'idle' | 'syncing' | 'offline' | 'error' | 'signed_out';

export interface SyncState { phase: SyncPhase; lastSuccess: string | null; message: string | null; justFinished: { sent: number; received: number; conflicts: number; failed: number } | null }

const CHUNK = 25;
const PAGE = 500;
const RETRY_SECONDS = [5, 15, 30, 60, 120, 300];

/**
 * Sends queued changes, uploads photos, then fetches what changed elsewhere.
 *
 * Being "online" according to the device is only a hint for when to try. A sync counts as done when
 * the server has answered every step, and anything unanswered is tried again with growing pauses.
 */
export class SyncEngine {
  state: SyncState = { phase: 'idle', lastSuccess: null, message: null, justFinished: null };
  private running: Promise<void> | null = null;
  private again = false;
  private failures = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<(state: SyncState) => void>();
  private online = true;

  constructor(
    private store: Store,
    private api: SyncApi,
    private session: () => Session | null,
    private onSignedOut: () => void = () => {},
  ) {}

  private get db(): LocalDatabase {
    return this.store.db;
  }

  subscribe(listener: (state: SyncState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private set(change: Partial<SyncState>): void {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener(this.state));
  }

  setOnline(online: boolean): void {
    const returned = online && !this.online;
    this.online = online;
    if (!online) {
      this.cancelTimer();
      if (!this.running) this.set({ phase: 'offline', message: null });
    } else if (returned || this.state.phase === 'offline') {
      this.failures = 0;
      void this.sync();
    }
  }

  /** Syncs soon. Several quick saves end up in one request. */
  schedule(seconds = 1): void {
    this.cancelTimer();
    this.timer = setTimeout(() => void this.sync(), seconds * 1000);
  }

  stop(): void {
    this.cancelTimer();
  }

  private cancelTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Runs one sync at a time. A call during a run makes the run repeat, so late changes are included. */
  sync(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.loop().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async loop(): Promise<void> {
    do {
      this.again = false;
      await this.once();
    } while (this.again && this.state.phase === 'idle');
  }

  private async once(): Promise<void> {
    if (!this.session()) return;
    if (!this.online) {
      this.set({ phase: 'offline', message: null });
      return;
    }
    this.cancelTimer();
    const startedAt = toIso(new Date());
    const count = { sent: 0, received: 0, photos: 0, conflicts: 0, failed: 0 };
    this.set({ phase: 'syncing', message: null, justFinished: null });
    try {
      await this.push(count);
      await this.uploadPhotos(count);
      await this.pull(count);
      const finished = toIso(new Date());
      await this.db.write(() => this.db.setMeta('last_sync', finished));
      this.failures = 0;
      if (count.sent || count.received || count.photos || count.conflicts || count.failed) await this.remember(startedAt, count.failed || count.conflicts ? 'attention' : 'success', count, null);
      this.set({ phase: 'idle', lastSuccess: finished, justFinished: { ...count, sent: count.sent + count.photos } });
      this.schedule(60);
    } catch (error) {
      await this.db.write(() => this.db.run("UPDATE outbox SET status = 'pending' WHERE status = 'sending'"));
      if (error instanceof ApiError && (error.status === 401 || error.code === 'account_inactive')) {
        await this.remember(startedAt, 'failed', count, 'Your session ended. Sign in again to continue. Your changes are safe on this device.');
        this.set({ phase: 'signed_out', message: 'Your session ended. Sign in again.' });
        this.onSignedOut();
        return;
      }
      const message = error instanceof NetworkError ? 'The server could not be reached. Your changes are saved on this device.' : error instanceof ApiError ? error.message : 'Synchronization stopped because of an unexpected problem.';
      const pause = RETRY_SECONDS[Math.min(this.failures++, RETRY_SECONDS.length - 1)];
      // One entry per outage is enough. Repeating it at every retry would bury the useful ones.
      if (this.failures === 1) await this.remember(startedAt, 'failed', count, message);
      this.set({ phase: this.online ? 'error' : 'offline', message });
      if (this.online) this.schedule(pause);
    }
  }

  private async push(count: { sent: number; conflicts: number; failed: number }): Promise<void> {
    for (;;) {
      const chunk = await this.nextChunk();
      if (!chunk.length) return;
      await this.db.write(() => this.db.run(`UPDATE outbox SET status = 'sending', attempts = attempts + 1 WHERE id IN (${chunk.map((o) => o.id).join(',')})`));
      const results = await this.api.push(this.store.deviceId, chunk.map((o) => ({ op_id: o.op_id, entity: o.entity, action: o.action, uuid: o.uuid, base_version: o.base_version, payload: JSON.parse(o.payload), created_at: o.created_at })));
      const byId = new Map(results.map((r) => [r.op_id, r]));
      let serverTrouble = false;
      await this.db.write(async () => {
        for (const op of chunk) {
          const result = byId.get(op.op_id);
          if (!result || result.status === 'error') {
            serverTrouble = true;
            await this.db.run("UPDATE outbox SET status = 'pending', error_message = ? WHERE id = ?", [result?.message ?? null, op.id]);
          } else if (result.status === 'applied' || result.status === 'duplicate') {
            await this.accepted(op, result);
            count.sent++;
          } else if (result.status === 'conflict') {
            await this.db.run("UPDATE outbox SET status = 'conflict', error_code = ?, error_message = ?, conflict_uuid = ?, server_snapshot = ? WHERE id = ?", [result.code ?? null, result.message ?? null, result.conflict_uuid ?? null, JSON.stringify(result.record ?? null), op.id]);
            await this.store.settleStatus(op.entity as Entity, op.uuid);
            count.conflicts++;
          } else if (await this.rejected(op, result)) {
            count.failed++;
          }
        }
      });
      if (serverTrouble) throw new ApiError(500, 'The server could not process some changes. They will be tried again.');
    }
  }

  /**
   * Oldest changes first. A record appears once per request, because a second edit needs the version
   * the first one produces. Changes that build on a refused record wait until that is sorted out.
   */
  private async nextChunk(): Promise<OutboxRow[]> {
    const rows = await this.db.all<OutboxRow>("SELECT * FROM outbox WHERE user_uuid = ? ORDER BY id", [this.session()?.uuid ?? '']);
    const stuck = new Set(rows.filter((r) => r.status === 'failed' || r.status === 'conflict').map((r) => r.uuid));
    const chunk: OutboxRow[] = [];
    const inChunk = new Set<string>();
    for (const row of rows) {
      if (row.status !== 'pending') continue;
      const uses = [row.uuid, ...references(JSON.parse(row.payload))];
      if (uses.some((uuid) => stuck.has(uuid))) {
        stuck.add(row.uuid);
        continue;
      }
      if (inChunk.has(row.uuid)) break;
      inChunk.add(row.uuid);
      chunk.push(row);
      if (chunk.length === CHUNK) break;
    }
    return chunk;
  }

  private async accepted(op: OutboxRow, result: PushResult): Promise<void> {
    await this.db.run('DELETE FROM outbox WHERE id = ?', [op.id]);
    // A later edit of the same record was made on top of this one, so it now has a known base.
    await this.db.run('UPDATE outbox SET base_version = ? WHERE uuid = ? AND entity = ? AND base_version IS NULL', [result.version ?? null, op.uuid, op.entity]);
    if (result.record) await this.apply(op.entity as Entity, result.record);
    await this.store.settleStatus(op.entity as Entity, op.uuid);
  }

  /** @returns whether the user has to look at it */
  private async rejected(op: OutboxRow, result: PushResult): Promise<boolean> {
    const uses = references(JSON.parse(op.payload));
    const parent = uses.length ? await this.db.first(`SELECT 1 FROM outbox WHERE id < ? AND action = 'create' AND uuid IN (${uses.map(() => '?').join(',')})`, [op.id, ...uses]) : null;
    if (parent) {
      // Refused only because the record it belongs to is not on the server yet.
      await this.db.run("UPDATE outbox SET status = 'pending', op_id = ?, attempts = 0 WHERE id = ?", [newUuid(), op.id]);
      return false;
    }
    await this.db.run("UPDATE outbox SET status = 'failed', error_code = ?, error_message = ? WHERE id = ?", [result.code ?? null, result.message ?? 'The server did not accept this change.', op.id]);
    if (op.action !== 'create' && op.action !== 'update') {
      // Steps such as a dispatch change several records. They are taken back at once, so the
      // quantities on this device are right again.
      await this.store.undo(op);
      await this.db.run("UPDATE outbox SET undo = '[]' WHERE id = ?", [op.id]);
    }
    await this.store.settleStatus(op.entity as Entity, op.uuid);
    await this.refreshStages(op);
    return true;
  }

  private async refreshStages(op: OutboxRow): Promise<void> {
    if (op.entity === 'batch_movements') await this.store.refreshBatchStatus(JSON.parse(op.payload).batch_uuid);
    if (op.entity === 'deliveries') {
      for (const { batch_uuid } of await this.db.all<{ batch_uuid: string }>('SELECT DISTINCT batch_uuid FROM delivery_items WHERE delivery_uuid = ?', [op.uuid])) await this.store.refreshBatchStatus(batch_uuid);
    }
  }

  private async uploadPhotos(count: { photos: number; failed: number }): Promise<void> {
    const photos = await this.db.all<Attachment>("SELECT * FROM attachments WHERE server_id IS NULL AND sync_status = 'pending' AND created_by_uuid = ? AND local_uri IS NOT NULL AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.uuid = attachments.subject_uuid AND o.action = 'create') ORDER BY local_id", [this.session()?.uuid ?? '']);
    for (const photo of photos) {
      await this.db.write(() => this.db.run('UPDATE attachments SET upload_attempts = upload_attempts + 1 WHERE uuid = ?', [photo.uuid]));
      try {
        const record = await this.api.uploadPhoto(photo);
        await this.db.write(async () => {
          await this.apply('attachments', record);
          await this.store.patch('attachments', photo.uuid, { sync_status: 'synced', sync_error: null });
        });
        count.photos++;
      } catch (error) {
        if (!(error instanceof ApiError) || error.status === 401 || error.status === 429 || error.status >= 500) throw error;
        await this.db.write(() => this.store.patch('attachments', photo.uuid, { sync_status: 'failed', sync_error: error.message }));
        count.failed++;
      }
    }
  }

  private async pull(count: { received: number }): Promise<void> {
    for (;;) {
      const cursor = Number((await this.db.getMeta('cursor')) ?? 0);
      const page = await this.api.pull(this.store.deviceId, cursor, PAGE);
      if (page.records.length || page.cursor !== cursor) {
        await this.db.write(async () => {
          for (const { entity, record } of page.records) if (entity in COLUMNS) await this.apply(entity as Entity, record);
          // Stages that include movements still waiting on this device are worked out locally again.
          for (const { batch_uuid } of await this.db.all<{ batch_uuid: string }>("SELECT DISTINCT batch_uuid FROM batch_movements WHERE sync_status = 'pending'")) await this.store.refreshBatchStatus(batch_uuid);
          await this.db.setMeta('cursor', String(page.cursor));
        });
        count.received += page.records.length;
      }
      if (!page.has_more) return;
    }
  }

  /** Stores the server's copy, unless this device still has unsent changes to the same record. */
  private async apply(entity: Entity, record: Fields): Promise<void> {
    const waiting = await this.db.first('SELECT 1 FROM outbox WHERE uuid = ? AND entity = ?', [record.uuid as string, entity]);
    if (waiting) {
      await this.store.patch(entity, record.uuid as string, { server_id: record.id });
      return;
    }
    const names = Object.keys(COLUMNS[entity]).filter((name) => name in record);
    const row: Fields = { uuid: record.uuid, server_id: record.id, version: record.version, sync_status: 'synced', sync_error: null, device_id: record.device_id, created_by_uuid: record.created_by_uuid, created_at: record.created_at ?? toIso(new Date()), updated_at: record.updated_at ?? toIso(new Date()), deleted_at: record.deleted_at };
    for (const name of names) row[name] = record[name];
    const columns = Object.keys(row);
    // Not an upsert: SQLite checks NOT NULL first, so a partial record would be refused even for an existing row.
    const { changes } = await this.db.run(`UPDATE ${entity} SET ${columns.map((c) => `${c} = ?`).join(', ')} WHERE uuid = ?`, [...columns.map((c) => toSql(row[c])), record.uuid as string]);
    if (!changes) await this.db.run(`INSERT INTO ${entity} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, columns.map((c) => toSql(row[c])));
  }

  /** Needs a connection, because the server decides whether the record changed again meanwhile. */
  async resolve(op: OutboxRow, keep: 'server' | 'client'): Promise<void> {
    const record = await this.api.resolveConflict(op.conflict_uuid!, keep);
    await this.db.write(async () => {
      await this.db.run('DELETE FROM outbox WHERE id = ?', [op.id]);
      await this.apply(op.entity as Entity, record);
      await this.store.settleStatus(op.entity as Entity, op.uuid);
    });
    this.schedule(0);
  }

  private async remember(startedAt: string, outcome: string, count: { sent: number; received: number; photos: number; conflicts: number; failed: number }, message: string | null): Promise<void> {
    await this.db.write(async () => {
      await this.db.run('INSERT INTO sync_history (started_at, finished_at, outcome, sent, received, photos, conflicts, failed, message) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [startedAt, toIso(new Date()), outcome, count.sent, count.received, count.photos, count.conflicts, count.failed, message]);
      await this.db.run('DELETE FROM sync_history WHERE id NOT IN (SELECT id FROM sync_history ORDER BY id DESC LIMIT 200)');
    });
  }
}

/** UUIDs of other records that a payload points to. */
export function references(payload: unknown): string[] {
  if (Array.isArray(payload)) return payload.flatMap(references);
  if (payload === null || typeof payload !== 'object') return [];
  return Object.entries(payload).flatMap(([key, value]) => (typeof value === 'string' && key.endsWith('_uuid') && !key.endsWith('movement_uuid') ? [value] : typeof value === 'object' ? references(value) : []));
}
