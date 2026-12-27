/**
 * Runs the app's own offline code against a real CATCHTRACE server.
 * Needs CATCHTRACE_API and a freshly seeded demo database. Skipped otherwise. See docs/TESTING.md.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ApiClient } from '@/core/api';
import { onHand, recordMovement, registerBatch } from '@/core/batches';
import { confirmDelivery, dispatchDelivery, scheduleDelivery } from '@/core/deliveries';
import { recordInspection } from '@/core/monitoring';
import { NetworkError } from '@/core/sync';
import type { Attachment, Batch, Facility, Location, OutboxRow, Role, Session, Species, Vessel } from '@/core/types';
import { device, engine, hoursAgo } from '../support';

const baseUrl = process.env.CATCHTRACE_API;
const password = readFileSync(new URL('../../../backend/database/seeders/DemoSeeder.php', import.meta.url), 'utf8').match(/PASSWORD = '([^']+)'/)![1];
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

async function phone(role: Role) {
  let token: string | null = null;
  const api = new ApiClient({ baseUrl: () => baseUrl!, web: false, deviceId: `live-${role}`, token: () => token, photoFile: async (_: Attachment) => new Blob([PIXEL], { type: 'image/png' }) });
  const login = await api.login({ email: `${role === 'administrator' ? 'admin' : role === 'operator' ? 'operator' : 'inspector'}@catchtrace.test`, password, device_name: 'vitest' });
  token = login.token!;
  const d = await device(login.user as Session);
  const sync = engine(d, api);
  await sync.sync();
  expect(sync.state).toMatchObject({ phase: 'idle' });
  return { ...d, api, sync };
}

describe.skipIf(!baseUrl)('against the real server', () => {
  it('downloads the same quantities and stages the server has', async () => {
    const p = await phone('operator');
    const local = await p.db.all<Batch>('SELECT * FROM catch_batches');
    expect(local.length).toBeGreaterThan(20);
    for (const batch of local.slice(0, 12)) {
      const trace = await p.api.request<{ batch: { status: string }; positions: { state: string; quantity_kg: number; location_uuid: string }[] }>('GET', `catch_batches/${batch.uuid}/trace`);
      const mine = await p.db.all<{ state: string; quantity_kg: number; location_uuid: string }>('SELECT state, quantity_kg, location_uuid FROM batch_positions WHERE batch_uuid = ?', [batch.uuid]);
      const key = (r: { state: string; quantity_kg: number; location_uuid: string }) => `${r.state} ${r.location_uuid} ${r.quantity_kg}`;
      expect(mine.map(key).sort()).toEqual(trace.positions.map(key).sort());
      await p.db.write(() => p.store.refreshBatchStatus(batch.uuid));
      expect((await p.store.get<Batch>('catch_batches', batch.uuid)).status).toBe(trace.batch.status);
    }
  });

  it('carries a day of offline work to the server and to another device', async () => {
    const p = await phone('operator');
    p.sync.setOnline(false);
    const vessel = (await p.db.first<Vessel>('SELECT * FROM vessels'))!;
    const species = (await p.db.first<Species>("SELECT * FROM fish_species WHERE scientific_name = 'Auxis thazard'"))!;
    const place = async (type: string) => (await p.db.first<Location>('SELECT * FROM locations WHERE type = ?', [type]))!;
    const [sea, port, buyer] = [await place('catch_area'), await place('landing_site'), await place('delivery_destination')];
    const facility = (await p.db.first<Facility>("SELECT * FROM storage_facilities WHERE storage_type = 'cold_room'"))!;
    const batch = await registerBatch(p.store, { species_uuid: species.uuid, operator_uuid: vessel.operator_uuid, vessel_uuid: vessel.uuid, caught_at: hoursAgo(5), quantity_kg: 88.25, origin_location_uuid: sea.uuid, landing_location_uuid: port.uuid, product_condition: 'fresh_chilled', remarks: 'Offline' });
    const move = (type: 'landing' | 'storage', a: string, b: string, h: number) => recordMovement(p.store, { batch_uuid: batch.uuid, type, source_location_uuid: a, destination_location_uuid: b, quantity_kg: 88.25, moved_at: hoursAgo(h), remarks: null });
    await move('landing', sea.uuid, port.uuid, 4);
    await move('storage', port.uuid, facility.location_uuid, 3);
    const delivery = await scheduleDelivery(p.store, { recipient_name: 'Live stall', recipient_contact: null, destination_location_uuid: buyer.uuid, vehicle: null, scheduled_at: hoursAgo(2), remarks: null, items: [{ batch_uuid: batch.uuid, source_location_uuid: facility.location_uuid, quantity_kg: 50 }] });
    await dispatchDelivery(p.store, delivery, hoursAgo(2));
    const item = (await p.db.first<{ uuid: string }>('SELECT uuid FROM delivery_items WHERE delivery_uuid = ?', [delivery]))!;
    await confirmDelivery(p.store, delivery, hoursAgo(1), 'Nena', { [item.uuid]: 45.5 });
    expect(await p.db.all('SELECT 1 FROM outbox')).toHaveLength(6);

    // The first request reaches the server but its reply is lost.
    const push = p.api.push;
    let lost = false;
    p.api.push = async (id, ops) => {
      const results = await push(id, ops);
      if (!lost) {
        lost = true;
        throw new NetworkError('reply lost');
      }
      return results;
    };
    p.sync.setOnline(true);
    await p.sync.sync();
    await p.sync.sync();
    expect(await p.db.all<OutboxRow>('SELECT entity, action, status, error_message FROM outbox')).toEqual([]);

    const inspector = await phone('field_inspector');
    expect(await onHand(inspector.store, batch.uuid, facility.location_uuid)).toBe(42.75);
    expect(await inspector.store.find<Batch>('catch_batches', batch.uuid)).toMatchObject({ batch_code: batch.batch_code, status: 'partially_delivered' });
    expect(await inspector.db.all('SELECT 1 FROM batch_movements WHERE batch_uuid = ?', [batch.uuid])).toHaveLength(6);
    expect(await inspector.db.all('SELECT 1 FROM risk_predictions WHERE batch_uuid = ?', [batch.uuid])).not.toHaveLength(0);
  });

  it('reports a real conflict and applies the choice', async () => {
    const [a, b] = [await phone('operator'), await phone('administrator')];
    const fisher = (await a.db.first<{ uuid: string }>('SELECT uuid FROM operators ORDER BY local_id DESC'))!.uuid;
    await a.store.update('operators', fisher, { remarks: 'From phone A' }, 'Operator');
    await b.store.update('operators', fisher, { remarks: 'From phone B' }, 'Operator');
    await b.sync.sync();
    await a.sync.sync();
    const [op] = await a.db.all<OutboxRow>('SELECT * FROM outbox');
    expect(op).toMatchObject({ status: 'conflict', error_code: 'version_conflict' });
    expect(JSON.parse(op.server_snapshot!).remarks).toBe('From phone B');
    await a.sync.resolve(op, 'client');
    await b.sync.sync();
    expect(await b.store.find('operators', fisher)).toMatchObject({ remarks: 'From phone A', sync_status: 'synced' });
  });

  it('explains a refusal and sends an inspection with its photo', async () => {
    const p = await phone('field_inspector');
    const batch = (await p.db.first<Batch>("SELECT * FROM catch_batches WHERE status = 'in_storage'"))!;
    await p.store.create('fish_species', { common_name: 'Not allowed', scientific_name: 'Nota bene' }, 'Species');
    await recordInspection(p.store, { batch_uuid: batch.uuid, facility_uuid: null, inspected_at: hoursAgo(0), grade: 'good', odor: 'fresh', eyes: 'fresh', gills: null, texture: null, latitude: 13.22, longitude: 120.59, remarks: null }, [{ uri: 'memory', mime_type: 'image/png', size_bytes: PIXEL.length }]);
    await p.sync.sync();
    expect(await p.db.all('SELECT entity, status, error_code FROM outbox')).toEqual([{ entity: 'fish_species', status: 'failed', error_code: 'forbidden' }]);
    const photo = (await p.db.first<Attachment>('SELECT * FROM attachments WHERE server_id IS NOT NULL ORDER BY local_id DESC'))!;
    expect(photo.sync_status).toBe('synced');
    expect(Buffer.from(await p.api.photo(photo.uuid)).equals(PIXEL)).toBe(true);
  });
});
