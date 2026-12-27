import { reloadAppAsync } from 'expo';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { Button } from '@/ui/Button';
import { LoadingMark } from '@/ui/Logo';
import { Text } from '@/ui/Text';
import { color } from '@/ui/theme';

type Boot = { step: 'starting' | 'waiting' | 'ready' } | { step: 'failed'; message: string };

/** Never waits forever: a failure or a slow start says what is happening and offers a way on. */
export function Splash({ boot }: { boot: Boot }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 12000);
    return () => clearTimeout(timer);
  }, []);
  const message = boot.step === 'failed' ? boot.message : boot.step === 'waiting' ? 'CATCHTRACE is already open in another tab. Close it to continue here.' : slow ? 'Opening is taking longer than usual.' : null;
  const retry = boot.step === 'failed' || (slow && boot.step === 'starting');
  return (
    <View style={styles.screen}>
      <Animated.View entering={FadeIn.duration(260).reduceMotion(ReduceMotion.System)}><LoadingMark size={132} /></Animated.View>
      <Animated.View entering={FadeInDown.duration(300).delay(120).reduceMotion(ReduceMotion.System)} style={{ alignItems: 'center', gap: 8 }}>
        <Text style={styles.name}>CATCHTRACE</Text>
        <Text tone="onNavyMuted" center>Trace Every Catch. Monitor Every Journey.</Text>
      </Animated.View>
      <View style={styles.message} accessibilityLiveRegion="polite">
        {message ? <Text tone="onNavy" center>{message}</Text> : null}
        {retry ? <Button kind="secondary" label="Try again" onPress={() => void reloadAppAsync()} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.navy, alignItems: 'center', justifyContent: 'center', gap: 18, padding: 24 },
  name: { fontFamily: 'PublicSans_700Bold', fontSize: 30, lineHeight: 38, letterSpacing: 1.5, color: '#FFFFFF' },
  message: { minHeight: 110, maxWidth: 440, alignItems: 'center', gap: 16, paddingTop: 12 },
});
