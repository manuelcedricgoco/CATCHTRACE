import { CheckCircle2, CloudOff, CloudUpload, GitCompareArrows, LogIn, type LucideIcon, RefreshCw, XCircle } from 'lucide-react-native';
import { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { useApp, useSyncState } from '@/state/app';
import { useQuery } from '@/state/hooks';
import type { PressState } from '@/ui/Button';
import { TONES, type Tone } from '@/ui/Badge';
import { Text } from '@/ui/Text';
import { color, radius } from '@/ui/theme';

export interface SyncSummary { key: 'online' | 'offline' | 'synchronizing' | 'pending' | 'failed' | 'conflict' | 'signed_out'; text: string; tone: Tone; icon: LucideIcon; waiting: number; failed: number; conflicts: number }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** One answer to "is my work safe?", worst news first. */
export function useSyncSummary(): SyncSummary {
  const { online } = useApp();
  const { phase } = useSyncState();
  const { data } = useQuery((db) => db.first<{ waiting: number; failed: number; conflicts: number }>(`
    SELECT (SELECT COUNT(*) FROM outbox WHERE status IN ('pending', 'sending')) + (SELECT COUNT(*) FROM attachments WHERE server_id IS NULL AND sync_status = 'pending') AS waiting,
      (SELECT COUNT(*) FROM outbox WHERE status = 'failed') + (SELECT COUNT(*) FROM attachments WHERE sync_status = 'failed') AS failed,
      (SELECT COUNT(*) FROM outbox WHERE status = 'conflict') AS conflicts`));
  const { waiting = 0, failed = 0, conflicts = 0 } = data ?? {};
  const base = { waiting, failed, conflicts };
  const rest = waiting ? `, ${waiting} waiting` : '';
  if (phase === 'signed_out') return { ...base, key: 'signed_out', text: 'Sign in to sync', tone: 'warning', icon: LogIn };
  if (phase === 'syncing') return { ...base, key: 'synchronizing', text: 'Synchronizing', tone: 'teal', icon: RefreshCw };
  if (!online || phase === 'offline') return { ...base, key: 'offline', text: `Offline${rest}`, tone: 'neutral', icon: CloudOff };
  if (conflicts) return { ...base, key: 'conflict', text: plural(conflicts, 'conflict', 'conflicts'), tone: 'warning', icon: GitCompareArrows };
  if (failed) return { ...base, key: 'failed', text: `${failed} not accepted`, tone: 'danger', icon: XCircle };
  if (phase === 'error') return { ...base, key: 'offline', text: `Server not reached${rest}`, tone: 'warning', icon: CloudOff };
  if (waiting) return { ...base, key: 'pending', text: `${waiting} waiting to sync`, tone: 'info', icon: CloudUpload };
  return { ...base, key: 'online', text: 'Synchronized', tone: 'success', icon: CheckCircle2 };
}

export function SpinningIcon({ icon: Icon, spinning, size, tint }: { icon: LucideIcon; spinning: boolean; size: number; tint: string }) {
  const turn = useSharedValue(0);
  useEffect(() => {
    if (spinning) turn.value = withRepeat(withTiming(360, { duration: 1100, easing: Easing.linear }), -1, false, undefined, ReduceMotion.System);
    else {
      cancelAnimation(turn);
      turn.value = 0;
    }
  }, [spinning, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return <Animated.View style={style}><Icon size={size} color={tint} strokeWidth={2.2} /></Animated.View>;
}

export function SyncPill({ compact }: { compact?: boolean }) {
  const summary = useSyncSummary();
  const router = useRouter();
  const look = TONES[summary.tone];
  const count = summary.conflicts + summary.failed + summary.waiting;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${summary.text}. Open synchronization`} accessibilityLiveRegion="polite" onPress={() => router.navigate('/sync')} style={(state) => [compact ? styles.compact : [styles.pill, { backgroundColor: look.back }], !compact && (state as PressState).hovered && { opacity: 0.85 }]}>
      <SpinningIcon icon={summary.icon} spinning={summary.key === 'synchronizing'} size={compact ? 20 : 16} tint={compact ? (summary.tone === 'success' ? color.tealBright : summary.tone === 'danger' ? '#FF9A92' : summary.tone === 'warning' ? '#F6C25B' : color.onNavy) : look.text} />
      {compact ? (count ? <Text variant="smallStrong" tone="onNavy">{count}</Text> : null) : <Text variant="smallStrong" style={{ color: look.text }}>{summary.text}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 34, paddingHorizontal: 12, borderRadius: radius.md },
  compact: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minWidth: 44, height: 44, paddingHorizontal: 8 },
});
