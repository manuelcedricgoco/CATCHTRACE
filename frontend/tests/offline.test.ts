import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { available, editBatch, onHand, recordMovement, registerBatch } from '@/core/batches';
import { cancelDelivery, confirmDelivery, dispatchDelivery, scheduleDelivery } from '@/core/deliveries';
import { recordInspection, recordTemperature } from '@/core/monitoring';
import { ApiError } from '@/core/sync';
import type { Batch, Delivery, DeliveryItem, OutboxRow } from '@/core/types';
import { device, engine, FakeApi, hoursAgo, user, world, type Device } from './support';

let d: Device;
let w: Awaited<ReturnType<typeof world>>;
let api: FakeApi;

beforeEach(async () => {
  d = await device(user());
  w = await world(d);
  api = new FakeApi();
});

const outbox = () => d.db.all<OutboxRow>('SELECT * FROM outbox ORDER BY id');
const batchRow = async (uuid: string) => (await d.db.first<Batch>('SELECT * FROM catch_batches WHERE uuid = ?', [uuid]))!;
const ledger = async (uuid: string) => Object.fromEntries((await d.db.all<{ state: string; kg: number }>('SELECT state, SUM(quantity_kg) AS kg FROM batch_positions WHERE batch_uuid = ? GROUP BY state ORDER BY state', [uuid])).map((r) => [r.state, r.kg]));
const move = (batch: Batch, type: 'landing' | 'storage' | 'transfer', from: string, to: string, kg: number, h: number, extra = {}) => recordMovement(d.store, { batch_uuid: batch.uuid, type, source_location_uuid: from, destination_location_uuid: to, quantity_kg: kg, moved_at: hoursAgo(h), remarks: null, ...extra });
const stored = async (kg = 100) => {
  const batch = await w.batch({ quantity_kg: kg });
  await move(batch, 'landing', w.sea, w.port, kg, 5);
  await move(batch, 'storage', w.port, w.storeA, kg, 4);
  return batch;
};
const code = (promise: Promise<unknown>) => promise.then(() => 'ok', (e) => e.code ?? String(e));

describe('working without a connection', () => {
  it('registers a batch and can read it back', async () => {
    const batch = await registerBatch(d.store, w.input({ quantity_kg: 42.5 }));
    expect(batch).toMatchObject({ quantity_kg: 42.5, status: 'registered', sync_status: 'pending', server_id: null });
    expect(await ledger(batch.uuid)).toEqual({ on_hand: 42.5 });
    expect(await outbox()).toMatchObject([{ entity: 'catch_batches', action: 'create', status: 'pending' }]);
  });

  it('keeps everything after the app is closed, including a request that was cut off', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ct-'));
    const file = join(dir, 'local.db');
    const first = await device(user(), file);
    const batch = await (await world(first)).batch();
    await first.db.write(() => first.db.run("UPDATE outbox SET status = 'sending', attempts = 1"));
    first.driver.close();
    const second = await device(first.session, file);
    expect(await second.store.find('catch_batches', batch.uuid)).toMatchObject({ batch_code: batch.batch_code });
    expect(await second.db.all('SELECT status, attempts FROM outbox')).toEqual([{ status: 'pending', attempts: 1 }]);
    second.driver.close();
    rmSync(dir, { recursive: true });
  });

  it('warns about a probable duplicate', async () => {
    const input = w.input();
    await registerBatch(d.store, input);
    expect(await code(registerBatch(d.store, input))).toBe('possible_duplicate');
    expect(await code(registerBatch(d.store, input, true))).toBe('ok');
  });

  it('applies the movement rules', async () => {
    const batch = await stored();
    expect(await code(move(batch, 'transfer', w.storeA, w.storeB, 100.001, 1))).toBe('insufficient_quantity');
    expect(await code(move(batch, 'landing', w.port, w.sea, 1, 1))).toBe('invalid_transition');
    expect(await code(move(batch, 'transfer', w.storeA, w.storeA, 1, 1))).toBe('invalid_transition');
    expect(await code(move(batch, 'transfer', w.storeA, w.storeB, 1, 5))).toBe('before_arrival');
    await move(batch, 'transfer', w.storeA, w.storeB, 30.1, 1);
    expect([await onHand(d.store, batch.uuid, w.storeA), await onHand(d.store, batch.uuid, w.storeB)]).toEqual([69.9, 30.1]);
    expect(await code(editBatch(d.store, batch.uuid, w.input({ quantity_kg: 5 })))).toBe('batch_locked');
  });

  it('asks for authorization above capacity', async () => {
    d = await device(user());
    w = await world(d, 60);
    const batch = await w.batch();
    await move(batch, 'landing', w.sea, w.port, 100, 5);
    expect(await code(move(batch, 'storage', w.port, w.storeA, 80, 4))).toBe('capacity_exceeded');
    d.session.role = 'operator';
    expect(await code(move(batch, 'storage', w.port, w.storeA, 80, 4, { override_reason: 'No space' }))).toBe('capacity_exceeded');
    d.session.role = 'administrator';
    expect(await code(move(batch, 'storage', w.port, w.storeA, 80, 4, { override_reason: 'No space' }))).toBe('ok');
  });

  it('reconciles a partly accepted delivery', async () => {
    const batch = await stored();
    const uuid = await scheduleDelivery(d.store, { recipient_name: 'Stall', recipient_contact: null, destination_location_uuid: w.buyer, vehicle: null, scheduled_at: hoursAgo(1), remarks: null, items: [{ batch_uuid: batch.uuid, source_location_uuid: w.storeA, quantity_kg: 60 }] });
    expect(await available(d.store, batch.uuid, w.storeA)).toBe(40);
    expect(await code(confirmDelivery(d.store, uuid, hoursAgo(0), 'N', {}))).toBe('invalid_delivery_status');
    await dispatchDelivery(d.store, uuid, hoursAgo(1));
    expect(await ledger(batch.uuid)).toEqual({ in_transit: 60, on_hand: 40 });
    const [item] = await d.db.all<DeliveryItem>('SELECT * FROM delivery_items');
    expect(await code(confirmDelivery(d.store, uuid, hoursAgo(0), 'N', { [item.uuid]: 61 }))).toBe('invalid_delivered_quantity');
    await confirmDelivery(d.store, uuid, hoursAgo(0), 'Nena', { [item.uuid]: 52.5 });
    expect(await ledger(batch.uuid)).toEqual({ delivered: 52.5, on_hand: 47.5 });
    expect((await batchRow(batch.uuid)).status).toBe('partially_delivered');
  });

  it('brings stock back when a delivery returns', async () => {
    const batch = await stored();
    const uuid = await scheduleDelivery(d.store, { recipient_name: 'S', recipient_contact: null, destination_location_uuid: w.buyer, vehicle: null, scheduled_at: hoursAgo(1), remarks: null, items: [{ batch_uuid: batch.uuid, source_location_uuid: w.storeA, quantity_kg: 100 }] });
    await dispatchDelivery(d.store, uuid, hoursAgo(1));
    await cancelDelivery(d.store, uuid, hoursAgo(0), 'Road closed');
    expect(await ledger(batch.uuid)).toEqual({ on_hand: 100 });
    expect(await d.store.find<Delivery>('deliveries', uuid)).toMatchObject({ status: 'returned', remarks: 'Road closed' });
  });

  it('leaves nothing behind when a save fails halfway', async () => {
    const before = await d.db.all('SELECT COUNT(*) AS n FROM batch_movements');
    d.store.enqueue = async () => { throw new Error('disk full'); };
    expect(await code(registerBatch(d.store, w.input()))).toContain('disk full');
    expect(await d.db.all('SELECT COUNT(*) AS n FROM batch_movements')).toEqual(before);
    expect(await d.db.all('SELECT * FROM catch_batches')).toEqual([]);
  });
});

describe('synchronization', () => {
  it('sends pending work and marks it as synchronized', async () => {
    const batch = await stored();
    const sync = engine(d, api);
    await sync.sync();
    expect(await outbox()).toEqual([]);
    expect(await batchRow(batch.uuid)).toMatchObject({ sync_status: 'synced', server_id: 1, version: 1 });
    expect(sync.state).toMatchObject({ phase: 'idle', justFinished: { sent: 3, failed: 0 } });
    expect(await d.db.all('SELECT outcome, sent FROM sync_history')).toEqual([{ outcome: 'success', sent: 3 }]);
  });

  it('repeats the same operation ID when the reply was lost', async () => {
    await w.batch();
    api.fail = ['after'];
    const sync = engine(d, api);
    await sync.sync();
    expect(sync.state.phase).toBe('error');
    expect(await outbox()).toMatchObject([{ status: 'pending', attempts: 1 }]);
    await sync.sync();
    expect(api.pushes[0][0].op_id).toBe(api.pushes[1][0].op_id);
    expect(api.records.size).toBe(1);
    expect(await outbox()).toEqual([]);
  });

  it('does not lose an edit made after a reply was lost', async () => {
    const batch = await w.batch();
    api.fail = ['after'];
    const sync = engine(d, api);
    await sync.sync();
    await editBatch(d.store, batch.uuid, w.input({ caught_at: batch.caught_at, remarks: 'Added later' }));
    await sync.sync();
    expect(api.records.get(batch.uuid)).toMatchObject({ remarks: 'Added later', version: 2 });
    expect(await batchRow(batch.uuid)).toMatchObject({ remarks: 'Added later', sync_status: 'synced', version: 2 });
    expect(api.pushes.flat().at(-1)).toMatchObject({ action: 'update', base_version: 1 });
  });

  it('folds edits into a change that was never sent', async () => {
    const batch = await w.batch();
    await editBatch(d.store, batch.uuid, w.input({ caught_at: batch.caught_at, quantity_kg: 70 }));
    expect(await outbox()).toHaveLength(1);
    expect(await ledger(batch.uuid)).toEqual({ on_hand: 70 });
  });

  it('does nothing while offline and catches up on return', async () => {
    await w.batch();
    const sync = engine(d, api);
    sync.setOnline(false);
    await sync.sync();
    expect([sync.state.phase, api.pushes.length]).toEqual(['offline', 0]);
    sync.setOnline(true);
    await sync.sync();
    expect([sync.state.phase, (await outbox()).length]).toEqual(['idle', 0]);
  });

  it('keeps later changes back when the record they need was refused', async () => {
    const batch = await w.batch();
    await move(batch, 'landing', w.sea, w.port, 100, 5);
    api.answer = (op) => (op.entity === 'catch_batches' ? { status: 'rejected', code: 'validation_failed', message: 'Bad code' } : { status: 'rejected', code: 'validation_failed', message: 'Batch not found' });
    const sync = engine(d, api);
    await sync.sync();
    expect((await outbox()).map((o) => o.status)).toEqual(['failed', 'pending']);
    expect(await batchRow(batch.uuid)).toMatchObject({ sync_status: 'failed', sync_error: 'Bad code' });
    expect(await code(d.store.discard((await outbox())[0].id))).toBe('has_dependents');

    api.answer = null;
    await d.store.retry((await outbox())[0].id);
    await sync.sync();
    expect(await outbox()).toEqual([]);
    expect((await batchRow(batch.uuid)).sync_status).toBe('synced');
  });

  it('takes back a refused movement so quantities stay right', async () => {
    const batch = await stored();
    const sync = engine(d, api);
    await sync.sync();
    await move(batch, 'transfer', w.storeA, w.storeB, 40, 1);
    api.answer = () => ({ code: 'insufficient_quantity', message: 'Only 10 kg left' });
    await sync.sync();
    expect(await onHand(d.store, batch.uuid, w.storeA)).toBe(100);
    await d.store.discard((await outbox())[0].id);
    expect(await outbox()).toEqual([]);
  });

  it('takes back a refused dispatch completely', async () => {
    const batch = await stored();
    const uuid = await scheduleDelivery(d.store, { recipient_name: 'S', recipient_contact: null, destination_location_uuid: w.buyer, vehicle: null, scheduled_at: hoursAgo(1), remarks: null, items: [{ batch_uuid: batch.uuid, source_location_uuid: w.storeA, quantity_kg: 50 }] });
    const sync = engine(d, api);
    await sync.sync();
    await dispatchDelivery(d.store, uuid, hoursAgo(1));
    api.answer = () => ({ code: 'invalid_delivery_status', message: 'Already left' });
    await sync.sync();
    expect(await ledger(batch.uuid)).toEqual({ on_hand: 100 });
    expect(await d.store.find<Delivery>('deliveries', uuid)).toMatchObject({ status: 'scheduled', sync_status: 'failed', sync_error: 'Already left' });
    expect((await batchRow(batch.uuid)).status).toBe('in_storage');
  });

  it('holds a conflict until the user decides', async () => {
    await d.store.update('operators', w.operator, { name: 'Mine' }, 'Operator');
    api.answer = (op) => ({ status: 'conflict', code: 'version_conflict', message: 'Changed', conflict_uuid: 'c1', record: { id: 1, uuid: op.uuid, version: 4, name: 'Theirs' } });
    const sync = engine(d, api);
    await sync.sync();
    const [op] = await outbox();
    expect(op).toMatchObject({ status: 'conflict', conflict_uuid: 'c1' });
    expect(await code(d.store.update('operators', w.operator, { name: 'Again' }, 'Operator'))).toBe('conflict_open');
    api.changes = [{ entity: 'operators', record: { id: 1, uuid: w.operator, version: 4, name: 'Theirs', operator_type: 'individual', is_active: true } }];
    await sync.sync();
    expect(await d.store.find('operators', w.operator)).toMatchObject({ name: 'Mine', sync_status: 'conflict' });
    api.resolveConflict = async () => ({ id: 1, uuid: w.operator, version: 4, name: 'Theirs', operator_type: 'individual', is_active: true });
    await sync.resolve(op, 'server');
    expect(await d.store.find('operators', w.operator)).toMatchObject({ name: 'Theirs', version: 4, sync_status: 'synced' });
  });

  it('keeps the queue when the session ends and never sends another person\'s work', async () => {
    await w.batch();
    let signedOut = 0;
    api.push = async () => { throw new ApiError(401, 'x'); };
    await engine(d, api, () => signedOut++).sync();
    expect([signedOut, (await outbox())[0].status]).toEqual([1, 'pending']);

    const other = new FakeApi();
    d.session.uuid = 'someone-else';
    await engine(d, other).sync();
    expect(other.pushes).toEqual([]);
  });

  it('uploads photos after their inspection and retries an interrupted upload', async () => {
    const batch = await w.batch();
    await recordInspection(d.store, { batch_uuid: batch.uuid, facility_uuid: null, inspected_at: hoursAgo(1), grade: 'good', odor: null, eyes: null, gills: null, texture: null, latitude: null, longitude: null, remarks: null }, [{ uri: 'file://a.jpg', mime_type: 'image/jpeg', size_bytes: 10 }]);
    const upload = api.uploadPhoto;
    api.uploadPhoto = async () => { throw new (await import('@/core/sync')).NetworkError('cut'); };
    const sync = engine(d, api);
    await sync.sync();
    expect(await d.db.all('SELECT sync_status, server_id FROM attachments')).toEqual([{ sync_status: 'pending', server_id: null }]);
    api.uploadPhoto = upload;
    await sync.sync();
    expect(await d.db.all('SELECT sync_status, server_id, local_uri FROM attachments')).toEqual([{ sync_status: 'synced', server_id: 9, local_uri: 'file://a.jpg' }]);
  });

  it('works out a temperature result on the device', async () => {
    const batch = await w.batch();
    expect((await recordTemperature(d.store, { batch_uuid: batch.uuid, facility_uuid: null, celsius: 9, measurement_point: 'product_core', method: 'manual', instrument: null, measured_at: hoursAgo(1), remarks: null })).evaluation).toBe('no_reference');
    await d.db.write(() => d.store.insert('temperature_thresholds', 't1', { product_condition: 'fresh_chilled', max_celsius: 4, source_reference: 'x' }));
    expect((await recordTemperature(d.store, { batch_uuid: batch.uuid, facility_uuid: null, celsius: 9, measurement_point: 'product_core', method: 'manual', instrument: null, measured_at: hoursAgo(1), remarks: null })).evaluation).toBe('warning');
    expect(await code(recordTemperature(d.store, { batch_uuid: batch.uuid, facility_uuid: null, celsius: 9, measurement_point: 'product_core', method: 'manual', instrument: null, measured_at: hoursAgo(9), remarks: null }))).toBe('before_catch');
  });
});
