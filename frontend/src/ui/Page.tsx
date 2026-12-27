import { useRouter } from 'expo-router';
import { ArrowLeft, CloudOff, Inbox, type LucideIcon, TriangleAlert } from 'lucide-react-native';
import { type ReactNode, useEffect } from 'react';
import { ScrollView, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { FadeIn, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Button, IconButton } from './Button';
import { Text } from './Text';
import { color, isWeb, radius, space, useLayout } from './theme';

interface PageProps { title: string; subtitle?: string; back?: string; actions?: ReactNode; children: ReactNode; /** Narrower pages for forms. */ narrow?: boolean; badge?: ReactNode }

/** Scrolling page with a consistent header. `back` is where the arrow leads when there is no history. */
export function Page({ title, subtitle, back, actions, children, narrow, badge }: PageProps) {
  const { wide, medium } = useLayout();
  const router = useRouter();
  useEffect(() => {
    if (isWeb) document.title = `${title} · CATCHTRACE`;
  }, [title]);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace(back as never));
  return (
    <ScrollView style={{ flex: 1, backgroundColor: color.background }} contentContainerStyle={{ paddingHorizontal: wide ? 28 : medium ? 24 : 16, paddingTop: wide ? 24 : 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Animated.View entering={FadeIn.duration(140).reduceMotion(ReduceMotion.System)} style={{ width: '100%', maxWidth: narrow ? 760 : 1320, alignSelf: 'center', gap: space.lg }}>
        <View style={[styles.header, !medium && { flexDirection: 'column', alignItems: 'stretch' }]}>
          <View style={{ flex: medium ? 1 : undefined, flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
            {back ? <IconButton icon={ArrowLeft} label="Back" onPress={goBack} style={{ marginLeft: -10, marginTop: wide ? -3 : -8 }} /> : null}
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 4 }}>
                <Text variant="title">{title}</Text>
                {badge}
              </View>
              {subtitle ? <Text tone="muted">{subtitle}</Text> : null}
            </View>
          </View>
          {actions ? <View style={styles.actions}>{actions}</View> : null}
        </View>
        {children}
      </Animated.View>
    </ScrollView>
  );
}

/** A plain bordered panel. */
export function Panel({ title, action, children, flush, style }: { title?: string; action?: ReactNode; children: ReactNode; flush?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.panel, style]}>
      {title ? <View style={styles.panelHead}><Text variant="heading" style={{ flex: 1 }}>{title}</Text>{action}</View> : null}
      <View style={flush ? undefined : { padding: space.lg, paddingTop: title ? 0 : space.lg }}>{children}</View>
    </View>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, message, action }: { icon?: LucideIcon; title: string; message?: string; action?: ReactNode }) {
  return (
    <View style={styles.state}>
      <Icon size={30} color={color.lineStrong} strokeWidth={1.6} />
      <Text variant="heading" center>{title}</Text>
      {message ? <Text tone="muted" center style={{ maxWidth: 420 }}>{message}</Text> : null}
      {action ? <View style={{ marginTop: space.sm }}>{action}</View> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry, offline }: { message: string; onRetry: () => void; offline?: boolean }) {
  return <EmptyState icon={offline ? CloudOff : TriangleAlert} title={offline ? 'This needs a connection' : 'This could not be loaded'} message={message} action={<Button kind="secondary" label="Try again" onPress={onRetry} />} />;
}

function Bar({ width, height = 14 }: { width: `${number}%` | number; height?: number }) {
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value = withRepeat(withTiming(0.45, { duration: 700 }), -1, true, undefined, ReduceMotion.System);
  }, [opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[{ width, height, borderRadius: radius.sm, backgroundColor: '#E3EAF0' }, style]} />;
}

export function Skeleton({ rows = 5 }: { rows?: number }) {
  return (
    <View accessibilityLabel="Loading" style={{ gap: 18, padding: space.lg }}>
      {Array.from({ length: rows }, (_, i) => <View key={i} style={{ gap: 8 }}><Bar width={`${62 - (i % 3) * 12}%`} /><Bar width={`${36 + (i % 2) * 14}%`} height={10} /></View>)}
    </View>
  );
}

/** Label and value pairs. */
export function Details({ items, columns = 2 }: { items: [string, ReactNode][]; columns?: 1 | 2 | 3 }) {
  const { medium } = useLayout();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg }}>
      {items.map(([name, value]) => (
        <View key={name} style={{ width: medium ? `${100 / columns}%` : columns === 1 ? '100%' : '50%', paddingRight: space.md, gap: 2 }}>
          <Text variant="small" tone="muted">{name}</Text>
          {typeof value === 'string' || typeof value === 'number' ? <Text variant="label">{value}</Text> : (value ?? <Text variant="label" tone="muted">Not recorded</Text>)}
        </View>
      ))}
    </View>
  );
}

/** Explains something the user should know before relying on what is on screen. */
export function Notice({ icon: Icon, tone = 'info', children, action }: { icon: LucideIcon; tone?: 'info' | 'warning' | 'danger' | 'neutral'; children: ReactNode; action?: ReactNode }) {
  const look = { info: [color.oceanSoft, color.ocean], warning: [color.amberSoft, color.amber], danger: [color.redSoft, color.red], neutral: ['#E9EEF3', '#40546A'] }[tone];
  const { medium } = useLayout();
  return (
    <View style={[styles.notice, { backgroundColor: look[0] }]}>
      <Icon size={18} color={look[1]} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, flexDirection: medium ? 'row' : 'column', alignItems: 'flex-start', gap: space.sm }}>
        <View style={medium ? { flex: 1 } : undefined}>{typeof children === 'string' ? <Text variant="small" style={{ fontSize: 14, lineHeight: 20 }}>{children}</Text> : children}</View>
        {action}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  panel: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: radius.lg, overflow: 'hidden' },
  panelHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, minHeight: 50, paddingVertical: 6 },
  state: { alignItems: 'center', gap: 6, paddingVertical: 40, paddingHorizontal: space.xl },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: space.md, borderRadius: radius.md },
});
