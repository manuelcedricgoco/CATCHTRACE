import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { PressState } from './Button';
import { Text } from './Text';
import { color, TOUCH, useLayout } from './theme';

/** Tabs within a page. */
export function Segments<T extends string>({ items, value, onChange }: { items: { value: T; label: string; count?: number }[]; value: T; onChange: (value: T) => void }) {
  const { wide } = useLayout();
  return (
    <View style={styles.line}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist">
        {items.map((item) => {
          const active = item.value === value;
          return (
            <Pressable key={item.value} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onChange(item.value)} style={(state) => [styles.tab, { minHeight: wide ? 44 : TOUCH }, (state as PressState).hovered && { backgroundColor: color.sunken }, active && styles.active]}>
              <Text variant="label" style={{ color: active ? color.tealDark : color.muted }}>{item.label}</Text>
              {item.count === undefined ? null : <Text variant="small" tone="muted">{item.count}</Text>}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { borderBottomWidth: 1, borderBottomColor: color.line },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  active: { borderBottomColor: color.teal },
});
