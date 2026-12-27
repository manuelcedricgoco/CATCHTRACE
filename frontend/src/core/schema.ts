import type { LocalDatabase } from './database';

/**
 * Local SQLite schema.
 *
 * Differences from MySQL are deliberate:
 * - Records refer to each other by UUID, because server IDs do not exist yet offline.
 * - Dates are ISO 8601 text in UTC. SQLite has no date type, and this form sorts correctly.
 * - Booleans are 0 or 1, decimals are REAL and JSON is TEXT.
 * - Every record carries its sync state.
 */
const RECORD = `
  local_id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL UNIQUE,
  server_id INTEGER,
  version INTEGER NOT NULL DEFAULT 0,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  sync_error TEXT,
  device_id TEXT,
  created_by_uuid TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT`;

/** Columns that hold business data, per table. Also the whitelist for data coming from the server. */
export const COLUMNS = {
  accounts: { name: 'TEXT NOT NULL', role: 'TEXT NOT NULL', is_active: 'INTEGER NOT NULL' },
  operators: { name: 'TEXT NOT NULL', operator_type: 'TEXT NOT NULL', registration_number: 'TEXT', contact_number: 'TEXT', address: 'TEXT', is_active: 'INTEGER NOT NULL DEFAULT 1', remarks: 'TEXT' },
  vessels: { operator_uuid: 'TEXT NOT NULL', name: 'TEXT NOT NULL', registration_number: 'TEXT', vessel_type: 'TEXT NOT NULL', fishing_gear: 'TEXT', gross_tonnage: 'REAL', is_active: 'INTEGER NOT NULL DEFAULT 1', remarks: 'TEXT' },
  fish_species: { common_name: 'TEXT NOT NULL', local_name: 'TEXT', scientific_name: 'TEXT NOT NULL', description: 'TEXT', histamine_forming: 'INTEGER NOT NULL DEFAULT 0', ice_shelf_life_days: 'REAL', is_active: 'INTEGER NOT NULL DEFAULT 1' },
  temperature_thresholds: { species_uuid: 'TEXT', product_condition: 'TEXT NOT NULL', min_celsius: 'REAL', max_celsius: 'REAL NOT NULL', critical_celsius: 'REAL', source_reference: 'TEXT NOT NULL', is_active: 'INTEGER NOT NULL DEFAULT 1' },
  locations: { name: 'TEXT NOT NULL', type: 'TEXT NOT NULL', latitude: 'REAL NOT NULL', longitude: 'REAL NOT NULL', accuracy_m: 'REAL', address: 'TEXT', is_active: 'INTEGER NOT NULL DEFAULT 1', remarks: 'TEXT' },
  storage_facilities: { code: 'TEXT NOT NULL', name: 'TEXT NOT NULL', location_uuid: 'TEXT NOT NULL', storage_type: 'TEXT NOT NULL', capacity_kg: 'REAL NOT NULL', is_active: 'INTEGER NOT NULL DEFAULT 1', remarks: 'TEXT' },
  catch_batches: { batch_code: 'TEXT NOT NULL', species_uuid: 'TEXT NOT NULL', operator_uuid: 'TEXT NOT NULL', vessel_uuid: 'TEXT', caught_at: 'TEXT NOT NULL', quantity_kg: 'REAL NOT NULL', origin_location_uuid: 'TEXT NOT NULL', landing_location_uuid: 'TEXT NOT NULL', product_condition: 'TEXT NOT NULL', status: "TEXT NOT NULL DEFAULT 'registered'", remarks: 'TEXT' },
  deliveries: { delivery_code: 'TEXT NOT NULL', recipient_name: 'TEXT NOT NULL', recipient_contact: 'TEXT', destination_location_uuid: 'TEXT NOT NULL', vehicle: 'TEXT', status: "TEXT NOT NULL DEFAULT 'scheduled'", scheduled_at: 'TEXT NOT NULL', dispatched_at: 'TEXT', delivered_at: 'TEXT', received_by: 'TEXT', remarks: 'TEXT' },
  delivery_items: { delivery_uuid: 'TEXT NOT NULL', batch_uuid: 'TEXT NOT NULL', source_location_uuid: 'TEXT NOT NULL', quantity_kg: 'REAL NOT NULL', delivered_quantity_kg: 'REAL' },
  batch_movements: { batch_uuid: 'TEXT NOT NULL', type: 'TEXT NOT NULL', source_location_uuid: 'TEXT', destination_location_uuid: 'TEXT NOT NULL', delivery_item_uuid: 'TEXT', quantity_kg: 'REAL NOT NULL', moved_at: 'TEXT NOT NULL', capacity_override: 'INTEGER NOT NULL DEFAULT 0', override_reason: 'TEXT', remarks: 'TEXT' },
  temperature_logs: { batch_uuid: 'TEXT', facility_uuid: 'TEXT', celsius: 'REAL NOT NULL', measurement_point: 'TEXT NOT NULL', method: 'TEXT NOT NULL', instrument: 'TEXT', measured_at: 'TEXT NOT NULL', threshold_min: 'REAL', threshold_max: 'REAL', threshold_critical: 'REAL', evaluation: 'TEXT NOT NULL', remarks: 'TEXT' },
  handling_logs: { batch_uuid: 'TEXT NOT NULL', activity: 'TEXT NOT NULL', condition: 'TEXT NOT NULL', handled_at: 'TEXT NOT NULL', location_uuid: 'TEXT', remarks: 'TEXT' },
  inspections: { batch_uuid: 'TEXT', facility_uuid: 'TEXT', inspected_at: 'TEXT NOT NULL', grade: 'TEXT NOT NULL', odor: 'TEXT', eyes: 'TEXT', gills: 'TEXT', texture: 'TEXT', latitude: 'REAL', longitude: 'REAL', remarks: 'TEXT', verified_at: 'TEXT' },
  attachments: { subject_type: 'TEXT NOT NULL', subject_uuid: 'TEXT NOT NULL', mime_type: 'TEXT NOT NULL', size_bytes: 'INTEGER NOT NULL DEFAULT 0', captured_at: 'TEXT NOT NULL' },
  risk_predictions: { batch_uuid: 'TEXT NOT NULL', engine: 'TEXT NOT NULL', model_version: 'TEXT NOT NULL', risk_level: 'TEXT NOT NULL', score: 'REAL NOT NULL', probability: 'REAL', data_completeness: 'REAL NOT NULL', factors: 'TEXT NOT NULL', inputs: 'TEXT NOT NULL', predicted_at: 'TEXT NOT NULL' },
} as const;

export type Entity = keyof typeof COLUMNS;

const createTable = (entity: Entity) =>
  `CREATE TABLE ${entity} (${RECORD}, ${Object.entries(COLUMNS[entity]).map(([name, type]) => `${name} ${type}`).join(', ')});`;

/** The same ledger the server uses. Movements the server refused do not count. */
const POSITIONS_VIEW = `
CREATE VIEW batch_positions AS
SELECT batch_uuid, location_uuid, state, ROUND(SUM(delta), 3) AS quantity_kg FROM (
  SELECT batch_uuid, destination_location_uuid AS location_uuid, 'on_hand' AS state, quantity_kg AS delta FROM batch_movements WHERE deleted_at IS NULL AND sync_status <> 'failed' AND type IN ('registration', 'landing', 'storage', 'transfer', 'return')
  UNION ALL SELECT batch_uuid, source_location_uuid, 'on_hand', -quantity_kg FROM batch_movements WHERE deleted_at IS NULL AND sync_status <> 'failed' AND type IN ('landing', 'storage', 'transfer', 'dispatch')
  UNION ALL SELECT batch_uuid, destination_location_uuid, 'in_transit', quantity_kg FROM batch_movements WHERE deleted_at IS NULL AND sync_status <> 'failed' AND type = 'dispatch'
  UNION ALL SELECT batch_uuid, destination_location_uuid, 'in_transit', -quantity_kg FROM batch_movements WHERE deleted_at IS NULL AND sync_status <> 'failed' AND type = 'delivery'
  UNION ALL SELECT batch_uuid, source_location_uuid, 'in_transit', -quantity_kg FROM batch_movements WHERE deleted_at IS NULL AND sync_status <> 'failed' AND type = 'return'
  UNION ALL SELECT batch_uuid, destination_location_uuid, 'delivered', quantity_kg FROM batch_movements WHERE deleted_at IS NULL AND sync_status <> 'failed' AND type = 'delivery'
) GROUP BY batch_uuid, location_uuid, state HAVING ROUND(SUM(delta), 3) <> 0;`;

/** Each entry upgrades the database by one version. Never edit a released entry, add a new one. */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  ${(Object.keys(COLUMNS) as Entity[]).map(createTable).join('\n')}
  -- Photos wait here until uploaded. local_uri is a file path on devices and a data URI in browsers.
  ALTER TABLE attachments ADD COLUMN local_uri TEXT;
  ALTER TABLE attachments ADD COLUMN upload_attempts INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    op_id TEXT NOT NULL UNIQUE,
    user_uuid TEXT NOT NULL,
    entity TEXT NOT NULL,
    action TEXT NOT NULL,
    uuid TEXT NOT NULL,
    label TEXT NOT NULL,
    payload TEXT NOT NULL,
    undo TEXT NOT NULL DEFAULT '[]',
    base_version INTEGER,
    status TEXT NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    error_code TEXT,
    error_message TEXT,
    conflict_uuid TEXT,
    server_snapshot TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE sync_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at TEXT NOT NULL,
    finished_at TEXT NOT NULL,
    outcome TEXT NOT NULL,
    sent INTEGER NOT NULL DEFAULT 0,
    received INTEGER NOT NULL DEFAULT 0,
    photos INTEGER NOT NULL DEFAULT 0,
    conflicts INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0,
    message TEXT
  );
  CREATE INDEX outbox_status ON outbox (status, id);
  CREATE INDEX outbox_record ON outbox (uuid);
  CREATE INDEX vessels_operator ON vessels (operator_uuid);
  CREATE INDEX batches_code ON catch_batches (batch_code);
  CREATE INDEX batches_caught ON catch_batches (caught_at);
  CREATE INDEX batches_operator ON catch_batches (operator_uuid);
  CREATE INDEX movements_batch ON batch_movements (batch_uuid, moved_at);
  CREATE INDEX items_delivery ON delivery_items (delivery_uuid);
  CREATE INDEX items_batch ON delivery_items (batch_uuid);
  CREATE INDEX temperatures_batch ON temperature_logs (batch_uuid, measured_at);
  CREATE INDEX temperatures_facility ON temperature_logs (facility_uuid, measured_at);
  CREATE INDEX inspections_batch ON inspections (batch_uuid, inspected_at);
  CREATE INDEX handling_batch ON handling_logs (batch_uuid);
  CREATE INDEX risk_batch ON risk_predictions (batch_uuid, predicted_at);
  CREATE INDEX attachments_subject ON attachments (subject_uuid);
  ${POSITIONS_VIEW}
  `,
];

export async function migrate(db: LocalDatabase): Promise<void> {
  const current = (await db.first<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
  for (let version = current; version < MIGRATIONS.length; version++) {
    await db.write(async () => {
      await db.driver.exec(MIGRATIONS[version]);
      await db.driver.exec(`PRAGMA user_version = ${version + 1}`);
    });
  }
  // A push that was cut off by closing the app is sent again with the same operation ID.
  await db.write(async () => {
    await db.run("UPDATE outbox SET status = 'pending' WHERE status = 'sending'");
  });
}
