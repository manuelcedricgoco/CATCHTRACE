import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSticky } from '@/state/hooks';
import { formatNumber } from '@/core/format';
import { IconButton, type PressState } from './Button';
import { Text } from './Text';
import { color, space, useLayout } from './theme';

export interface Column<T> {
  key: string;
  title: string;
  /** Share of the width. */
  flex?: number;
  /** Holds a batch or delivery code, which must never be cut off. */
  code?: boolean;
  align?: 'right';
  /** Makes the column sortable. */
  sort?: (row: T) => string | number | null;
  cell: (row: T) => ReactNode;
}

interface Props<T> {
  /** Remembers page and order while the app is open. */
  name: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onPress?: (row: T) => void;
  /** What a screen reader calls the row. */
  rowLabel: (row: T) => string;
  /** The same record as a card, for narrow screens. */
  card: (row: T) => ReactNode;
  empty: ReactNode;
  pageSize?: number;
  initialSort?: { key: string; descending: boolean };
}

const CODE_WIDTH = 170;
const least = (column: Column<never>) => Math.max((column.flex ?? 1) * 92, column.code ? CODE_WIDTH : 0);

/** A sortable, paged table where its columns fit, and a list of cards where they do not. */
export function Table<T>({ name, columns, rows, rowKey, onPress, rowLabel, card, empty, pageSize = 20, initialSort }: Props<T>) {
  const { medium, wide, width } = useLayout();
  const [measured, setMeasured] = useState<number | null>(null);
  const room = measured ?? width - (wide ? 280 : 48);
  const fits = medium && room >= columns.reduce((sum, c) => sum + least(c as Column<never>), 16);
  const share = (column: Column<T>) => ({ flex: column.flex ?? 1, minWidth: column.code ? CODE_WIDTH : 0 });
  const [page, setPage] = useSticky(`${name}.page`, 0);
  const [sort, setSort] = useSticky(`${name}.sort`, initialSort ?? null);

  const by = columns.find((c) => c.key === sort?.key)?.sort;
  const sorted = by ? [...rows].sort((a, b) => compare(by(a), by(b)) * (sort!.descending ? -1 : 1)) : rows;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages - 1);
  const shown = sorted.slice(current * pageSize, (current + 1) * pageSize);
  if (!rows.length) return <>{empty}</>;

  const change = (column: Column<T>) => {
    setSort(sort?.key === column.key ? { key: column.key, descending: !sort.descending } : { key: column.key, descending: false });
    setPage(0);
  };

  const table = (
    <View accessibilityRole={'table' as never}>
      <View style={styles.head}>
        {columns.map((column) => {
          const active = sort?.key === column.key;
          const Icon = active ? (sort!.descending ? ArrowDown : ArrowUp) : ChevronsUpDown;
          return (
            <Pressable key={column.key} disabled={!column.sort} accessibilityRole={column.sort ? 'button' : undefined} accessibilityLabel={column.sort ? `Sort by ${column.title}` : column.title} onPress={() => change(column)} style={[styles.headCell, share(column), column.align === 'right' && { justifyContent: 'flex-end' }]}>
              <Text variant="smallStrong" numberOfLines={2} style={{ flexShrink: 1, textAlign: column.align, color: active ? color.text : color.muted }}>{column.title}</Text>
              {column.sort ? <Icon size={13} color={active ? color.teal : color.lineStrong} /> : null}
            </Pressable>
          );
        })}
      </View>
      {shown.map((row) => (
        <Pressable key={rowKey(row)} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={rowLabel(row)} onPress={() => onPress?.(row)} style={(state) => [styles.row, onPress && (state as PressState).hovered && { backgroundColor: color.sunken }]}>
          {columns.map((column) => <View key={column.key} style={[styles.cell, share(column), column.align === 'right' && { alignItems: 'flex-end' }]}>{wrap(column.cell(row))}</View>)}
        </Pressable>
      ))}
    </View>
  );

  return (
    <View onLayout={(e) => setMeasured(Math.round(e.nativeEvent.layout.width))}>
      {fits ? table : (
        shown.map((row, index) => (
          <Pressable key={rowKey(row)} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={rowLabel(row)} onPress={() => onPress?.(row)} style={({ pressed }) => [styles.card, index > 0 && styles.divided, pressed && { backgroundColor: color.sunken }]}>
            {card(row)}
          </Pressable>
        ))
      )}
      <View style={styles.foot}>
        <Text variant="small" tone="muted">{pages > 1 ? `${formatNumber(current * pageSize + 1)}–${formatNumber(Math.min(rows.length, (current + 1) * pageSize))} of ${formatNumber(rows.length)}` : `${formatNumber(rows.length)} ${rows.length === 1 ? 'record' : 'records'}`}</Text>
        {pages > 1 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <IconButton icon={ChevronLeft} label="Previous page" disabled={current === 0} onPress={() => setPage(current - 1)} />
            <Text variant="label">{current + 1} / {pages}</Text>
            <IconButton icon={ChevronRight} label="Next page" disabled={current >= pages - 1} onPress={() => setPage(current + 1)} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const wrap = (content: ReactNode) => (typeof content === 'string' || typeof content === 'number' ? <Text variant="label" numberOfLines={2}>{content}</Text> : content);

function compare(a: string | number | null, b: string | number | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'en', { numeric: true });
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', backgroundColor: color.sunken, borderBottomWidth: 1, borderTopWidth: 1, borderColor: color.line, paddingHorizontal: 8 },
  headCell: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 38, paddingVertical: 4, paddingHorizontal: 8 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 54, paddingHorizontal: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line },
  cell: { paddingHorizontal: 8 },
  card: { paddingHorizontal: space.lg, paddingVertical: 14 },
  divided: { borderTopWidth: 1, borderTopColor: color.line },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, paddingHorizontal: space.lg },
});
