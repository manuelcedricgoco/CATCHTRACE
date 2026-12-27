import { assertAfterArrival, assertAvailable } from './batches';
import { newCode, newUuid } from './codes';
import { round3 } from './format';
import type { Store } from './store';
import { RuleError, type Batch, type Delivery, type DeliveryItem, type Location } from './types';

export interface DeliveryInput {
  recipient_name: string; recipient_contact: string | null; destination_location_uuid: string; vehicle: string | null; scheduled_at: string; remarks: string | null;
  items: { batch_uuid: string; source_location_uuid: string; quantity_kg: number }[];
}

export async function scheduleDelivery(store: Store, input: DeliveryInput): Promise<string> {
  const uuid = newUuid();
  const code = newCode('DLV', input.scheduled_at);
  const { items, ...details } = input;
  await store.db.write(async () => {
    if (!items.length) throw new RuleError('no_items', 'Add at least one batch.');
    const destination = await store.get<Location>('locations', input.destination_location_uuid);
    if (destination.type !== 'delivery_destination') throw new RuleError('invalid_destination', 'Choose a delivery destination.', 'destination_location_uuid');
    for (const item of items) {
      // Two lines may draw on the same stock, so their total is what must be available.
      const total = items.filter((i) => i.batch_uuid === item.batch_uuid && i.source_location_uuid === item.source_location_uuid).reduce((sum, i) => sum + i.quantity_kg, 0);
      await assertAvailable(store, item.batch_uuid, item.source_location_uuid, total);
    }
    const lines = items.map((item) => ({ ...item, uuid: newUuid() }));
    await store.insert('deliveries', uuid, { ...details, delivery_code: code, status: 'scheduled' });
    for (const { uuid: line, ...item } of lines) await store.insert('delivery_items', line, { ...item, delivery_uuid: uuid });
    await store.enqueue({ entity: 'deliveries', action: 'create', uuid, label: `Delivery ${code}`, payload: { ...details, delivery_code: code, items: lines }, undo: lines.map((l) => ({ type: 'delete' as const, table: 'delivery_items' as const, uuid: l.uuid })) });
  });
  return uuid;
}

const itemsOf = (store: Store, delivery: string) => store.db.all<DeliveryItem>('SELECT * FROM delivery_items WHERE delivery_uuid = ? AND deleted_at IS NULL', [delivery]);

/** Changes a delivery, adds its movements, and queues one action the server repeats with the same IDs. */
async function step(store: Store, delivery: Delivery, action: string, changes: Record<string, unknown>, payload: Record<string, unknown>, movements: ({ uuid: string } & Record<string, unknown>)[], items: DeliveryItem[], accepted: Map<string, number>): Promise<void> {
  const undo = [
    ...movements.map((m) => ({ type: 'delete' as const, table: 'batch_movements' as const, uuid: m.uuid })),
    ...(accepted.size ? items.map((i) => ({ type: 'restore' as const, table: 'delivery_items' as const, uuid: i.uuid, values: { delivered_quantity_kg: i.delivered_quantity_kg } })) : []),
    { type: 'restore' as const, table: 'deliveries' as const, uuid: delivery.uuid, values: { status: delivery.status, dispatched_at: delivery.dispatched_at, delivered_at: delivery.delivered_at, received_by: delivery.received_by, remarks: delivery.remarks } },
  ];
  await store.patch('deliveries', delivery.uuid, { ...changes, sync_status: 'pending', sync_error: null, updated_at: store.now });
  for (const { uuid, ...movement } of movements) await store.insert('batch_movements', uuid, movement);
  for (const [uuid, kg] of accepted) await store.patch('delivery_items', uuid, { delivered_quantity_kg: kg });
  await store.enqueue({ entity: 'deliveries', action, uuid: delivery.uuid, label: `Delivery ${delivery.delivery_code}`, payload, undo });
  for (const batch of new Set(items.map((i) => i.batch_uuid))) await store.refreshBatchStatus(batch);
}

async function open(store: Store, uuid: string, allowed: Delivery['status'][], message: string): Promise<Delivery> {
  const delivery = await store.get<Delivery>('deliveries', uuid);
  if (!allowed.includes(delivery.status)) throw new RuleError('invalid_delivery_status', message);
  return delivery;
}

export async function dispatchDelivery(store: Store, uuid: string, at: string): Promise<void> {
  await store.db.write(async () => {
    const delivery = await open(store, uuid, ['scheduled'], 'This delivery has already left or was cancelled.');
    const items = await itemsOf(store, uuid);
    const movements = items.map((i) => ({ uuid: newUuid(), batch_uuid: i.batch_uuid, type: 'dispatch', source_location_uuid: i.source_location_uuid, destination_location_uuid: delivery.destination_location_uuid, delivery_item_uuid: i.uuid, quantity_kg: i.quantity_kg, moved_at: at }));
    for (const i of items) {
      await assertAvailable(store, i.batch_uuid, i.source_location_uuid, i.quantity_kg, uuid);
      await assertAfterArrival(store, i.batch_uuid, i.source_location_uuid, at);
    }
    await step(store, delivery, 'dispatch', { status: 'in_transit', dispatched_at: at }, { dispatched_at: at, items: movements.map((m) => ({ uuid: m.delivery_item_uuid, movement_uuid: m.uuid })) }, movements, items, new Map());
  });
}

/** Builds the movements that close a dispatch: accepted fish is delivered, the rest goes back. */
function settle(delivery: Delivery, items: DeliveryItem[], accepted: Map<string, number>, at: string) {
  const movements: ({ uuid: string } & Record<string, unknown>)[] = [];
  const payload = items.map((i) => {
    const kg = accepted.get(i.uuid) ?? 0;
    const back = round3(i.quantity_kg - kg);
    const common = { batch_uuid: i.batch_uuid, delivery_item_uuid: i.uuid, moved_at: at };
    const line = { uuid: i.uuid, delivered_quantity_kg: kg, movement_uuid: kg > 0 ? newUuid() : null, return_movement_uuid: back > 0 ? newUuid() : null };
    if (line.movement_uuid) movements.push({ ...common, uuid: line.movement_uuid, type: 'delivery', source_location_uuid: i.source_location_uuid, destination_location_uuid: delivery.destination_location_uuid, quantity_kg: kg });
    if (line.return_movement_uuid) movements.push({ ...common, uuid: line.return_movement_uuid, type: 'return', source_location_uuid: delivery.destination_location_uuid, destination_location_uuid: i.source_location_uuid, quantity_kg: back });
    return line;
  });
  return { movements, payload };
}

export async function confirmDelivery(store: Store, uuid: string, at: string, receivedBy: string, quantities: Record<string, number>): Promise<void> {
  await store.db.write(async () => {
    const delivery = await open(store, uuid, ['in_transit'], 'Only a delivery in transit can be confirmed.');
    if (delivery.dispatched_at && at < delivery.dispatched_at) throw new RuleError('before_dispatch', 'This is earlier than the dispatch time.', 'delivered_at');
    const items = await itemsOf(store, uuid);
    const accepted = new Map(items.map((i) => [i.uuid, round3(quantities[i.uuid] ?? i.quantity_kg)]));
    for (const i of items) {
      const kg = accepted.get(i.uuid)!;
      if (kg < 0 || kg > i.quantity_kg) throw new RuleError('invalid_delivered_quantity', 'The accepted quantity cannot be more than was dispatched.', i.uuid);
    }
    if (![...accepted.values()].some((kg) => kg > 0)) throw new RuleError('nothing_delivered', 'Nothing was accepted. Record this delivery as returned instead.');
    const { movements, payload } = settle(delivery, items, accepted, at);
    await step(store, delivery, 'deliver', { status: 'delivered', delivered_at: at, received_by: receivedBy }, { delivered_at: at, received_by: receivedBy, items: payload }, movements, items, accepted);
  });
}

export async function cancelDelivery(store: Store, uuid: string, at: string, reason: string): Promise<void> {
  await store.db.write(async () => {
    const delivery = await open(store, uuid, ['scheduled', 'in_transit'], 'This delivery is already closed.');
    const items = await itemsOf(store, uuid);
    const returning = delivery.status === 'in_transit';
    if (returning && delivery.dispatched_at && at < delivery.dispatched_at) throw new RuleError('before_dispatch', 'This is earlier than the dispatch time.');
    const accepted = new Map(returning ? items.map((i) => [i.uuid, 0] as const) : []);
    const { movements, payload } = returning ? settle(delivery, items, accepted, at) : { movements: [], payload: [] };
    const remarks = [delivery.remarks, reason].filter(Boolean).join('\n');
    await step(store, delivery, 'cancel', { status: returning ? 'returned' : 'cancelled', remarks }, { cancelled_at: at, reason, items: payload.map(({ uuid: line, return_movement_uuid }) => ({ uuid: line, return_movement_uuid })) }, movements, items, accepted);
  });
}

export const deliverableStock = (store: Store) =>
  store.db.all<Pick<Batch, 'uuid' | 'batch_code' | 'species_uuid'> & { location_uuid: string; location_name: string; species: string; quantity_kg: number; reserved: number }>(`
    SELECT b.uuid, b.batch_code, b.species_uuid, s.common_name AS species, p.location_uuid, l.name AS location_name, p.quantity_kg,
      COALESCE((SELECT SUM(i.quantity_kg) FROM delivery_items i JOIN deliveries d ON d.uuid = i.delivery_uuid WHERE d.status = 'scheduled' AND d.sync_status <> 'failed' AND d.deleted_at IS NULL AND i.deleted_at IS NULL AND i.batch_uuid = b.uuid AND i.source_location_uuid = p.location_uuid), 0) AS reserved
    FROM batch_positions p JOIN catch_batches b ON b.uuid = p.batch_uuid JOIN locations l ON l.uuid = p.location_uuid LEFT JOIN fish_species s ON s.uuid = b.species_uuid
    WHERE p.state = 'on_hand' AND l.type IN ('storage', 'landing_site') AND b.deleted_at IS NULL ORDER BY b.caught_at`);
