import { useRouter } from 'expo-router';
import { ArrowRight, CheckCircle2, ChevronRight, ClipboardCheck, type LucideIcon, Package, Plus, ScanLine, Sparkles, Thermometer, TriangleAlert, OctagonAlert, CircleDashed } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatKg, formatNumber, timeAgo } from '@/core/format';
import { can } from '@/core/permissions';
import { MOVEMENT_ICON } from '@/features/batches/Journey';
import { DayBars } from '@/features/dashboard/DayBars';
import { type Activity, CHART_DAYS, loadDashboard } from '@/features/dashboard/queries';
import { LeafletMap } from '@/features/map/LeafletMap';
import { useSyncSummary } from '@/features/shell/SyncPill';
import { useUser } from '@/state/app';
import { useQuery } from '@/state/hooks';
import { Badge, TONES, type Tone } from '@/ui/Badge';
import { Button, type PressState } from '@/ui/Button';
import { Meter } from '@/ui/Meter';
import { EmptyState, ErrorState, Page, Panel, Skeleton } from '@/ui/Page';
import { Text } from '@/ui/Text';
import { color, radius, space, useLayout } from '@/ui/theme';

export default function Dashboard() {
  const user = useUser();
  const router = useRouter();
  const { width, medium } = useLayout();
  const query = useQuery((db) => loadDashboard(db));
  const go = (href: string) => () => router.navigate(href as never);
  const d = query.data;
  const columns = width >= 1180;
  const actions = (
    <>
      {can(user.role, 'batches.write') ? <Button icon={Plus} label="Register batch" onPress={go('/batches/new')} /> : null}
      <Button kind={can(user.role, 'batches.write') ? 'secondary' : 'primary'} icon={ScanLine} label="Scan QR code" onPress={go('/scan')} />
    </>
  );
  if (!d) return <Page title="Dashboard" actions={actions}><Panel flush>{query.error ? <ErrorState message={query.error} onRetry={query.reload} /> : <Skeleton rows={8} />}</Panel></Page>;

  const readings = d.readings.within + d.readings.warning + d.readings.critical + d.readings.no_reference;
  return (
    <Page title="Dashboard" actions={actions}>
      <View style={[styles.figures, !columns && { flexWrap: 'wrap' }]}>
        <Figure name="Catch batches" value={formatNumber(d.totals.batches)} note={`${d.open} not yet delivered`} onPress={go('/batches')} />
        <Figure name="Total catch" value={formatKg(d.totals.kg)} onPress={go('/batches')} />
        <Figure name="Operators" value={formatNumber(d.totals.operators)} note={`${d.totals.vessels} vessels`} onPress={go('/operators')} />
        <Figure name="Storage facilities" value={formatNumber(d.totals.facilities)} onPress={go('/facilities')} />
        <Figure name="Awaiting inspection" value={formatNumber(d.awaitingInspection)} note="batches without one" onPress={go('/inspections')} />
        <SyncFigure onPress={go('/sync')} />
      </View>

      <View style={[styles.columns, columns && { flexDirection: 'row' }]}>
        <View style={{ flex: columns ? 1.75 : undefined, gap: space.lg, minWidth: 0 }}>
          <Panel title="Needs attention" flush action={d.attention.length > 5 ? <Button small kind="ghost" label={`All ${d.attention.length}`} onPress={go('/risk')} /> : undefined}>
            {d.attention.length ? d.attention.slice(0, 5).map((a) => (
              <Pressable key={a.uuid} accessibilityRole="link" accessibilityLabel={`Batch ${a.batch_code}: ${a.reasons.join(', ')}`} onPress={() => router.push({ pathname: '/batches/[uuid]', params: { uuid: a.uuid } })} style={(state) => [styles.row, (state as PressState).hovered && { backgroundColor: color.sunken }]}>
                {a.level === 'danger' ? <OctagonAlert size={20} color={color.red} /> : <TriangleAlert size={20} color={color.amber} />}
                <View style={{ flex: 1, flexDirection: medium ? 'row' : 'column', alignItems: medium ? 'center' : 'flex-start', gap: medium ? 12 : 4 }}>
                  <View style={{ width: medium ? 190 : undefined }}><Text variant="code">{a.batch_code}</Text><Text variant="small" tone="muted">{a.species}, {formatKg(a.kg)}</Text></View>
                  <View style={{ flex: medium ? 1 : undefined, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{a.reasons.map((r) => <Badge key={r} text={r} tone={r === 'Temperature warning' ? 'warning' : 'danger'} />)}</View>
                </View>
                <ChevronRight size={18} color={color.lineStrong} />
              </Pressable>
            )) : <EmptyState icon={CheckCircle2} title="Nothing needs attention" message="No open batch has high risk, a failed inspection or a temperature outside the reference." />}
          </Panel>
          <Panel title={`Catch, last ${CHART_DAYS} days`} action={<Text variant="small" tone="muted">kg per day</Text>}>
            {d.days.some((x) => x.kg) ? <DayBars days={d.days} /> : <EmptyState icon={Package} title={`No catch in the last ${CHART_DAYS} days`} />}
          </Panel>
          <Panel title="Where fish is now" flush action={<Button small kind="ghost" icon={ArrowRight} label="Open map" onPress={go('/map')} />}>
            {d.stock.length ? (
              <View style={{ flexDirection: medium ? 'row' : 'column', borderTopWidth: 1, borderTopColor: color.line }}>
                <View style={{ flex: medium ? 1.5 : undefined, height: 280 }}><LeafletMap markers={d.stock.map((s) => ({ id: s.uuid, latitude: s.latitude, longitude: s.longitude, type: s.type, label: s.name, tag: formatKg(s.kg) }))} /></View>
                <View style={{ flex: medium ? 1 : undefined, paddingVertical: 6 }}>
                  {d.stock.slice(0, 5).map((s) => <View key={s.uuid} style={styles.place}><Text variant="small" style={{ flex: 1 }} numberOfLines={1}>{s.name}</Text><Text variant="smallStrong">{formatKg(s.kg)}</Text></View>)}
                  {d.stock.length > 5 ? <Text variant="small" tone="muted" style={{ paddingHorizontal: space.lg, paddingTop: 6 }}>And {d.stock.length - 5} more places.</Text> : null}
                </View>
              </View>
            ) : <EmptyState title="No fish on hand" message="Registered fish appears here until it is delivered." />}
          </Panel>
        </View>

        <View style={{ flex: columns ? 1 : undefined, gap: space.lg, minWidth: 0 }}>
          <Panel title="Risk of open batches" action={<Button small kind="ghost" label="Details" onPress={go('/risk')} />}>
            <Shares total={d.open} rows={[['High', d.risk.high, 'danger', OctagonAlert], ['Moderate', d.risk.moderate, 'warning', TriangleAlert], ['Low', d.risk.low, 'success', CheckCircle2], ['Not assessed', d.risk.none, 'neutral', CircleDashed]]} />
          </Panel>
          <Panel title="Temperatures, last 7 days" action={<Button small kind="ghost" label="Details" onPress={go('/temperatures')} />}>
            {readings ? <Shares total={readings} rows={[['Critical', d.readings.critical, 'danger', OctagonAlert], ['Warning', d.readings.warning, 'warning', TriangleAlert], ['Within reference', d.readings.within, 'success', CheckCircle2], ...(d.readings.no_reference ? [['No reference', d.readings.no_reference, 'neutral', CircleDashed] as Share] : [])]} /> : <Text tone="muted">No readings were recorded in this period.</Text>}
          </Panel>
          <Panel title="Recent activity" flush>
            {d.activity.length ? d.activity.map((a) => <ActivityRow key={a.key} activity={a} onPress={a.batch_uuid ? () => router.push({ pathname: '/batches/[uuid]', params: { uuid: a.batch_uuid! } }) : go('/facilities')} />) : <EmptyState title="No activity yet" />}
          </Panel>
        </View>
      </View>
    </Page>
  );
}

function Figure({ name, value, note, onPress }: { name: string; value: ReactNode; note?: string; onPress: () => void }) {
  const { width } = useLayout();
  const columns = width >= 1180;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`${name}${typeof value === 'string' ? `, ${value}` : ''}${note ? `, ${note}` : ''}`} onPress={onPress} style={(state) => [styles.figure, columns ? { flex: 1 } : { width: width >= 700 ? '33.333%' : '50%' }, (state as PressState).hovered && { backgroundColor: color.sunken }]}>
      <Text variant="small" tone="muted" numberOfLines={1}>{name}</Text>
      {typeof value === 'string' ? <Text variant="figure" numberOfLines={1}>{value}</Text> : value}
      <Text variant="small" tone="muted" numberOfLines={1}>{note ?? ' '}</Text>
    </Pressable>
  );
}

function SyncFigure({ onPress }: { onPress: () => void }) {
  const sync = useSyncSummary();
  const open = sync.waiting + sync.failed + sync.conflicts;
  return <Figure name="Waiting to sync" value={formatNumber(open)} note={sync.conflicts ? `${sync.conflicts} in conflict` : sync.failed ? `${sync.failed} not accepted` : sync.text} onPress={onPress} />;
}

type Share = [string, number, Tone, LucideIcon];

function Shares({ rows, total }: { rows: Share[]; total: number }) {
  return (
    <View style={{ gap: 12 }}>
      {rows.map(([name, n, tone, Icon]) => (
        <View key={name} style={{ gap: 5 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><Icon size={15} color={TONES[tone].text} /><Text variant="label" style={{ flex: 1 }}>{name}</Text><Text variant="strong">{formatNumber(n)}</Text></View>
          <Meter share={total ? n / total : 0} tone={tone} />
        </View>
      ))}
    </View>
  );
}

const OTHER_ICON = { temperature: Thermometer, handling: Sparkles, inspection: ClipboardCheck };

function ActivityRow({ activity: a, onPress }: { activity: Activity; onPress: () => void }) {
  const Icon = a.kind in OTHER_ICON ? OTHER_ICON[a.kind as keyof typeof OTHER_ICON] : MOVEMENT_ICON[a.kind as keyof typeof MOVEMENT_ICON];
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={(state) => [styles.activity, (state as PressState).hovered && { backgroundColor: color.sunken }]}>
      <Icon size={17} color={color.muted} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}><Text variant="small" style={{ fontFamily: 'PublicSans_500Medium' }}>{a.title}</Text><Text variant="small" tone="muted">{a.detail}</Text></View>
      <Text variant="small" tone="muted">{timeAgo(a.at)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  figures: { flexDirection: 'row', backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: radius.lg, overflow: 'hidden' },
  figure: { paddingHorizontal: space.lg, paddingVertical: 13, gap: 1, borderRightWidth: 1, borderBottomWidth: 1, borderColor: color.line, marginRight: -1, marginBottom: -1 },
  columns: { gap: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: space.lg, paddingVertical: 9, borderTopWidth: 1, borderTopColor: color.line },
  place: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: space.lg },
  activity: { flexDirection: 'row', gap: 10, paddingHorizontal: space.lg, paddingVertical: 9, borderTopWidth: 1, borderTopColor: color.line },
});
