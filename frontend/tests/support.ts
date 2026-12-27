import { DatabaseSync } from 'node:sqlite';
import { LocalDatabase, type SqlDriver } from '@/core/database';
import { registerBatch, type BatchInput } from '@/core/batches';
import { newUuid } from '@/core/codes';
import { toIso } from '@/core/format';
import { migrate } from '@/core/schema';
import { Store } from '@/core/store';
import { NetworkError, SyncEngine, type PullPage, type PushOperation, type PushResult, type SyncApi } from '@/core/sync';
import type { Batch, Role, Session } from '@/core/types';

/** A real SQLite engine. Pass a file path to test what survives closing the app. */
export function nodeDriver(path = ':memory:'): SqlDriver & { close(): void } {
  const db = new DatabaseSync(path);
  return {
    exec: async (sql) => db.exec(sql),
    run: async (sql, params = []) => ({ changes: Number(db.prepare(sql).run(...params).changes) }),
    all: async <T>(sql: string, params: (string | number | null)[] = []) => db.prepare(sql).all(...params).map((row) => ({ ...row })) as T[],
    close: () => db.close(),
  };
}

export const user = (role: Role = 'administrator', uuid = newUuid()): Session => ({ uuid, name: 'Tester', email: 't@test.local', role });
export const hoursAgo = (h: number): string => toIso(new Date(Date.now() - h * 3600_000));

export async function device(session: Session, path?: string) {
  const driver = nodeDriver(path);
  const db = new LocalDatabase(driver);
  await migrate(db);
  const store = new Store(db, 'test-device', () => session);
  return { db, store, driver, session };
}

export type Device = Awaited<ReturnType<typeof device>>;

/** Reference data as if it had been synchronized earlier. */
export async function world({ store, db }: Device, capacity = 1000) {
  const id = { species: newUuid(), operator: newUuid(), sea: newUuid(), port: newUuid(), storeA: newUuid(), storeB: newUuid(), facilityA: newUuid(), facilityB: newUuid(), buyer: newUuid() };
  await db.write(async () => {
    await store.insert('fish_species', id.species, { common_name: 'Tulingan', scientific_name: 'Auxis thazard' });
    await store.insert('operators', id.operator, { name: 'Fisher', operator_type: 'individual' });
    for (const [uuid, name, type] of [[id.sea, 'Bay', 'catch_area'], [id.port, 'Port', 'landing_site'], [id.storeA, 'Cold A', 'storage'], [id.storeB, 'Cold B', 'storage'], [id.buyer, 'Market', 'delivery_destination']]) await store.insert('locations', uuid, { name, type, latitude: 13.2, longitude: 120.6 });
    await store.insert('storage_facilities', id.facilityA, { code: 'A', name: 'Cold A', location_uuid: id.storeA, storage_type: 'cold_room', capacity_kg: capacity });
    await store.insert('storage_facilities', id.facilityB, { code: 'B', name: 'Cold B', location_uuid: id.storeB, storage_type: 'cold_room', capacity_kg: capacity });
    for (const table of ['fish_species', 'operators', 'locations', 'storage_facilities']) await db.run(`UPDATE ${table} SET sync_status = 'synced', version = 1, server_id = local_id`);
  });
  const input = (extra: Partial<BatchInput> = {}): BatchInput => ({ species_uuid: id.species, operator_uuid: id.operator, vessel_uuid: null, caught_at: hoursAgo(6), quantity_kg: 100, origin_location_uuid: id.sea, landing_location_uuid: id.port, product_condition: 'fresh_chilled', remarks: null, ...extra });
  return { ...id, input, batch: (extra: Partial<BatchInput> = {}): Promise<Batch> => registerBatch(store, input(extra), true) };
}

/** A stand-in server that remembers operation IDs like the real one and can lose requests or replies. */
export class FakeApi implements SyncApi {
  records = new Map<string, Record<string, unknown>>();
  seen = new Map<string, PushResult>();
  pushes: PushOperation[][] = [];
  changes: PullPage['records'] = [];
  fail: ('before' | 'after')[] = [];
  answer: ((op: PushOperation) => Partial<PushResult> | null) | null = null;

  async push(_device: string, operations: PushOperation[]): Promise<PushResult[]> {
    const failure = this.fail.shift();
    if (failure === 'before') throw new NetworkError('lost request');
    this.pushes.push(operations);
    const results = operations.map((op): PushResult => {
      const known = this.seen.get(op.op_id);
      if (known) return { ...known, status: known.status === 'applied' ? 'duplicate' : known.status };
      const custom = this.answer?.(op);
      let result: PushResult;
      if (custom) result = { op_id: op.op_id, status: 'rejected', ...custom };
      else {
        const old = this.records.get(op.uuid);
        const version = op.action === 'create' ? 1 : Number(old?.version ?? 0) + 1;
        const record = { ...old, ...op.payload, id: 1, uuid: op.uuid, version, created_at: op.created_at, updated_at: op.created_at };
        this.records.set(op.uuid, record);
        result = { op_id: op.op_id, status: 'applied', version, server_id: 1, record };
      }
      this.seen.set(op.op_id, result);
      return result;
    });
    if (failure === 'after') throw new NetworkError('lost reply');
    return results;
  }

  async pull(_device: string, cursor: number): Promise<PullPage> {
    return { records: this.changes.slice(cursor), cursor: this.changes.length, has_more: false, server_time: toIso(new Date()) };
  }

  uploadPhoto = async (photo: { uuid: string; subject_uuid: string }) => ({ id: 9, uuid: photo.uuid, version: 1, subject_uuid: photo.subject_uuid });
  resolveConflict = async (uuid: string) => ({ id: 1, uuid, version: 5 });
}

export function engine(d: Device, api: SyncApi, onSignedOut?: () => void): SyncEngine {
  const sync = new SyncEngine(d.store, api, () => d.session, onSignedOut);
  sync.schedule = () => {}; // Tests decide when to synchronize.
  return sync;
}
