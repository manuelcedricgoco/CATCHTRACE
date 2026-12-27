import { useState } from 'react';
import { type GestureResponderEvent, type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { formatCelsius, formatDate, formatDateTime, formatTime } from '@/core/format';
import { label } from '@/core/options';
import type { Evaluation } from '@/core/types';
import { TONES } from '@/ui/Badge';
import { Text } from '@/ui/Text';
import { color, floating, isWeb, radius } from '@/ui/theme';

export interface Reading { uuid: string; celsius: number; measured_at: string; evaluation: Evaluation; threshold_max: number | null; threshold_critical: number | null }

const HEIGHT = 230;
const PAD = { top: 16, right: 14, bottom: 28, left: 42 };
const MARK: Record<Evaluation, string> = { within: TONES.success.mark, warning: TONES.warning.mark, critical: TONES.danger.mark, no_reference: TONES.neutral.mark };

/** Recorded readings over time, against the reference that applied when each was taken. */
export function TemperatureChart({ readings }: { readings: Reading[] }) {
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const points = [...readings].sort((a, b) => (a.measured_at < b.measured_at ? -1 : 1)).map((r) => ({ ...r, time: new Date(r.measured_at).getTime() }));
  if (points.length < 2) return null;

  const last = points[points.length - 1];
  const [max, critical] = [last.threshold_max, last.threshold_critical];
  const values = [...points.map((p) => p.celsius), ...(max === null ? [] : [max]), ...(critical === null ? [] : [critical])];
  const step = [0.5, 1, 2, 5, 10, 20].find((s) => (Math.max(...values) - Math.min(...values)) / s <= 5) ?? 50;
  const low = Math.floor((Math.min(...values) - step * 0.2) / step) * step;
  const high = Math.ceil((Math.max(...values) + step * 0.2) / step) * step;
  const [start, end] = [points[0].time, last.time];
  const plot = Math.max(1, width - PAD.left - PAD.right);
  const x = (t: number) => PAD.left + ((t - start) / Math.max(1, end - start)) * plot;
  const y = (c: number) => PAD.top + (1 - (c - low) / (high - low)) * (HEIGHT - PAD.top - PAD.bottom);
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step);
  const days = (end - start) / 86_400_000;
  const times = width > 460 ? [0, 1 / 3, 2 / 3, 1] : [0, 1];

  const find = (at: number) => {
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.time) - at) < Math.abs(x(points[best].time) - at)) best = i;
    });
    setActive(best);
  };
  const touch = (event: GestureResponderEvent) => find(event.nativeEvent.locationX);
  const hover = isWeb ? { onPointerMove: (event: { nativeEvent: { offsetX?: number } }) => find(event.nativeEvent.offsetX ?? 0), onPointerLeave: () => setActive(null) } : null;
  const shown = active === null ? null : points[active];
  const over = points.filter((p) => p.evaluation === 'warning' || p.evaluation === 'critical').length;

  return (
    <View onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)} style={{ height: HEIGHT }} accessible accessibilityRole="image" accessibilityLabel={`${points.length} temperature readings from ${formatDateTime(points[0].measured_at)} to ${formatDateTime(last.measured_at)}. ${over} outside the reference.`}>
      {width ? (
        <>
          <Svg width={width} height={HEIGHT}>
            {ticks.map((t) => (
              <G key={t}>
                <Line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={color.line} strokeWidth={1} />
                <SvgText x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize={12} fontFamily="PublicSans_400Regular" fill={color.muted}>{`${t}°`}</SvgText>
              </G>
            ))}
            {times.map((f) => {
              const iso = new Date(start + f * (end - start)).toISOString();
              return <SvgText key={f} x={PAD.left + f * plot} y={HEIGHT - 8} textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'} fontSize={12} fontFamily="PublicSans_400Regular" fill={color.muted}>{days > 1.5 ? formatDate(iso).replace(/, \d{4}$/, '') : formatTime(iso)}</SvgText>;
            })}
            {([[max, 'Maximum', color.amberMark], [critical, 'Critical', color.redMark]] as const).map(([value, name, stroke]) =>
              value === null || (name === 'Critical' && max !== null && Math.abs(y(value) - y(max)) < 3) ? null : (
                <G key={name}>
                  <Line x1={PAD.left} x2={width - PAD.right} y1={y(value)} y2={y(value)} stroke={stroke} strokeWidth={1.5} strokeDasharray="5 4" />
                  <SvgText x={width - PAD.right} y={name === 'Critical' ? y(value) - 5 : y(value) + (critical !== null && y(max!) - y(critical) < 18 ? 14 : -5)} textAnchor="end" fontSize={12} fontFamily="PublicSans_600SemiBold" fill={color.text}>{`${name} ${formatCelsius(value)}`}</SvgText>
                </G>
              ))}
            <Path d={points.map((p, i) => `${i ? 'L' : 'M'}${x(p.time)} ${y(p.celsius)}`).join('')} fill="none" stroke={color.navy} strokeWidth={2} strokeLinejoin="round" />
            {shown ? <Line x1={x(shown.time)} x2={x(shown.time)} y1={PAD.top} y2={HEIGHT - PAD.bottom} stroke={color.lineStrong} strokeWidth={1} /> : null}
            {points.map((p, i) => <Circle key={p.uuid} cx={x(p.time)} cy={y(p.celsius)} r={i === active ? 6.5 : points.length > 40 ? 3.5 : 5} fill={MARK[p.evaluation]} stroke="#FFFFFF" strokeWidth={2} />)}
            <Rect x={0} y={0} width={width} height={HEIGHT} fill="transparent" />
          </Svg>
          <View style={StyleSheet.absoluteFill} onStartShouldSetResponder={() => true} onResponderGrant={touch} onResponderMove={touch} {...(hover as object)} />
          {shown ? (
            <View pointerEvents="none" style={[styles.tip, floating, { top: 6, left: Math.max(4, Math.min(width - 184, x(shown.time) > width / 2 ? x(shown.time) - 190 : x(shown.time) + 12)) }]}>
              <Text variant="strong">{formatCelsius(shown.celsius)}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: MARK[shown.evaluation] }} /><Text variant="small">{label(shown.evaluation)}</Text></View>
              <Text variant="small" tone="muted">{formatDateTime(shown.measured_at)}</Text>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tip: { position: 'absolute', width: 178, padding: 10, gap: 2, backgroundColor: color.surface, borderRadius: radius.md, borderWidth: 1, borderColor: color.line },
});
