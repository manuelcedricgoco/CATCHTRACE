import { useRouter } from 'expo-router';
import { ChevronRight, type LucideIcon, UserRound } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { label } from '@/core/options';
import { can } from '@/core/permissions';
import { NAV } from '@/features/shell/nav';
import { useUser } from '@/state/app';
import { Page, Panel } from '@/ui/Page';
import { Text } from '@/ui/Text';
import { color, space } from '@/ui/theme';

const TABS = ['/', '/batches', '/scan', '/map'];

/** Everything that does not fit in the tab bar on a phone. */
export default function More() {
  const user = useUser();
  return (
    <Page title="More">
      <Panel flush><Row href="/profile" icon={UserRound} title={user.name} hint={`${label(user.role)}, ${user.email}`} first /></Panel>
      {NAV.slice(1).map((group) => {
        const items = group.items.filter((item) => !TABS.includes(item.href) && (!item.needs || can(user.role, item.needs)));
        return items.length ? (
          <View key={group.title} style={{ gap: 6 }}>
            <Text variant="smallStrong" tone="muted">{group.title}</Text>
            <Panel flush>{items.map((item, i) => <Row key={item.href} href={item.href} icon={item.icon} title={item.label} hint={item.hint} first={i === 0} />)}</Panel>
          </View>
        ) : null;
      })}
    </Page>
  );
}

function Row({ href, icon: Icon, title, hint, first }: { href: string; icon: LucideIcon; title: string; hint?: string; first: boolean }) {
  const router = useRouter();
  return (
    <Pressable accessibilityRole="link" onPress={() => router.navigate(href as never)} style={({ pressed }) => [styles.row, !first && styles.divided, pressed && { backgroundColor: color.hover }]}>
      <Icon size={22} color={color.teal} strokeWidth={1.8} />
      <View style={{ flex: 1 }}><Text variant="strong">{title}</Text>{hint ? <Text variant="small" tone="muted">{hint}</Text> : null}</View>
      <ChevronRight size={18} color={color.lineStrong} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingHorizontal: space.lg, paddingVertical: 8 },
  divided: { borderTopWidth: 1, borderTopColor: color.line },
});
