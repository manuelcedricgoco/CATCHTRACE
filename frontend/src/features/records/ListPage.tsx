import { SearchX } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { type Query, useDebounced, useSticky } from '@/state/hooks';
import { Button } from '@/ui/Button';
import { SearchField } from '@/ui/Field';
import { EmptyState, ErrorState, Page, Panel, Skeleton } from '@/ui/Page';
import { type Option, Select } from '@/ui/Select';
import { type Column, Table } from '@/ui/Table';
import { space, useLayout } from '@/ui/theme';

export interface Filter<T> { key: string; label: string; options: Option[] | undefined; test: (row: T, value: string) => boolean }

interface Props<T> {
  name: string;
  title: string;
  subtitle?: string;
  back?: string;
  actions?: ReactNode;
  query: Query<T[]>;
  searchHint: string;
  /** All text of a row that search looks through. */
  searchText: (row: T) => (string | null | undefined)[];
  filters?: Filter<T>[];
  columns: Column<T>[];
  card: (row: T) => ReactNode;
  rowKey: (row: T) => string;
  rowLabel: (row: T) => string;
  onPress?: (row: T) => void;
  empty: { title: string; message: string; action?: ReactNode };
  initialSort?: { key: string; descending: boolean };
  /** Content between the header and the list. */
  above?: ReactNode;
  extraControls?: ReactNode;
}

/** The common list screen: search, filters, table or cards, and every loading and empty state. */
export function ListPage<T>({ name, title, subtitle, back, actions, above, ...list }: Props<T>) {
  return (
    <Page title={title} subtitle={subtitle} back={back} actions={actions}>
      {above}
      <Panel flush><RecordList name={name} {...list} /></Panel>
    </Page>
  );
}

export function RecordList<T>({ name, query, searchHint, searchText, filters = [], columns, card, rowKey, rowLabel, onPress, empty, initialSort, extraControls }: Omit<Props<T>, 'title' | 'subtitle' | 'back' | 'actions' | 'above'>) {
  const { medium } = useLayout();
  const [term, setTerm] = useSticky(`${name}.search`, '');
  const [chosen, setChosen] = useSticky<Record<string, string | null>>(`${name}.filters`, {});
  const [, setPage] = useSticky(`${name}.page`, 0);
  const settled = useDebounced(term);
  const words = settled.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = (query.data ?? []).filter((row) => {
    const text = searchText(row).filter(Boolean).join(' ').toLowerCase();
    return words.every((w) => text.includes(w)) && filters.every((f) => !chosen[f.key] || f.test(row, chosen[f.key]!));
  });
  const narrowed = words.length > 0 || filters.some((f) => chosen[f.key]);
  const reset = () => {
    setTerm('');
    setChosen({});
    setPage(0);
  };
  if (query.error && !query.data) return <ErrorState message={query.error} onRetry={query.reload} />;
  return (
    <>
      <View style={[styles.controls, medium && { flexDirection: 'row' }]}>
        <View style={{ flex: medium ? 1.5 : undefined }}><SearchField value={term} onChange={(v) => { setTerm(v); setPage(0); }} placeholder={searchHint} /></View>
        {filters.length || extraControls ? (
          <View style={{ flex: medium ? 1 * (filters.length + (extraControls ? 1 : 0)) : undefined, flexDirection: 'row', gap: space.sm }}>
            {filters.map((f) => <View key={f.key} style={{ flex: 1, minWidth: 0 }}><Select bare label={f.label} placeholder={f.label} options={f.options} value={chosen[f.key] ?? null} onChange={(v) => { setChosen({ ...chosen, [f.key]: v }); setPage(0); }} /></View>)}
            {extraControls}
          </View>
        ) : null}
      </View>
      {query.data === undefined ? <Skeleton /> : (
        <Table
          name={name}
          columns={columns}
          rows={rows}
          rowKey={rowKey}
          rowLabel={rowLabel}
          onPress={onPress}
          card={card}
          initialSort={initialSort}
          empty={narrowed && query.data.length ? <EmptyState icon={SearchX} title="Nothing matches" message="Try other words or remove a filter." action={<Button kind="secondary" label="Clear search and filters" onPress={reset} />} /> : <EmptyState {...empty} />}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  controls: { gap: space.sm, padding: space.md },
});
