import { Redirect, useLocalSearchParams } from 'expo-router';
import { FileSpreadsheet, FileText, Printer } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { fromLocal, formatDate, formatDateTime, localDay, toIso, toLocal } from '@/core/format';
import { reportHtml } from '@/core/html';
import { can } from '@/core/permissions';
import { useFacilities, useOperators, useSpecies } from '@/features/options';
import { CardRow, When } from '@/features/records/Bits';
import { asInstant, isNumeric, reportCell } from '@/features/reports/cells';
import { printHtml, saveFile } from '@/platform/files';
import { useServices, useUser } from '@/state/app';
import { errorText, useDebounced, useRemote, useSticky } from '@/state/hooks';
import { StatusBadge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { DateField } from '@/ui/DateField';
import { useFeedback } from '@/ui/Feedback';
import { SearchField } from '@/ui/Field';
import { EmptyState, ErrorState, Page, Panel, Skeleton } from '@/ui/Page';
import { Select } from '@/ui/Select';
import { Table } from '@/ui/Table';
import { Text } from '@/ui/Text';
import { color, space, useLayout } from '@/ui/theme';

const MIME = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

const daysAgo = (days: number): string => toIso(new Date(Date.now() - days * 86_400_000));
const monthStart = (): string => {
  const t = toLocal(new Date());
  return fromLocal({ ...t, day: 1, hour: 12, minute: 0 });
};

export default function ReportScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { role } = useUser();
  const { api } = useServices();
  const { toast } = useFeedback();
  const { medium } = useLayout();
  const [from, setFrom] = useSticky<string>('report.from', daysAgo(30));
  const [to, setTo] = useSticky<string>('report.to', toIso(new Date()));
  const [filters, setFilters] = useSticky<Record<string, string | null>>(`report.${key}.filters`, {});
  const [term, setTerm] = useSticky(`report.${key}.search`, '');
  const [busy, setBusy] = useState<string | null>(null);
  const species = useSpecies();
  const operators = useOperators();
  const facilities = useFacilities();
  const search = useDebounced(term, 400).trim();
  const query = { from: localDay(from), to: localDay(to), search, ...filters };
  const report = useRemote(() => api.report(key, query), [key, query]);
  const info = useRemote(api.reports).data?.data.find((r) => r.key === key);
  const r = report.data?.key === key ? report.data : undefined;
  if (!can(role, 'reports.view')) return <Redirect href="/" />;

  const run = async (what: string, action: () => Promise<void>) => {
    setBusy(what);
    try {
      await action();
    } catch (error) {
      toast('error', 'The report was not created', errorText(error));
    } finally {
      setBusy(null);
    }
  };
  const save = (format: 'pdf' | 'xlsx') => run(format, async () => {
    await saveFile(`catchtrace-${key}-${query.from}-to-${query.to}.${format}`, await api.exportReport(key, format, query), MIME[format]);
    toast('success', format === 'pdf' ? 'PDF saved' : 'Excel file saved');
  });
  const print = () => run('print', () => printHtml(reportHtml(r!, 'CATCHTRACE', reportCell)));
  const period = (start: string) => { setFrom(start); setTo(toIso(new Date())); };
  const options = { species: ['Species', species], operator: ['Operator', operators], facility: ['Facility', facilities] } as const;

  return (
    <Page
      back="/reports"
      title={r?.title ?? info?.title ?? 'Report'}
      subtitle={r?.description ?? info?.description}
      actions={
        <>
          <Button kind="secondary" icon={Printer} label="Print" busy={busy === 'print'} disabled={!r?.rows.length} onPress={print} />
          <Button kind="secondary" icon={FileText} label="PDF" busy={busy === 'pdf'} disabled={!r?.rows.length} onPress={() => save('pdf')} />
          <Button kind="secondary" icon={FileSpreadsheet} label="Excel" busy={busy === 'xlsx'} disabled={!r?.rows.length} onPress={() => save('xlsx')} />
        </>
      }
    >
      <Panel>
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: medium ? 'row' : 'column', gap: space.md, alignItems: medium ? 'flex-end' : 'stretch' }}>
            <View style={{ flex: medium ? 1 : undefined }}><DateField clearable={false} label="From" mode="date" value={from} max={to} onChange={(v) => v && setFrom(v)} /></View>
            <View style={{ flex: medium ? 1 : undefined }}><DateField clearable={false} label="To" mode="date" value={to} min={from} max={toIso(new Date())} onChange={(v) => v && setTo(v)} /></View>
            <View style={{ flexDirection: 'row', gap: space.xs, paddingBottom: 2 }}>
              <Button small kind="ghost" label="7 days" onPress={() => period(daysAgo(6))} />
              <Button small kind="ghost" label="30 days" onPress={() => period(daysAgo(29))} />
              <Button small kind="ghost" label="This month" onPress={() => period(monthStart())} />
            </View>
          </View>
          <View style={{ flexDirection: medium ? 'row' : 'column', gap: space.md }}>
            <View style={{ flex: medium ? 1.4 : undefined }}><SearchField value={term} onChange={setTerm} placeholder="Search in this report" /></View>
            {(info?.filters ?? []).map((name) => <View key={name} style={{ flex: medium ? 1 : undefined }}><Select bare label={options[name][0]} placeholder={`All ${{ species: 'species', operator: 'operators', facility: 'facilities' }[name]}`} options={options[name][1]} value={filters[name] ?? null} onChange={(v) => setFilters({ ...filters, [name]: v })} /></View>)}
          </View>
        </View>
      </Panel>
      {r ? (
        <Panel flush>
          <View style={styles.summary}>
            {r.summary.map(([name, value]) => <View key={name} style={{ gap: 1, minWidth: 110 }}><Text variant="small" tone="muted">{name}</Text><Text variant="heading">{typeof value === 'number' ? reportCell(value, 'number') : value}</Text></View>)}
            <View style={{ flex: 1 }} />
            {report.loading ? <ActivityIndicator color={color.teal} accessibilityLabel="Updating" /> : null}
          </View>
          <Table
            key={key}
            name={`report.${key}.${JSON.stringify(query)}`}
            pageSize={25}
            rows={r.rows.map((row, index) => ({ row, index }))}
            rowKey={(x) => String(x.index)}
            rowLabel={(x) => `Row ${x.index + 1}`}
            columns={r.columns.map((c) => ({
              key: c.key,
              title: c.label,
              align: isNumeric(c.type) ? 'right' as const : undefined,
              code: c.type === 'code',
              flex: c.type === 'code' || c.type === 'status' ? 1.6 : isNumeric(c.type) ? 0.9 : 1.2,
              sort: (x: { row: typeof r.rows[number] }) => (isNumeric(c.type) && x.row[c.key] !== null ? Number(x.row[c.key]) : x.row[c.key]),
              cell: (x: { row: typeof r.rows[number] }) => (c.type === 'datetime' && x.row[c.key] ? <When at={asInstant(x.row[c.key]!)} /> : c.type === 'status' && x.row[c.key] ? <StatusBadge status={String(x.row[c.key])} /> : <Text variant={c.type === 'code' ? 'code' : 'label'} numberOfLines={3}>{reportCell(x.row[c.key], c.type)}</Text>),
            }))}
            card={(x) => {
              const [first, ...rest] = r.columns;
              return <CardRow title={reportCell(x.row[first.key], first.type)} lines={rest.map((c) => { const text = reportCell(x.row[c.key], c.type); return text && `${c.label}: ${text}`; })} />;
            }}
            empty={<EmptyState title="Nothing in this period" message="Choose a longer period or remove a filter." />}
          />
          <Text variant="small" tone="muted" style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>{formatDate(from)} to {formatDate(to)}. Generated {formatDateTime(r.generated_at)}.</Text>
        </Panel>
      ) : (
        <Panel flush>{report.error ? <ErrorState offline={report.offline} message={report.offline ? 'Reports are made on the server, so they include the work of every device.' : report.error} onRetry={report.reload} /> : <Skeleton rows={6} />}</Panel>
      )}
      {r && report.error ? <Text variant="small" tone="red">{report.error} The figures above are from before.</Text> : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 28, rowGap: 10, padding: space.lg },
});
