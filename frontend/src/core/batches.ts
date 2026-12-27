import { newCode, newUuid } from './codes';
import { formatKg, round3 } from './format';
import { can } from './permissions';
import type { Store } from './store';
import { RuleError, type Batch, type Facility, type Location, type Movement } from './types';

/**
 * Batch and movement rules, checked on the device so people get an answer without a connection.
 * The server checks the same rules again and has the final say.
 */
export const ROUTES = {
  landing: { from: ['catch_area'], to: 'landing_site', hint: 'A landing goes from the catch area to a landing site.' },
  storage: { from: ['catch_area', 'landing_site'], to: 'storage', hint: 'Storage goes from a landing site or catch area into a storage facility.' },
  transfer: { from: ['storage'], to: 'storage', hint: 'A transfer goes from one storage facility to a different one.' },
} as const;

export type ManualMovement = keyof typeof ROUTES;

export interface BatchInput {
  species_uuid: string; operator_uuid: string; vessel_uuid: string | null; caught_at: string; quantity_kg: number;
  origin_location_uuid: string; landing_location_uuid: string; product_condition: string; remarks: string | null;
}

export interface MovementInput {
  batch_uuid: string; type: ManualMovement; source_location_uuid: string; destination_location_uuid: string;
  quantity_kg: number; moved_at: string; remarks: string | null; override_reason?: string | null;
}

export async function onHand(store: Store, batch: string, location: string): Promise<number> {
  const row = await store.db.first<{ kg: number | null }>("SELECT SUM(quantity_kg) AS kg FROM batch_positions WHERE batch_uuid = ? AND location_uuid = ? AND state = 'on_hand'", [batch, location]);
  return round3(row?.kg ?? 0);
}

/** On hand, minus what scheduled deliveries have already claimed. */
export async function available(store: Store, batch: string, location: string, exceptDelivery = ''): Promise<number> {
  const row = await store.db.first<{ kg: number | null }>(
    "SELECT SUM(i.quantity_kg) AS kg FROM delivery_items i JOIN deliveries d ON d.uuid = i.delivery_uuid WHERE d.status = 'scheduled' AND d.sync_status <> 'failed' AND d.deleted_at IS NULL AND i.deleted_at IS NULL AND i.batch_uuid = ? AND i.source_location_uuid = ? AND d.uuid <> ?",
    [batch, location, exceptDelivery],
  );
  return round3((await onHand(store, batch, location)) - (row?.kg ?? 0));
}

export async function locationLoad(store: Store, location: string): Promise<number> {
  const row = await store.db.first<{ kg: number | null }>("SELECT SUM(quantity_kg) AS kg FROM batch_positions WHERE location_uuid = ? AND state = 'on_hand'", [location]);
  return round3(row?.kg ?? 0);
}

export async function assertAvailable(store: Store, batch: string, location: string, kg: number, exceptDelivery = ''): Promise<void> {
  const left = await available(store, batch, location, exceptDelivery);
  if (round3(kg) > left) throw new RuleError('insufficient_quantity', `Only ${formatKg(left)} is available at this location.`, 'quantity_kg');
}

export async function assertAfterArrival(store: Store, batch: string, location: string, at: string): Promise<void> {
  const row = await store.db.first<{ at: string | null }>("SELECT MIN(moved_at) AS at FROM batch_movements WHERE batch_uuid = ? AND destination_location_uuid = ? AND deleted_at IS NULL AND sync_status <> 'failed'", [batch, location]);
  if (row?.at && at < row.at) throw new RuleError('before_arrival', 'This is earlier than the batch arrived at the source location.', 'moved_at');
}

/** A batch with the same operator, species, catch time and quantity, if there is one. */
export const findTwin = (store: Store, input: BatchInput): Promise<Batch | null> =>
  store.db.first<Batch>('SELECT * FROM catch_batches WHERE deleted_at IS NULL AND operator_uuid = ? AND species_uuid = ? AND caught_at = ? AND quantity_kg = ?', [input.operator_uuid, input.species_uuid, input.caught_at, input.quantity_kg]);

export async function registerBatch(store: Store, input: BatchInput, confirmDuplicate = false): Promise<Batch> {
  const [uuid, movement] = [newUuid(), newUuid()];
  const code = newCode('MBO', input.caught_at);
  await store.db.write(async () => {
    const twin = confirmDuplicate ? null : await findTwin(store, input);
    if (twin) throw new RuleError('possible_duplicate', `Batch ${twin.batch_code} has the same operator, species, catch time and quantity.`);
    await store.insert('catch_batches', uuid, { ...input, batch_code: code, status: 'registered' });
    // The server creates this opening movement itself and uses the UUID sent with the batch.
    await store.insert('batch_movements', movement, { batch_uuid: uuid, type: 'registration', destination_location_uuid: input.origin_location_uuid, quantity_kg: input.quantity_kg, moved_at: input.caught_at });
    await store.enqueue({ entity: 'catch_batches', action: 'create', uuid, label: `Batch ${code}`, payload: { ...input, batch_code: code, movement_uuid: movement, confirm_duplicate: confirmDuplicate }, undo: [{ type: 'delete', table: 'batch_movements', uuid: movement }] });
  });
  return store.get<Batch>('catch_batches', uuid);
}

export async function hasMoved(store: Store, batchUuid: string): Promise<boolean> {
  return (await store.db.first("SELECT 1 FROM batch_movements WHERE batch_uuid = ? AND type <> 'registration' AND deleted_at IS NULL AND sync_status <> 'failed' UNION SELECT 1 FROM delivery_items WHERE batch_uuid = ? AND deleted_at IS NULL", [batchUuid, batchUuid])) !== null;
}

export async function editBatch(store: Store, uuid: string, input: BatchInput): Promise<void> {
  await store.db.write(async () => {
    const batch = await store.get<Batch>('catch_batches', uuid);
    const locked = batch.caught_at !== input.caught_at || batch.quantity_kg !== input.quantity_kg || batch.origin_location_uuid !== input.origin_location_uuid || batch.landing_location_uuid !== input.landing_location_uuid;
    if (locked && (await hasMoved(store, uuid))) throw new RuleError('batch_locked', 'Catch time, quantity and locations cannot change after the batch has moved.');
    await store.applyUpdate('catch_batches', uuid, { ...input }, `Batch ${batch.batch_code}`);
    const opening = await store.db.first<Movement>("SELECT * FROM batch_movements WHERE batch_uuid = ? AND type = 'registration'", [uuid]);
    if (opening) await store.patch('batch_movements', opening.uuid, { quantity_kg: input.quantity_kg, moved_at: input.caught_at, destination_location_uuid: input.origin_location_uuid });
  });
}

export async function recordMovement(store: Store, input: MovementInput): Promise<string> {
  const uuid = newUuid();
  await store.db.write(async () => {
    const batch = await store.get<Batch>('catch_batches', input.batch_uuid);
    const source = await store.get<Location>('locations', input.source_location_uuid);
    const destination = await store.get<Location>('locations', input.destination_location_uuid);
    const route = ROUTES[input.type];
    if (!(route.from as readonly string[]).includes(source.type) || destination.type !== route.to || source.uuid === destination.uuid) throw new RuleError('invalid_transition', route.hint);
    await assertAvailable(store, batch.uuid, source.uuid, input.quantity_kg);
    await assertAfterArrival(store, batch.uuid, source.uuid, input.moved_at);

    let override = false;
    if (route.to === 'storage') {
      const facility = await store.db.first<Facility>('SELECT * FROM storage_facilities WHERE location_uuid = ? AND is_active = 1 AND deleted_at IS NULL', [destination.uuid]);
      if (!facility) throw new RuleError('facility_unavailable', `${destination.name} has no active storage facility.`, 'destination_location_uuid');
      const after = round3((await locationLoad(store, destination.uuid)) + input.quantity_kg);
      if (after > facility.capacity_kg) {
        override = Boolean(input.override_reason?.trim()) && can(store.user.role, 'capacity.override');
        if (!override) throw new RuleError('capacity_exceeded', `${facility.name} would hold ${formatKg(after)}, above its ${formatKg(facility.capacity_kg)} capacity.`);
      }
    }
    const values = { ...input, capacity_override: override, override_reason: override ? input.override_reason : null };
    await store.insert('batch_movements', uuid, values);
    await store.enqueue({ entity: 'batch_movements', action: 'create', uuid, label: `Movement of ${batch.batch_code}`, payload: values });
    await store.refreshBatchStatus(batch.uuid);
  });
  return uuid;
}
