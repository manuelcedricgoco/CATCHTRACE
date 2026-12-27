import { usePathname, useRouter } from 'expo-router';
import { CircleUserRound, Grid2x2, LogIn, LogOut, type LucideIcon, UserRound } from 'lucide-react-native';
import { type ReactNode, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { label } from '@/core/options';
import { can } from '@/core/permissions';
import { useSignIn } from '@/features/auth/useSignIn';
import { useApp, useServices, useUser } from '@/state/app';
import { useForm } from '@/state/hooks';
import { Button, type PressState } from '@/ui/Button';
import { useFeedback } from '@/ui/Feedback';
import { FormError, TextField } from '@/ui/Field';
import { Logo, Mark } from '@/ui/Logo';
import { Dialog, Popover } from '@/ui/Overlay';
import { Text } from '@/ui/Text';
import { color, radius, useLayout, type ViewRef } from '@/ui/theme';
import { NAV } from './nav';
import { SyncPill } from './SyncPill';

const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`));

export function Shell({ children }: { children: ReactNode }) {
  const { wide } = useLayout();
  const { expired } = useApp();
  return wide ? (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: color.background }}>
      <Sidebar />
      <View style={{ flex: 1, minWidth: 0 }}>
        <TopBar />
        {expired ? <ExpiredBar /> : null}
        <View role="main" style={{ flex: 1 }}>{children}</View>
      </View>
    </View>
  ) : (
    <View style={{ flex: 1, backgroundColor: color.background }}>
      <MobileHeader />
      {expired ? <ExpiredBar /> : null}
      <View role="main" style={{ flex: 1 }}>{children}</View>
      <BottomTabs />
    </View>
  );
}

function Sidebar() {
  const { role } = useUser();
  const path = usePathname();
  const router = useRouter();
  return (
    <View role="navigation" style={styles.sidebar}>
      <View style={styles.sidebarHead}><Logo size={34} reversed /></View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 20, gap: 10 }}>
        {NAV.map((group) => (
          <View key={group.title} style={{ gap: 1 }}>
            {group.title ? <Text variant="small" tone="onNavyMuted" style={styles.group}>{group.title}</Text> : null}
            {group.items.filter((item) => !item.needs || can(role, item.needs)).map(({ href, label: text, icon: Icon }) => {
              const active = isActive(path, href);
              return (
                <Pressable key={href} accessibilityRole="link" accessibilityState={{ selected: active }} onPress={() => router.navigate(href as never)} style={(state) => [styles.navItem, (state as PressState).hovered && { backgroundColor: '#123659' }, active && { backgroundColor: '#1A4571' }]}>
                  <Icon size={18} color={active ? color.tealBright : color.onNavyMuted} strokeWidth={2} />
                  <Text variant="label" style={{ color: active ? '#FFFFFF' : '#D5E0EB' }}>{text}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function useSignOut() {
  const { db } = useServices();
  const { signOut } = useApp();
  const { confirm } = useFeedback();
  return async () => {
    const waiting = (await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM outbox'))?.n ?? 0;
    const ok = await confirm({
      title: 'Sign out?',
      message: waiting ? `${waiting} ${waiting === 1 ? 'change has' : 'changes have'} not reached the server yet. They stay on this device and are sent when you sign in here again.` : 'You need a connection to sign in again.',
      confirmLabel: 'Sign out',
    });
    if (ok !== null) await signOut();
  };
}

function TopBar() {
  const user = useUser();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const anchor = useRef<ViewRef>(null);
  const leave = useSignOut();
  const go = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  return (
    <View role="banner" style={styles.topBar}>
      <View style={{ flex: 1 }} />
      <SyncPill />
      <View ref={anchor} collapsable={false}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Account menu for ${user.name}`} onPress={() => setOpen(true)} style={(state) => [styles.account, (state as PressState).hovered && { backgroundColor: color.hover }]}>
          <CircleUserRound size={26} color={color.navy} strokeWidth={1.7} />
          <View>
            <Text variant="smallStrong">{user.name}</Text>
            <Text variant="small" tone="muted" style={{ fontSize: 12, lineHeight: 15 }}>{label(user.role)}</Text>
          </View>
        </Pressable>
      </View>
      <Popover open={open} onClose={() => setOpen(false)} anchor={anchor} title="Account" width={220}>
        <MenuRow icon={UserRound} text="My account" onPress={go(() => router.navigate('/profile'))} />
        <MenuRow icon={LogOut} text="Sign out" onPress={go(leave)} />
      </Popover>
    </View>
  );
}

export function MenuRow({ icon: Icon, text, onPress, tint = color.text }: { icon: LucideIcon; text: string; onPress: () => void; tint?: string }) {
  return (
    <Pressable accessibilityRole="menuitem" onPress={onPress} style={(state) => [styles.menuRow, ((state as PressState).hovered || state.pressed) && { backgroundColor: color.hover }]}>
      <Icon size={18} color={tint} />
      <Text variant="label" style={{ color: tint }}>{text}</Text>
    </Pressable>
  );
}

function MobileHeader() {
  const insets = useSafeAreaInsets();
  return (
    <View role="banner" style={[styles.mobileHeader, { paddingTop: insets.top }]}>
      <Mark size={30} reversed />
      <Text style={{ flex: 1, fontFamily: 'PublicSans_700Bold', fontSize: 16, letterSpacing: 0.7, color: '#FFFFFF' }}>CATCHTRACE</Text>
      <SyncPill compact />
    </View>
  );
}

function BottomTabs() {
  const path = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const items = [NAV[0].items[0], NAV[1].items[0], NAV[1].items[1], NAV[1].items[4], { href: '/more', label: 'More', icon: Grid2x2 }];
  const known = items.slice(0, 4).some((item) => isActive(path, item.href));
  const short: Record<string, string> = { '/': 'Home', '/batches': 'Batches', '/scan': 'Scan' };
  return (
    <View role="navigation" style={[styles.tabs, { paddingBottom: insets.bottom }]}>
      {items.map(({ href, label: text, icon: Icon }) => {
        const active = href === '/more' ? !known : isActive(path, href);
        const scan = href === '/scan';
        return (
          <Pressable key={href} accessibilityRole="tab" accessibilityLabel={text} accessibilityState={{ selected: active }} onPress={() => router.navigate(href as never)} style={styles.tab}>
            <View style={scan ? styles.scan : undefined}><Icon size={scan ? 24 : 22} color={scan ? '#FFFFFF' : active ? color.teal : color.muted} strokeWidth={active || scan ? 2.3 : 1.9} /></View>
            <Text style={{ fontFamily: active ? 'PublicSans_600SemiBold' : 'PublicSans_500Medium', fontSize: 12, lineHeight: 16, color: active ? color.teal : color.muted }}>{short[href] ?? text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Offline work continues without a session. Only syncing needs a new sign-in. */
function ExpiredBar() {
  const { signIn } = useSignIn();
  const { email } = useUser();
  const [open, setOpen] = useState(false);
  const form = useForm({ password: '' }, (v) => ({ password: v.password ? undefined : 'Enter your password.' }));
  const submit = async () => {
    if (await form.submit((v) => signIn(email, v.password))) setOpen(false);
  };
  return (
    <View style={styles.expired}>
      <LogIn size={18} color={color.amber} />
      <Text variant="label" style={{ flex: 1, color: color.amber }}>Your session ended. You can keep working. Sign in again to synchronize.</Text>
      <Button small label="Sign in" onPress={() => setOpen(true)} />
      <Dialog open={open} onClose={() => setOpen(false)} title="Sign in again" description={email} width={420} footer={<Button label="Sign in" busy={form.busy} onPress={submit} />}>
        <FormError message={form.errors.form} />
        <TextField label="Password" password required value={form.values.password} onChange={(v) => form.set('password', v)} error={form.errors.password} autoComplete="current-password" onSubmit={submit} />
      </Dialog>
    </View>
  );
}

export { useSignOut };

const styles = StyleSheet.create({
  sidebar: { width: 236, backgroundColor: color.navy },
  sidebarHead: { height: 64, justifyContent: 'center', paddingHorizontal: 16 },
  group: { paddingHorizontal: 10, paddingBottom: 2, fontSize: 12 },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: 11, height: 33, paddingHorizontal: 10, borderRadius: radius.md },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 60, paddingHorizontal: 20, backgroundColor: color.surface, borderBottomWidth: 1, borderBottomColor: color.line },
  account: { flexDirection: 'row', alignItems: 'center', gap: 9, height: 44, paddingHorizontal: 8, borderRadius: radius.md },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, paddingHorizontal: 14 },
  mobileHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 14, paddingRight: 6, minHeight: 52, backgroundColor: color.navy },
  tabs: { flexDirection: 'row', backgroundColor: color.surface, borderTopWidth: 1, borderTopColor: color.line },
  tab: { flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'flex-end', gap: 3, paddingBottom: 7 },
  scan: { width: 46, height: 46, marginTop: -16, borderRadius: 23, backgroundColor: color.teal, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: color.surface },
  expired: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: color.amberSoft },
});
