import type { ReactNode } from 'react';
import { View } from 'react-native';
import { formatDate, formatTime } from '@/core/format';
import { Text } from '@/ui/Text';

/** Two-line table cell: what it is, then the detail. */
export function Cell({ main, sub, code, extra }: { main: string; sub?: string | null; code?: boolean; extra?: ReactNode }) {
  return (
    <View style={{ gap: 1 }}>
      <Text variant={code ? 'code' : 'label'} numberOfLines={1}>{main}</Text>
      {sub ? <Text variant="small" tone="muted" numberOfLines={1}>{sub}</Text> : null}
      {extra}
    </View>
  );
}

/** Phone card: title left, state right, facts below. */
export function CardRow({ title, code, badge, lines, foot }: { title: string; code?: boolean; badge?: ReactNode; lines?: (string | null | undefined | false)[]; foot?: ReactNode }) {
  return (
    <View style={{ gap: 3 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <Text variant={code ? 'code' : 'strong'} style={[{ flex: 1 }, code && { fontSize: 15 }]}>{title}</Text>
        {badge}
      </View>
      {lines?.filter(Boolean).map((line, i) => <Text key={i} variant="small" tone="muted">{line}</Text>)}
      {foot ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 5 }}>{foot}</View> : null}
    </View>
  );
}

/** Table cell for a moment: the date, then the time and who recorded it. */
export const When = ({ at, by, extra }: { at: string; by?: string | null; extra?: ReactNode }) => <Cell main={formatDate(at)} sub={by ? `${formatTime(at)}, ${by}` : formatTime(at)} extra={extra} />;
