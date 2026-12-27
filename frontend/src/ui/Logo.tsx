import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';
import { Text } from './Text';
import { color, font } from './theme';

/** Same shapes as assets/brand/mark.svg: a map pin lying on its side is the fish, its tail is made of QR modules. */
const BODY = 'M72 48C62 35 51 22.5 33 22.5a25.5 25.5 0 0 0 0 51C51 73.5 62 61 72 48ZM31 38.5a9.5 9.5 0 1 1 0 19a9.5 9.5 0 0 1 0-19Z';
const TAIL = [[70, 28], [82, 16], [82, 28], [70, 57], [82, 57], [82, 69]] as const;

export function Mark({ size, reversed = false }: { size: number; reversed?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 96 96" aria-hidden>
      <Path fillRule="evenodd" d={BODY} fill={reversed ? '#FFFFFF' : color.navy} />
      {TAIL.map(([x, y]) => <Rect key={`${x}-${y}`} x={x} y={y} width={11} height={11} rx={1.5} fill={reversed ? color.tealBright : color.teal} />)}
    </Svg>
  );
}

export function Logo({ size = 36, reversed = false }: { size?: number; reversed?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.2 }} accessible accessibilityLabel="CATCHTRACE">
      <Mark size={size} reversed={reversed} />
      <Text style={{ fontFamily: font.bold, fontSize: size * 0.5, lineHeight: size * 0.64, letterSpacing: size * 0.02, color: reversed ? '#FFFFFF' : color.navy }}>CATCHTRACE</Text>
    </View>
  );
}

function Module({ x, y, index, size }: { x: number; y: number; index: number; size: number }) {
  const opacity = useSharedValue(1);
  useEffect(() => {
    const step = { duration: 380, easing: Easing.inOut(Easing.quad) };
    opacity.value = withDelay(index * 130, withRepeat(withSequence(withTiming(0.25, step), withTiming(1, step), withDelay(420, withTiming(1, { duration: 1 }))), -1, false, undefined, ReduceMotion.System));
  }, [index, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const unit = size / 96;
  return <Animated.View style={[{ position: 'absolute', left: x * unit, top: y * unit, width: 11 * unit, height: 11 * unit, borderRadius: 1.5 * unit, backgroundColor: color.tealBright }, style]} />;
}

/** The mark with its tail modules pulsing one after another, shown while the app opens. */
export function LoadingMark({ size }: { size: number }) {
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 96 96"><Path fillRule="evenodd" d={BODY} fill="#FFFFFF" /></Svg>
      {TAIL.map(([x, y], index) => <Module key={`${x}-${y}`} x={x} y={y} index={index} size={size} />)}
    </View>
  );
}
