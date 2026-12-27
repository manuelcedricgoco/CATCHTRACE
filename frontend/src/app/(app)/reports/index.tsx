import { Redirect, useRouter } from 'expo-router';
import { ArrowLeftRight, ChevronRight, ClipboardCheck, Fish, Gauge, type LucideIcon, Package, RefreshCw, Thermometer, Truck, Users, Warehouse } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { can } from '@/core/permissions';
import { useServices, useUser } from '@/state/app';
import { useRemote } from '@/state/hooks';
import type { PressState } from '@/ui/Button';
import { ErrorState, Page, Panel, Skeleton } from '@/ui/Page';
import { Text } from '@/ui/Text';
import { color, space, useLayout } from '@/ui/theme';

const ICONS: Record<string, LucideIcon> = { 'catch-volume': Package, 'species-distribution': Fish, 'operator-activity': Users, 'batch-movements': ArrowLeftRight, 'storage-utilization': Warehouse, 'temperature-monitoring': Thermometer, inspections: ClipboardCheck, distribution: Truck, 'risk-monitoring': Gauge, synchronization: RefreshCw };

export default function Reports() {
  const { role } = useUser();
  const { api } = useServices();
  const router = useRouter();
  const { medium } = useLayout();
  const reports = useRemote(api.reports);
  if (!can(role, 'reports.view')) return <Redirect href="/" />;
  return (
    <Page title="Reports" subtitle="Made from the central database, for the period you choose. Print, or save as PDF or Excel.">
      <Panel flush>
        {reports.data ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {reports.data.data.map((r) => {
              const Icon = ICONS[r.key] ?? Package;
              return (
                <Pressable key={r.key} accessibilityRole="link" onPress={() => router.push({ pathname: '/reports/[key]', params: { key: r.key } })} style={(state) => [styles.row, { width: medium ? '50%' : '100%' }, (state as PressState).hovered && { backgroundColor: color.sunken }]}>
                  <Icon size={22} color={color.teal} strokeWidth={1.8} />
                  <View style={{ flex: 1 }}><Text variant="strong">{r.title}</Text><Text variant="small" tone="muted">{r.description}</Text></View>
                  <ChevronRight size={18} color={color.lineStrong} />
                </Pressable>
              );
            })}
          </View>
        ) : reports.error ? <ErrorState offline={reports.offline} message={reports.offline ? 'Reports are made on the server, so they include the work of every device.' : reports.error} onRetry={reports.reload} /> : <Skeleton rows={8} />}
      </Panel>
    </Page>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 76, paddingHorizontal: space.lg, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.line },
});
