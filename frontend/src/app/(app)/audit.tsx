import { Redirect } from 'expo-router';
import { ChevronLeft, ChevronRight, SearchX } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { AuditEntry } from '@/core/api';
import { fieldName } from '@/core/fields';
import { formatDateTime, formatNumber } from '@/core/format';
import { can } from '@/core/permissions';
import { useServices, useUser } from '@/state/app';
import { useDebounced, useRemote } from '@/state/hooks';
import { Badge, type Tone } from '@/ui/Badge';
import { IconButton, type PressState } from '@/ui/Button';
import { SearchField } from '@/ui/Field';
import { Dialog } from '@/ui/Overlay';
import { Details, EmptyState, ErrorState, Page, Panel, Skeleton } from '@/ui/Page';
import { Select } from '@/ui/Select';
import { Text } from '@/ui/Text';
import { color, radius, space, useLayout } from '@/ui/theme';

const ACTIONS: Record<string, [string, Tone]> = {
  created: ['Created', 'success'], updated: ['Changed', 'info'], deleted: ['Deleted', 'danger'], login: ['Signed in', 'neutral'], logout: ['Signed out', 'neutral'], login_failed: ['Sign-in failed', 'warning'],
  account_created: ['Account added', 'success'], account_updated: ['Account changed', 'info'], settings_updated: ['Settings changed', 'info'], conflict_resolved: ['Conflict resolved', 'warning'], report_exported: ['Report exported', 'neutral'],
};

export default function Audit() {
  const { role } = useUser();
  const { api } = useServices();
  const { medium } = useLayout();
  const [term, setTerm] = useState('');
  const [action, setAction] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<AuditEntry | null>(null);
  const search = useDebounced(term, 350).trim();
  const logs = useRemote(() => api.auditLogs({ search, action, page, per_page: 25 }), [search, action, page]);
  if (!can(role, 'audit.view')) return <Redirect href="/" />;
  const meta = logs.data?.meta;
  return (
    <Page title="Audit log" subtitle="Every change and sign-in. Entries cannot be edited.">
      <Panel flush>
        <View style={{ flexDirection: medium ? 'row' : 'column', gap: space.sm, padding: space.md }}>
          <View style={{ flex: medium ? 2 : undefined }}><SearchField value={term} onChange={(v) => { setTerm(v); setPage(1); }} placeholder="Search batch, name or record" /></View>
          <View style={{ flex: medium ? 1 : undefined }}><Select bare label="Action" placeholder="All actions" options={Object.entries(ACTIONS).map(([value, [text]]) => ({ value, label: text }))} value={action} onChange={(v) => { setAction(v); setPage(1); }} /></View>
        </View>
        {logs.data ? (logs.data.data.length ? logs.data.data.map((entry) => {
          const [text, tone] = ACTIONS[entry.action] ?? [entry.action, 'neutral'];
          return (
            <Pressable key={entry.id} accessibilityRole="button" accessibilityLabel={entry.summary} onPress={() => setOpen(entry)} style={(state) => [styles.row, (state as PressState).hovered && { backgroundColor: color.sunken }]}>
              <View style={{ width: medium ? 150 : undefined }}><Badge text={text} tone={tone} /></View>
              <View style={{ flex: 1, minWidth: 200 }}><Text variant="label">{entry.summary}</Text><Text variant="small" tone="muted">{entry.account ?? 'System'}, {formatDateTime(entry.created_at)}</Text></View>
            </Pressable>
          );
        }) : <EmptyState icon={SearchX} title="Nothing matches" message="Try other words or another action." />) : logs.error ? <ErrorState offline={logs.offline} message={logs.offline ? 'The audit log is kept on the server.' : logs.error} onRetry={logs.reload} /> : <Skeleton rows={8} />}
        {meta && meta.total > 0 ? (
          <View style={styles.foot}>
            <Text variant="small" tone="muted">{formatNumber(meta.total)} entries</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <IconButton icon={ChevronLeft} label="Previous page" disabled={page <= 1 || logs.loading} onPress={() => setPage(page - 1)} />
              <Text variant="label">{meta.current_page} / {meta.last_page}</Text>
              <IconButton icon={ChevronRight} label="Next page" disabled={page >= meta.last_page || logs.loading} onPress={() => setPage(page + 1)} />
            </View>
          </View>
        ) : null}
      </Panel>
      {open ? <Entry entry={open} onClose={() => setOpen(null)} /> : null}
    </Page>
  );
}

const show = (value: unknown): string => (value === null || value === undefined || value === '' ? 'Empty' : typeof value === 'object' ? JSON.stringify(value) : String(value));

function Entry({ entry, onClose }: { entry: AuditEntry; onClose: () => void }) {
  const keys = [...new Set([...Object.keys(entry.old_values ?? {}), ...Object.keys(entry.new_values ?? {})])].filter((k) => !/(^|_)(id|uuid)$/.test(k) || k === 'uuid').filter((k) => k !== 'uuid' && k !== 'version');
  return (
    <Dialog open onClose={onClose} title={entry.summary} width={640}>
      <Details items={[['By', entry.account ?? 'System'], ['When', formatDateTime(entry.created_at)]]} />
      {keys.length ? (
        <View style={styles.table}>
          <View style={[styles.line, { backgroundColor: color.sunken }]}><Text variant="smallStrong" tone="muted" style={{ flex: 1 }}>Detail</Text>{entry.old_values ? <Text variant="smallStrong" tone="muted" style={{ flex: 1 }}>Before</Text> : null}<Text variant="smallStrong" tone="muted" style={{ flex: 1 }}>{entry.old_values ? 'After' : 'Value'}</Text></View>
          {keys.map((key) => <View key={key} style={[styles.line, { borderTopWidth: 1, borderTopColor: color.line }]}><Text variant="small" tone="muted" style={{ flex: 1 }}>{fieldName(key)}</Text>{entry.old_values ? <Text variant="small" style={{ flex: 1 }}>{show(entry.old_values[key])}</Text> : null}<Text variant="small" style={{ flex: 1 }}>{entry.new_values ? show(entry.new_values[key]) : 'Deleted'}</Text></View>)}
        </View>
      ) : null}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, minHeight: 56, paddingHorizontal: space.lg, paddingVertical: 8, borderTopWidth: 1, borderTopColor: color.line },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, minHeight: 48, borderTopWidth: 1, borderTopColor: color.line },
  table: { borderWidth: 1, borderColor: color.line, borderRadius: radius.md, overflow: 'hidden' },
  line: { flexDirection: 'row', gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
});
