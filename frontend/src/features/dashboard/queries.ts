import type { LocalDatabase } from '@/core/database';
import { localDay, round3 } from '@/core/format';
import { label } from '@/core/options';
import type { Evaluation, LocationType, MovementType, RiskLevel } from '@/core/types';
import { LATEST_RISK } from '../batches/queries';

export interface Attention { uuid: string; batch_code: string; species: string | null; kg: number; reasons: string[]; level: 'danger' | 'warning' }
export interface Day { day: string; kg: number; batches: number }
export interface Activity { key: string; kind: MovementType | 'temperature' | 'handling' | 'inspection'; at: string; batch_uuid: string | null; title: string; detail: string }

export const CHART_DAYS = 14;
const DAY = 86_400_000;

/** Everything on the dashboard comes from the records on this device. Nothing is estimated. */
export async function loadDashboard(db: LocalDatabase, now = new Date()) {
  const since = (days: number) => new Date(now.getTime() - days * DAY).toISOString();
  const [totals, open, days, readings, stock, activity] = await Promise.all([
    db.first<{ batches: number; kg: number; operators: number; vessels: number; facilities: number }>(`SELECT
      (SELECT COUNT(*) FROM catch_batches WHERE deleted_at IS NULL) AS batches, (SELECT COALESCE(SUM(quantity_kg), 0) FROM catch_batches WHERE deleted_at IS NULL) AS kg,
      (SELECT COUNT(*) FROM operators WHERE deleted_at IS NULL AND is_active = 1) AS operators, (SELECT COUNT(*) FROM vessels WHERE deleted_at IS NULL AND is_active = 1) AS vessels,
      (SELECT COUNT(*) FROM storage_facilities WHERE deleted_at IS NULL AND is_active = 1) AS facilities`),
    db.all<{ uuid: string; batch_code: string; species: string | null; kg: number; risk_level: RiskLevel | null; evaluation: Evaluation | null; grade: string | null; inspections: number }>(`SELECT b.uuid, b.batch_code, COALESCE(s.local_name, s.common_name) AS species, k.risk_level,
      COALESCE((SELECT SUM(p.quantity_kg) FROM batch_positions p WHERE p.batch_uuid = b.uuid AND p.state <> 'delivered'), 0) AS kg,
      (SELECT t.evaluation FROM temperature_logs t WHERE t.batch_uuid = b.uuid AND t.deleted_at IS NULL ORDER BY t.measured_at DESC LIMIT 1) AS evaluation,
      (SELECT i.grade FROM inspections i WHERE i.batch_uuid = b.uuid AND i.deleted_at IS NULL ORDER BY i.inspected_at DESC LIMIT 1) AS grade,
      (SELECT COUNT(*) FROM inspections i WHERE i.batch_uuid = b.uuid AND i.deleted_at IS NULL) AS inspections
      FROM catch_batches b LEFT JOIN fish_species s ON s.uuid = b.species_uuid LEFT JOIN risk_predictions k ON k.uuid = ${LATEST_RISK} WHERE b.deleted_at IS NULL AND b.status <> 'delivered' ORDER BY k.score DESC, b.caught_at DESC`),
    db.all<{ caught_at: string; quantity_kg: number }>('SELECT caught_at, quantity_kg FROM catch_batches WHERE deleted_at IS NULL AND caught_at >= ?', [since(CHART_DAYS + 1)]),
    db.all<{ evaluation: Evaluation; n: number }>('SELECT evaluation, COUNT(*) AS n FROM temperature_logs WHERE deleted_at IS NULL AND measured_at >= ? GROUP BY evaluation', [since(7)]),
    db.all<{ uuid: string; name: string; type: LocationType; latitude: number; longitude: number; kg: number }>("SELECT l.uuid, l.name, l.type, l.latitude, l.longitude, SUM(p.quantity_kg) AS kg FROM batch_positions p JOIN locations l ON l.uuid = p.location_uuid WHERE p.state = 'on_hand' GROUP BY l.uuid ORDER BY kg DESC"),
    db.all<{ key: string; kind: Activity['kind']; at: string; batch_uuid: string | null; subject: string | null; value: string; place: string | null }>(`SELECT * FROM (
      SELECT m.uuid AS key, m.type AS kind, m.moved_at AS at, m.batch_uuid, b.batch_code AS subject, m.quantity_kg AS value, l.name AS place FROM batch_movements m LEFT JOIN catch_batches b ON b.uuid = m.batch_uuid LEFT JOIN locations l ON l.uuid = m.destination_location_uuid WHERE m.deleted_at IS NULL
      UNION ALL SELECT t.uuid, 'temperature', t.measured_at, t.batch_uuid, COALESCE(b.batch_code, f.name), t.celsius, t.evaluation FROM temperature_logs t LEFT JOIN catch_batches b ON b.uuid = t.batch_uuid LEFT JOIN storage_facilities f ON f.uuid = t.facility_uuid WHERE t.deleted_at IS NULL
      UNION ALL SELECT h.uuid, 'handling', h.handled_at, h.batch_uuid, b.batch_code, h.activity, h.condition FROM handling_logs h LEFT JOIN catch_batches b ON b.uuid = h.batch_uuid WHERE h.deleted_at IS NULL
      UNION ALL SELECT i.uuid, 'inspection', i.inspected_at, i.batch_uuid, COALESCE(b.batch_code, f.name), i.grade, NULL FROM inspections i LEFT JOIN catch_batches b ON b.uuid = i.batch_uuid LEFT JOIN storage_facilities f ON f.uuid = i.facility_uuid WHERE i.deleted_at IS NULL
    ) ORDER BY at DESC LIMIT 9`),
  ]);

  const attention: Attention[] = open.flatMap((b) => {
    const reasons = [
      b.risk_level === 'high' && 'High risk', (b.grade === 'poor' || b.grade === 'rejected') && `Inspection: ${label(b.grade).toLowerCase()}`,
      b.evaluation === 'critical' && 'Critical temperature', b.evaluation === 'warning' && 'Temperature warning',
    ].filter((r): r is string => Boolean(r));
    return reasons.length ? [{ uuid: b.uuid, batch_code: b.batch_code, species: b.species, kg: b.kg, reasons, level: reasons.some((r) => r !== 'Temperature warning') ? ('danger' as const) : ('warning' as const) }] : [];
  });

  const byDay = new Map<string, Day>();
  for (let i = CHART_DAYS - 1; i >= 0; i--) {
    const day = localDay(new Date(now.getTime() - i * DAY));
    byDay.set(day, { day, kg: 0, batches: 0 });
  }
  for (const b of days) {
    const entry = byDay.get(localDay(b.caught_at));
    if (entry) {
      entry.kg = round3(entry.kg + b.quantity_kg);
      entry.batches++;
    }
  }
  const count = (evaluation: Evaluation) => readings.find((r) => r.evaluation === evaluation)?.n ?? 0;
  const risk = (level: RiskLevel | null) => open.filter((b) => b.risk_level === level).length;
  return {
    totals: totals!,
    awaitingInspection: open.filter((b) => b.inspections === 0).length,
    open: open.length,
    attention,
    days: [...byDay.values()],
    readings: { within: count('within'), warning: count('warning'), critical: count('critical'), no_reference: count('no_reference') },
    risk: { high: risk('high'), moderate: risk('moderate'), low: risk('low'), none: risk(null) },
    stock: stock.map((s) => ({ ...s, kg: round3(s.kg) })),
    activity: activity.map(({ value, place, subject, ...a }): Activity => ({ ...a, ...describe(a.kind, value, place, subject ?? 'Unknown') })),
  };
}

function describe(kind: Activity['kind'], value: string, place: string | null, subject: string): { title: string; detail: string } {
  const kg = () => `${Number(value).toLocaleString('en-PH', { maximumFractionDigits: 3 })} kg`;
  switch (kind) {
    case 'registration': return { title: `${subject} registered`, detail: `${kg()} at ${place}` };
    case 'temperature': return { title: `${Number(value).toLocaleString('en-PH', { maximumFractionDigits: 2 })} °C, ${subject}`, detail: label(place) };
    case 'handling': return { title: `${label(value)}, ${subject}`, detail: label(place) };
    case 'inspection': return { title: `${subject} inspected`, detail: label(value) };
    case 'landing': return { title: `${subject} landed`, detail: `${kg()} at ${place}` };
    case 'storage': return { title: `${subject} stored`, detail: `${kg()} in ${place}` };
    case 'transfer': return { title: `${subject} transferred`, detail: `${kg()} to ${place}` };
    case 'dispatch': return { title: `${subject} dispatched`, detail: `${kg()} for ${place}` };
    case 'delivery': return { title: `${subject} delivered`, detail: `${kg()} at ${place}` };
    case 'return': return { title: `${subject} returned`, detail: `${kg()} to ${place}` };
  }
}
