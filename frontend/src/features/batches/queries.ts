import type { LocalDatabase } from '@/core/database';
import type { Batch, HandlingLog, Inspection, Movement, Position, RiskPrediction, TemperatureLog } from '@/core/types';

export interface BatchRow extends Batch { species: string | null; species_common: string | null; operator: string | null; vessel: string | null; risk_level: RiskPrediction['risk_level'] | null }

const NAMES = 'COALESCE(s.local_name, s.common_name) AS species, s.common_name AS species_common, o.name AS operator, v.name AS vessel';
const JOINS = 'LEFT JOIN fish_species s ON s.uuid = b.species_uuid LEFT JOIN operators o ON o.uuid = b.operator_uuid LEFT JOIN vessels v ON v.uuid = b.vessel_uuid';
export const LATEST_RISK = '(SELECT r.uuid FROM risk_predictions r WHERE r.batch_uuid = b.uuid AND r.deleted_at IS NULL ORDER BY r.predicted_at DESC, r.local_id DESC LIMIT 1)';

export const listBatches = (db: LocalDatabase) =>
  db.all<BatchRow>(`SELECT b.*, ${NAMES}, k.risk_level FROM catch_batches b ${JOINS} LEFT JOIN risk_predictions k ON k.uuid = ${LATEST_RISK} WHERE b.deleted_at IS NULL ORDER BY b.caught_at DESC`);

export interface PositionRow extends Position { location: string | null; type: string | null }
export interface MovementRow extends Movement { source: string | null; destination: string | null; batch_code: string | null; species: string | null; recorded_by: string | null }
export type InspectionRow = Inspection & { recorded_by: string | null; photos: number; batch_code: string | null; facility: string | null };
export type HandlingRow = HandlingLog & { recorded_by: string | null; photos: number; location: string | null; batch_code: string | null };
export type TemperatureRow = TemperatureLog & { recorded_by: string | null; batch_code: string | null; facility: string | null };

const MOVEMENTS = `SELECT m.*, a.name AS source, z.name AS destination, b.batch_code, COALESCE(s.local_name, s.common_name) AS species, u.name AS recorded_by
  FROM batch_movements m LEFT JOIN locations a ON a.uuid = m.source_location_uuid LEFT JOIN locations z ON z.uuid = m.destination_location_uuid
  LEFT JOIN catch_batches b ON b.uuid = m.batch_uuid LEFT JOIN fish_species s ON s.uuid = b.species_uuid LEFT JOIN accounts u ON u.uuid = m.created_by_uuid WHERE m.deleted_at IS NULL`;
const PHOTOS = (type: string) => `(SELECT COUNT(*) FROM attachments p WHERE p.subject_uuid = x.uuid AND p.subject_type = '${type}' AND p.deleted_at IS NULL) AS photos`;
const INSPECTIONS = `SELECT x.*, u.name AS recorded_by, ${PHOTOS('inspections')}, b.batch_code, f.name AS facility FROM inspections x LEFT JOIN accounts u ON u.uuid = x.created_by_uuid LEFT JOIN catch_batches b ON b.uuid = x.batch_uuid LEFT JOIN storage_facilities f ON f.uuid = x.facility_uuid WHERE x.deleted_at IS NULL`;
const HANDLING = `SELECT x.*, u.name AS recorded_by, ${PHOTOS('handling_logs')}, l.name AS location, b.batch_code FROM handling_logs x LEFT JOIN accounts u ON u.uuid = x.created_by_uuid LEFT JOIN locations l ON l.uuid = x.location_uuid LEFT JOIN catch_batches b ON b.uuid = x.batch_uuid WHERE x.deleted_at IS NULL`;
const TEMPERATURES = `SELECT x.*, u.name AS recorded_by, b.batch_code, f.name AS facility FROM temperature_logs x LEFT JOIN accounts u ON u.uuid = x.created_by_uuid LEFT JOIN catch_batches b ON b.uuid = x.batch_uuid LEFT JOIN storage_facilities f ON f.uuid = x.facility_uuid WHERE x.deleted_at IS NULL`;

/** The newest records are enough for a list. Reports cover longer periods. */
export const LIST_LIMIT = 1000;

export const listMovements = (db: LocalDatabase) => db.all<MovementRow>(`${MOVEMENTS} ORDER BY m.moved_at DESC, m.local_id DESC LIMIT ${LIST_LIMIT}`);
export const listInspections = (db: LocalDatabase) => db.all<InspectionRow>(`${INSPECTIONS} ORDER BY x.inspected_at DESC LIMIT ${LIST_LIMIT}`);
export const listHandling = (db: LocalDatabase) => db.all<HandlingRow>(`${HANDLING} ORDER BY x.handled_at DESC LIMIT ${LIST_LIMIT}`);
export const listTemperatures = (db: LocalDatabase) => db.all<TemperatureRow>(`${TEMPERATURES} ORDER BY x.measured_at DESC LIMIT ${LIST_LIMIT}`);

export async function loadBatch(db: LocalDatabase, uuid: string) {
  const batch = await db.first<BatchRow & { origin: string | null; landing: string | null; recorded_by: string | null }>(
    `SELECT b.*, ${NAMES}, x.name AS origin, y.name AS landing, u.name AS recorded_by, k.risk_level FROM catch_batches b ${JOINS} LEFT JOIN locations x ON x.uuid = b.origin_location_uuid LEFT JOIN locations y ON y.uuid = b.landing_location_uuid LEFT JOIN accounts u ON u.uuid = b.created_by_uuid LEFT JOIN risk_predictions k ON k.uuid = ${LATEST_RISK} WHERE b.uuid = ? AND b.deleted_at IS NULL`,
    [uuid],
  );
  if (!batch) return null;
  const [positions, movements, temperatures, handling, inspections, risks, deliveries] = await Promise.all([
    db.all<PositionRow>('SELECT p.*, l.name AS location, l.type FROM batch_positions p LEFT JOIN locations l ON l.uuid = p.location_uuid WHERE p.batch_uuid = ? ORDER BY p.state DESC, p.quantity_kg DESC', [uuid]),
    db.all<MovementRow>(`${MOVEMENTS} AND m.batch_uuid = ? ORDER BY m.moved_at, m.local_id`, [uuid]),
    db.all<TemperatureRow>(`${TEMPERATURES} AND x.batch_uuid = ? ORDER BY x.measured_at DESC`, [uuid]),
    db.all<HandlingRow>(`${HANDLING} AND x.batch_uuid = ? ORDER BY x.handled_at DESC`, [uuid]),
    db.all<InspectionRow>(`${INSPECTIONS} AND x.batch_uuid = ? ORDER BY x.inspected_at DESC`, [uuid]),
    db.all<RiskPrediction>('SELECT * FROM risk_predictions WHERE batch_uuid = ? AND deleted_at IS NULL ORDER BY predicted_at DESC, local_id DESC LIMIT 10', [uuid]),
    db.all<{ uuid: string; delivery_code: string; recipient_name: string; status: string; quantity_kg: number; delivered_quantity_kg: number | null }>('SELECT d.uuid, d.delivery_code, d.recipient_name, d.status, i.quantity_kg, i.delivered_quantity_kg FROM delivery_items i JOIN deliveries d ON d.uuid = i.delivery_uuid WHERE i.batch_uuid = ? AND i.deleted_at IS NULL AND d.deleted_at IS NULL ORDER BY d.scheduled_at DESC', [uuid]),
  ]);
  return { batch, positions, movements, temperatures, handling, inspections, risks, deliveries };
}

export type BatchDetail = NonNullable<Awaited<ReturnType<typeof loadBatch>>>;
