import { useState } from 'react';
import { type GestureResponderEvent, type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, { Line, Path, Text as SvgText } from 'react-native-svg';
import { formatDate, formatKg, formatNumber } from '@/core/format';
import { Text } from '@/ui/Text';
import { color, floating, isWeb, radius } from '@/ui/theme';
import type { Day } from './queries';

const HEIGHT = 200;
const PAD = { top: 12, right: 4, bottom: 26, left: 44 };
const STEPS = [10, 20, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000];
const date = (day: string) => formatDate(`${day}T04:00:00Z`);

/** Registered weight per day. One measure, so one color and no legend. */
export function DayBars({ days }: { days: Day[] }) {
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const top = Math.max(...days.map((d) => d.kg), 1);
  const step = STEPS.find((s) => top / s <= 4) ?? 100000;
  const high = Math.ceil(top / step) * step;
  const plot = Math.max(1, width - PAD.left - PAD.right);
  const slot = plot / days.length;
  const bar = Math.min(26, slot - 2);
  const y = (kg: number) => PAD.top + (1 - kg / high) * (HEIGHT - PAD.top - PAD.bottom);
  const base = y(0);
  const find = (x: number) => setActive(x < PAD.left ? null : Math.min(days.length - 1, Math.floor((x - PAD.left) / slot)));
  const hover = isWeb ? { onPointerMove: (e: { nativeEvent: { offsetX?: number } }) => find(e.nativeEvent.offsetX ?? 0), onPointerLeave: () => setActive(null) } : null;
  const shown = active === null ? null : days[active];
  const every = width > 560 ? 2 : 4;
  return (
    <View style={{ height: HEIGHT }} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} accessible accessibilityRole="image" accessibilityLabel={`Catch per day. ${days.filter((d) => d.kg).map((d) => `${date(d.day)}: ${formatKg(d.kg)}`).join('. ')}`}>
      {width ? (
        <>
          <Svg width={width} height={HEIGHT}>
            {Array.from({ length: Math.round(high / step) + 1 }, (_, i) => i * step).map((t) => (
              <Line key={t} x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={t ? color.line : color.lineStrong} strokeWidth={1} />
            ))}
            {Array.from({ length: Math.round(high / step) + 1 }, (_, i) => i * step).map((t) => <SvgText key={t} x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize={12} fontFamily="PublicSans_400Regular" fill={color.muted}>{formatNumber(t)}</SvgText>)}
            {days.map((d, i) => {
              const x = PAD.left + i * slot + (slot - bar) / 2;
              const h = base - y(d.kg);
              const r = Math.min(4, h, bar / 2);
              return h > 0 ? <Path key={d.day} d={`M${x} ${base}V${base - h + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${base}Z`} fill={i === active ? color.tealDark : color.teal} /> : null;
            })}
            {days.map((d, i) => ((days.length - 1 - i) % every === 0 ? <SvgText key={d.day} x={Math.min(PAD.left + (i + 0.5) * slot, width - 20)} y={HEIGHT - 7} textAnchor="middle" fontSize={12} fontFamily="PublicSans_400Regular" fill={color.muted}>{date(d.day).replace(/, \d{4}$/, '')}</SvgText> : null))}
          </Svg>
          <View style={StyleSheet.absoluteFill} onStartShouldSetResponder={() => true} onResponderGrant={(e: GestureResponderEvent) => find(e.nativeEvent.locationX)} onResponderMove={(e: GestureResponderEvent) => find(e.nativeEvent.locationX)} {...(hover as object)} />
          {shown ? (
            <View pointerEvents="none" style={[styles.tip, floating, { left: Math.max(4, Math.min(width - 154, PAD.left + (active! + 0.5) * slot - 75)) }]}>
              <Text variant="small" tone="muted">{date(shown.day)}</Text>
              <Text variant="strong">{formatKg(shown.kg)}</Text>
              <Text variant="small">{shown.batches} {shown.batches === 1 ? 'batch' : 'batches'}</Text>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tip: { position: 'absolute', top: 2, width: 150, padding: 9, backgroundColor: color.surface, borderRadius: radius.md, borderWidth: 1, borderColor: color.line },
});
