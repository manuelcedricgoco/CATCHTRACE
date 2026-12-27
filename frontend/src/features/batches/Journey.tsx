import { Anchor, ArrowLeftRight, ClipboardCheck, Fish, type LucideIcon, PackageCheck, Snowflake, Sparkles, Truck, Undo2 } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatDateTime, formatKg } from '@/core/format';
import { label } from '@/core/options';
import type { MovementType, SyncStatus } from '@/core/types';
import { StatusBadge, SyncBadge } from '@/ui/Badge';
import { Text } from '@/ui/Text';
import { color } from '@/ui/theme';
import { Photos } from '../monitoring/Photos';
import type { BatchDetail, MovementRow } from './queries';

export const MOVEMENT_ICON: Record<MovementType, LucideIcon> = { registration: Fish, landing: Anchor, storage: Snowflake, transfer: ArrowLeftRight, dispatch: Truck, delivery: PackageCheck, return: Undo2 };

export function describeMovement(m: MovementRow): string {
  const kg = formatKg(m.quantity_kg);
  const [from, to] = [m.source ?? 'an unknown place', m.destination ?? 'an unknown place'];
  switch (m.type) {
    case 'registration': return `${kg} caught at ${to}`;
    case 'landing': return `${kg} landed at ${to}`;
    case 'storage': return `${kg} stored in ${to}`;
    case 'transfer': return `${kg} moved from ${from} to ${to}`;
    case 'dispatch': return `${kg} left ${from} for ${to}`;
    case 'delivery': return `${kg} accepted at ${to}`;
    case 'return': return `${kg} came back to ${to}`;
  }
}

interface Entry { key: string; at: string; icon: LucideIcon; title: string; lines: (string | null | false)[]; badge?: ReactNode; sync: SyncStatus; error?: string | null; major: boolean; photos?: string }

/** The batch's story from catch to buyer, in the order it happened. */
export function Journey({ detail }: { detail: BatchDetail }) {
  const entries: Entry[] = [
    ...detail.movements.map((m): Entry => ({ key: m.uuid, at: m.moved_at, icon: MOVEMENT_ICON[m.type], title: describeMovement(m), major: true, sync: m.sync_status, error: m.sync_error, lines: [m.recorded_by && `Recorded by ${m.recorded_by}`, m.capacity_override ? `Stored above capacity: ${m.override_reason}` : null, m.remarks] })),
    ...detail.handling.map((h): Entry => ({ key: h.uuid, at: h.handled_at, icon: Sparkles, title: `${label(h.activity)}${h.location ? ` at ${h.location}` : ''}`, major: false, sync: h.sync_status, error: h.sync_error, badge: <StatusBadge status={h.condition} />, lines: [h.recorded_by && `Recorded by ${h.recorded_by}`, h.remarks], photos: h.photos ? h.uuid : undefined })),
    ...detail.inspections.map((i): Entry => ({ key: i.uuid, at: i.inspected_at, icon: ClipboardCheck, title: 'Inspected', major: false, sync: i.sync_status, error: i.sync_error, badge: <StatusBadge status={i.grade} />, lines: [i.recorded_by && `Inspected by ${i.recorded_by}${i.verified_at ? ', verified by an Administrator' : ''}`, i.remarks], photos: i.photos ? i.uuid : undefined })),
  ].sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? -1 : 1));
  return (
    <View role="list">
      {entries.map((entry, index) => {
        const Icon = entry.icon;
        return (
          <View key={entry.key} role="listitem" style={styles.row}>
            <View style={styles.rail}>
              <View style={[styles.dot, entry.major ? { backgroundColor: color.navy } : { backgroundColor: color.surface, borderWidth: 1.5, borderColor: color.lineStrong }]}><Icon size={16} color={entry.major ? '#FFFFFF' : color.muted} strokeWidth={2} /></View>
              {index < entries.length - 1 ? <View style={styles.line} /> : null}
            </View>
            <View style={{ flex: 1, gap: 3, paddingBottom: 20 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4, minHeight: 32 }}>
                <Text variant={entry.major ? 'strong' : 'label'} style={{ flexShrink: 1 }}>{entry.title}</Text>
                {entry.badge}
                <SyncBadge status={entry.sync} />
              </View>
              <Text variant="small" tone="muted">{formatDateTime(entry.at)}</Text>
              {entry.lines.filter(Boolean).map((line, i) => <Text key={i} variant="small" tone={i === 0 ? 'muted' : 'text'}>{line}</Text>)}
              {entry.error ? <Text variant="small" tone="red">{entry.error}</Text> : null}
              {entry.photos ? <View style={{ paddingTop: 6 }}><Photos subject={entry.photos} /></View> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  rail: { width: 32, alignItems: 'center' },
  dot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  line: { flex: 1, width: 2, backgroundColor: color.line },
});
