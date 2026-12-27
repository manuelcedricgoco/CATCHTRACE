import { StyleSheet, View } from 'react-native';
import { formatKg, round3 } from '@/core/format';
import { label } from '@/core/options';
import { TONES } from '@/ui/Badge';
import { Text } from '@/ui/Text';
import { color } from '@/ui/theme';
import type { PositionRow } from './queries';

const STATES = [
  { state: 'on_hand', name: 'On hand', mark: color.teal },
  { state: 'in_transit', name: 'In transit', mark: TONES.warning.mark },
  { state: 'delivered', name: 'Delivered', mark: color.navy },
] as const;

/** Every kilogram that was registered, accounted for. */
export function Balance({ registered, positions }: { registered: number; positions: PositionRow[] }) {
  const parts = STATES.map((s) => ({ ...s, kg: round3(positions.filter((p) => p.state === s.state).reduce((sum, p) => sum + p.quantity_kg, 0)) })).filter((p) => p.kg > 0);
  const difference = round3(registered - parts.reduce((sum, p) => sum + p.kg, 0));
  return (
    <View style={{ gap: 14 }}>
      <View style={styles.bar} accessible accessibilityRole="image" accessibilityLabel={parts.map((p) => `${p.name} ${formatKg(p.kg)}`).join(', ')}>
        {parts.map((p, i) => <View key={p.state} style={{ flex: p.kg, backgroundColor: p.mark, borderTopLeftRadius: i ? 0 : 4, borderBottomLeftRadius: i ? 0 : 4, borderTopRightRadius: i === parts.length - 1 ? 4 : 0, borderBottomRightRadius: i === parts.length - 1 ? 4 : 0 }} />)}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 24, rowGap: 10 }}>
        {parts.map((p) => (
          <View key={p.state} style={{ gap: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: p.mark }} /><Text variant="small" tone="muted">{p.name}</Text></View>
            <Text variant="heading">{formatKg(p.kg)}</Text>
          </View>
        ))}
      </View>
      <View>
        {positions.map((p) => (
          <View key={`${p.location_uuid}-${p.state}`} style={styles.place}>
            <View style={{ flex: 1 }}>
              <Text variant="label">{p.location ?? 'Unknown location'}</Text>
              <Text variant="small" tone="muted">{p.state === 'in_transit' ? 'On the way there' : p.state === 'delivered' ? 'Delivered' : label(p.type)}</Text>
            </View>
            <Text variant="strong">{formatKg(p.quantity_kg)}</Text>
          </View>
        ))}
      </View>
      {difference !== 0 ? <Text variant="small" tone="red">{formatKg(Math.abs(difference))} is not accounted for. Synchronize, then check the movements.</Text> : <Text variant="small" tone="muted">Adds up to the {formatKg(registered)} registered.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 2, height: 12 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: color.line },
});
