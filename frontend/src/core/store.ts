import { newUuid } from './codes';
import type { LocalDatabase, SqlValue } from './database';
import { toIso } from './format';
import { COLUMNS, type Entity } from './schema';
import { RuleError, type OutboxRow, type Session, type SyncStatus } from './types';

export type Fields = Record<string, unknown>;
type UndoStep = { type: 'delete'; table: Entity; uuid: string } | { type: 'restore'; table: Entity; uuid: string; values: Fields };

export interface QueueInput {
  entity: Entity;
  action: string;
  uuid: string;
  /** Shown to the user in the sync centre, for example "Batch MBO-261227-7K3QF". */
  label: string;
  payload: Fields;
  undo?: UndoStep[];
  baseVersion?: number | null;
}

export const toSql = (value: unknown): SqlValue => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'object') return JSON.stringify(value);
  return value as string | number;
};

/**
 * Saves changes on the device and queues them for the server in the same transaction, so a change
 * is never stored without being queued or the other way round.
 */
export class Store {
  constructor(
    readonly db: LocalDatabase,
    readonly deviceId: string,
    private currentUser: () => Session | null,
  ) {}

  get user(): Session {
    const user = this.currentUser();
    if (!user) throw new RuleError('signed_out', 'Sign in to continue.');
    return user;
  }

  get now(): string {
    return toIso(new Date());
  }

  async insert(entity: Entity, uuid: string, values: Fields): Promise<void> {
    const row: Fields = { ...this.known(entity, values), uuid, version: 0, sync_status: 'pending', device_id: this.deviceId, created_by_uuid: this.user.uuid, created_at: this.now, updated_at: this.now };
    const names = Object.keys(row);
    await this.db.run(`INSERT INTO ${entity} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`, names.map((n) => toSql(row[n])));
  }

  async patch(entity: Entity, uuid: string, values: Fields): Promise<void> {
    const names = Object.keys(values);
    if (names.length) await this.db.run(`UPDATE ${entity} SET ${names.map((n) => `${n} = ?`).join(', ')} WHERE uuid = ?`, [...names.map((n) => toSql(values[n])), uuid]);
  }

  find<T>(entity: Entity, uuid: string | null | undefined): Promise<T | null> {
    return uuid ? this.db.first<T>(`SELECT * FROM ${entity} WHERE uuid = ? AND deleted_at IS NULL`, [uuid]) : Promise.resolve(null);
  }

  async get<T>(entity: Entity, uuid: string | null | undefined, message = 'This record is no longer on this device.'): Promise<T> {
    const row = await this.find<T>(entity, uuid);
    if (!row) throw new RuleError('not_found', message);
    return row;
  }

  async enqueue(input: QueueInput): Promise<void> {
    await this.db.run(
      'INSERT INTO outbox (op_id, user_uuid, entity, action, uuid, label, payload, undo, base_version, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [newUuid(), this.user.uuid, input.entity, input.action, input.uuid, input.label, JSON.stringify(input.payload), JSON.stringify(input.undo ?? []), input.baseVersion ?? null, this.now],
    );
  }

  /** Adds a simple record, such as an operator or a location. */
  async create(entity: Entity, values: Fields, label: string): Promise<string> {
    const uuid = newUuid();
    await this.db.write(async () => {
      await this.insert(entity, uuid, values);
      await this.enqueue({ entity, action: 'create', uuid, label, payload: values });
    });
    return uuid;
  }

  update(entity: Entity, uuid: string, changes: Fields, label: string): Promise<void> {
    return this.db.write(() => this.applyUpdate(entity, uuid, changes, label));
  }

  /** Call inside write(). */
  async applyUpdate(entity: Entity, uuid: string, changes: Fields, label: string): Promise<void> {
    const before = await this.get<Fields & { version: number }>(entity, uuid);
    const columns = this.known(entity, changes);
    await this.patch(entity, uuid, { ...columns, updated_at: this.now, sync_status: 'pending', sync_error: null });

    const waiting = await this.db.all<OutboxRow>("SELECT * FROM outbox WHERE uuid = ? AND entity = ? AND action IN ('create', 'update') ORDER BY id DESC", [uuid, entity]);
    const last = waiting[0];
    // An operation that may already have reached the server must not change: the server would treat
    // it as a repeat and ignore the new content. Only untouched or refused operations are extended.
    const extendable = last && ((last.status === 'pending' && last.attempts === 0) || last.status === 'failed');
    if (extendable) {
      await this.db.run("UPDATE outbox SET payload = ?, op_id = ?, status = 'pending', attempts = 0, error_code = NULL, error_message = NULL WHERE id = ?", [JSON.stringify({ ...JSON.parse(last.payload), ...changes }), newUuid(), last.id]);
      return;
    }
    if (last?.status === 'conflict') throw new RuleError('conflict_open', 'Resolve the conflict on this record first.');
    const restore = Object.fromEntries(Object.keys(columns).map((name) => [name, before[name]]));
    // With an earlier change still on its way, the version is filled in once that one is confirmed.
    await this.enqueue({ entity, action: 'update', uuid, label, payload: changes, undo: [{ type: 'restore', table: entity, uuid, values: restore }], baseVersion: last ? null : before.version });
  }

  async remove(entity: Entity, uuid: string, label: string): Promise<void> {
    await this.db.write(async () => {
      const record = await this.get<Fields & { version: number }>(entity, uuid);
      const waiting = await this.db.all<OutboxRow>('SELECT * FROM outbox WHERE uuid = ? AND entity = ? ORDER BY id', [uuid, entity]);
      if (waiting[0]?.action === 'create' && waiting[0].status !== 'sending' && waiting[0].attempts === 0) {
        await this.discardCreate(waiting[0]); // The server never saw it, so nothing needs to be sent.
        return;
      }
      await this.patch(entity, uuid, { deleted_at: this.now, sync_status: 'pending' });
      await this.enqueue({ entity, action: 'delete', uuid, label, payload: {}, undo: [{ type: 'restore', table: entity, uuid, values: { deleted_at: null } }], baseVersion: waiting.length ? null : record.version });
    });
  }

  /** Sends a refused change again as a new operation. */
  async retry(id: number): Promise<void> {
    await this.db.write(async () => {
      const op = await this.queued(id);
      await this.db.run("UPDATE outbox SET op_id = ?, status = 'pending', attempts = 0, error_code = NULL, error_message = NULL WHERE id = ?", [newUuid(), id]);
      await this.patch(op.entity as Entity, op.uuid, { sync_status: 'pending', sync_error: null });
      if (op.entity === 'batch_movements') await this.refreshStatusOf(op.uuid);
    });
  }

  /** Gives up a change that the server refused and restores what was there before. */
  async discard(id: number): Promise<void> {
    await this.db.write(async () => {
      const op = await this.queued(id);
      if (op.action === 'create') {
        await this.discardCreate(op);
        return;
      }
      await this.undo(op);
      await this.db.run('DELETE FROM outbox WHERE id = ?', [id]);
      await this.settleStatus(op.entity as Entity, op.uuid);
    });
  }

  async undo(op: Pick<OutboxRow, 'undo'>): Promise<void> {
    for (const step of JSON.parse(op.undo) as UndoStep[]) {
      if (step.type === 'delete') await this.db.run(`DELETE FROM ${step.table} WHERE uuid = ?`, [step.uuid]);
      else await this.patch(step.table, step.uuid, step.values);
    }
  }

  /** Works out a record's sync state from what is still queued for it. */
  async settleStatus(entity: Entity, uuid: string): Promise<void> {
    const open = await this.db.all<Pick<OutboxRow, 'status' | 'error_message'>>("SELECT status, error_message FROM outbox WHERE uuid = ? AND entity = ? ORDER BY CASE status WHEN 'conflict' THEN 0 WHEN 'failed' THEN 1 ELSE 2 END", [uuid, entity]);
    const status: SyncStatus = !open.length ? 'synced' : open[0].status === 'conflict' || open[0].status === 'failed' ? open[0].status : 'pending';
    await this.patch(entity, uuid, { sync_status: status, sync_error: open[0]?.error_message ?? null });
  }

  /** The batch stage follows from where its fish is. Mirrors StockService::refreshStatus on the server. */
  async refreshBatchStatus(batchUuid: string): Promise<void> {
    const rows = await this.db.all<{ state: string; type: string }>('SELECT p.state, l.type FROM batch_positions p LEFT JOIN locations l ON l.uuid = p.location_uuid WHERE p.batch_uuid = ?', [batchUuid]);
    const has = (state: string, type?: string) => rows.some((r) => r.state === state && (!type || r.type === type));
    const status = has('in_transit') ? 'in_transit'
      : !has('on_hand') ? 'delivered'
      : has('delivered') ? 'partially_delivered'
      : has('on_hand', 'storage') ? 'in_storage'
      : has('on_hand', 'landing_site') ? 'landed'
      : 'registered';
    await this.patch('catch_batches', batchUuid, { status });
  }

  private async refreshStatusOf(movementUuid: string): Promise<void> {
    const movement = await this.db.first<{ batch_uuid: string }>('SELECT batch_uuid FROM batch_movements WHERE uuid = ?', [movementUuid]);
    if (movement) await this.refreshBatchStatus(movement.batch_uuid);
  }

  private async queued(id: number): Promise<OutboxRow> {
    const op = await this.db.first<OutboxRow>('SELECT * FROM outbox WHERE id = ?', [id]);
    if (!op) throw new RuleError('not_found', 'This change was already handled.');
    if (op.status === 'sending') throw new RuleError('sending', 'This change is being sent. Try again in a moment.');
    return op;
  }

  private async discardCreate(op: OutboxRow): Promise<void> {
    const dependents = await this.db.all<{ label: string }>('SELECT label FROM outbox WHERE id <> ? AND uuid <> ? AND payload LIKE ?', [op.id, op.uuid, `%${op.uuid}%`]);
    if (dependents.length) throw new RuleError('has_dependents', `Other changes depend on this one. Discard these first: ${dependents.map((d) => d.label).join(', ')}.`);
    const batches = op.entity === 'batch_movements' ? await this.db.all<{ batch_uuid: string }>('SELECT batch_uuid FROM batch_movements WHERE uuid = ?', [op.uuid]) : [];
    await this.db.run(`DELETE FROM ${op.entity} WHERE uuid = ?`, [op.uuid]);
    await this.undo(op);
    await this.db.run('DELETE FROM outbox WHERE uuid = ? AND entity = ?', [op.uuid, op.entity]);
    await this.db.run('DELETE FROM attachments WHERE subject_uuid = ? AND server_id IS NULL', [op.uuid]);
    for (const { batch_uuid } of batches) await this.refreshBatchStatus(batch_uuid);
  }

  private known(entity: Entity, values: Fields): Fields {
    return Object.fromEntries(Object.entries(values).filter(([name]) => name in COLUMNS[entity]));
  }
}
