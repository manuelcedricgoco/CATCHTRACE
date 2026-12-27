import { type ReactNode, useEffect } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Rect } from 'react-native-svg';
import { Logo, Mark } from '@/ui/Logo';
import { Text } from '@/ui/Text';
import { color, isWeb, useLayout } from '@/ui/theme';

/** Code modules that thin out towards the text and stay clear of the logo. Fixed, so they never flicker between renders. */
const scatter = (i: number) => {
  const n = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
  return n - Math.floor(n);
};
const [ACROSS, DOWN] = [24, 18];
const MODULES = Array.from({ length: ACROSS * DOWN }, (_, i) => ({ x: i % ACROSS, y: Math.floor(i / ACROSS), seed: scatter(i) })).filter((m) => (m.x > 9 || m.y > 2) && m.seed < (0.7 * (m.x / ACROSS) + 0.3 * (1 - m.y / DOWN)) ** 3.4);

function ModuleField() {
  return (
    <Svg viewBox={`0 0 ${ACROSS} ${DOWN}`} preserveAspectRatio="xMaxYMin slice" style={StyleSheet.absoluteFill} width="100%" height="100%">
      {MODULES.map((m) => <Rect key={`${m.x}-${m.y}`} x={m.x + 0.06} y={m.y + 0.06} width={0.88} height={0.88} rx={0.1} fill={color.tealBright} opacity={0.1 + m.seed * 0.5} />)}
    </Svg>
  );
}

export function AuthFrame({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  const { wide } = useLayout();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (isWeb) document.title = `${title} · CATCHTRACE`;
  }, [title]);
  const form = (
    <View style={{ width: '100%', maxWidth: 400, gap: 20 }}>
      <View style={{ gap: 4 }}>
        <Text variant="display">{title}</Text>
        <Text tone="muted">{intro}</Text>
      </View>
      {children}
    </View>
  );
  if (wide) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: color.surface }}>
        <View style={styles.brand}>
          <ModuleField />
          <Logo size={44} reversed />
          <View style={{ gap: 14, maxWidth: 440 }}>
            <Text style={styles.tagline}>Trace Every Catch.{'\n'}Monitor Every Journey.</Text>
            <Text tone="onNavyMuted">Catch traceability and cold-chain monitoring for the fisherfolk, landing sites and storage facilities of Mamburao, Occidental Mindoro.</Text>
          </View>
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.side} keyboardShouldPersistTaps="handled">{form}</ScrollView>
      </View>
    );
  }
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: color.surface }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" bounces={false}>
        <View style={[styles.top, { paddingTop: insets.top + 36 }]}>
          <ModuleField />
          <Mark size={68} reversed />
          <Text style={{ fontFamily: 'PublicSans_700Bold', fontSize: 23, lineHeight: 30, letterSpacing: 1.1, color: '#FFFFFF' }}>CATCHTRACE</Text>
          <Text variant="small" tone="onNavyMuted">Trace Every Catch. Monitor Every Journey.</Text>
        </View>
        <View style={{ alignItems: 'center', paddingHorizontal: 20, paddingTop: 28, paddingBottom: insets.bottom + 28 }}>{form}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  brand: { flex: 1.05, backgroundColor: color.navy, padding: 56, justifyContent: 'space-between', overflow: 'hidden' },
  tagline: { fontFamily: 'PublicSans_700Bold', fontSize: 40, lineHeight: 48, letterSpacing: -0.6, color: '#FFFFFF' },
  side: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 48 },
  top: { backgroundColor: color.navy, alignItems: 'center', gap: 4, paddingBottom: 30, overflow: 'hidden' },
});
