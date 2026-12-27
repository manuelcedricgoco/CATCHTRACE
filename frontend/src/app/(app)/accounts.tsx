import { Redirect } from 'expo-router';
import { Info, Pencil, Plus, UserCheck, UserX } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Account } from '@/core/api';
import { timeAgo } from '@/core/format';
import { label } from '@/core/options';
import { can } from '@/core/permissions';
import type { Role } from '@/core/types';
import { passwordProblem } from '@/features/auth/password';
import { FormDialog } from '@/features/records/FormDialog';
import { useServices, useUser } from '@/state/app';
import { errorText, useForm, useRemote } from '@/state/hooks';
import { ActiveBadge, Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { useFeedback } from '@/ui/Feedback';
import { Choice, TextField } from '@/ui/Field';
import { ErrorState, Notice, Page, Panel, Skeleton } from '@/ui/Page';
import { Text } from '@/ui/Text';
import { color, space, useLayout } from '@/ui/theme';

const ROLES: { value: Role; label: string }[] = [{ value: 'administrator', label: 'Administrator' }, { value: 'operator', label: 'Operator' }, { value: 'field_inspector', label: 'Field Inspector' }];
const ROLE_TEXT: Record<Role, string> = {
  administrator: 'Everything, including accounts, settings, references and deleting records.',
  operator: 'Batches, movements, deliveries, operators, vessels, temperatures and reports.',
  field_inspector: 'Inspections, handling and temperatures. Can see batches but not change them.',
};

export default function Accounts() {
  const me = useUser();
  const { api } = useServices();
  const { medium } = useLayout();
  const { confirm, toast } = useFeedback();
  const accounts = useRemote(api.accounts);
  const [form, setForm] = useState<Account | 'new' | null>(null);
  if (!can(me.role, 'accounts.manage')) return <Redirect href="/" />;
  const list = accounts.data?.data ?? [];
  const limit = accounts.data?.limit ?? 3;
  const full = list.length >= limit;

  const toggle = async (account: Account) => {
    if (account.is_active) {
      const answer = await confirm({ title: 'Deactivate this account?', subject: `${account.name}, ${account.email}`, message: 'They are signed out at once and cannot sign in. Everything they recorded stays.', confirmLabel: 'Deactivate', danger: true });
      if (answer === null) return;
    }
    try {
      await api.setAccountActive(account.uuid, !account.is_active);
      toast('success', account.is_active ? `${account.name} was deactivated` : `${account.name} can sign in again`);
      accounts.reload();
    } catch (error) {
      toast('error', 'The account was not changed', errorText(error));
    }
  };

  return (
    <Page title="Accounts" subtitle={accounts.data ? `${list.length} of ${limit} accounts in use.` : 'Who can sign in.'} actions={<Button icon={Plus} label="Add account" disabled={!accounts.data || full} onPress={() => setForm('new')} />}>
      {full ? <Notice icon={Info}>{`All ${limit} accounts are in use. To give access to someone else, edit an existing account. Deactivated accounts still count, because their records stay linked to them.`}</Notice> : null}
      <Panel flush>
        {accounts.data ? list.map((account, i) => (
          <View key={account.uuid} style={[styles.row, i > 0 && styles.divided, !medium && { flexDirection: 'column', alignItems: 'stretch' }]}>
            <View style={{ flex: medium ? 1 : undefined, gap: 2 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}><Text variant="strong">{account.name}</Text>{account.uuid === me.uuid ? <Badge text="You" tone="teal" /> : null}<ActiveBadge active={account.is_active} /></View>
              <Text variant="small" tone="muted">{account.email}</Text>
              <Text variant="small"><Text variant="smallStrong">{label(account.role)}. </Text>{ROLE_TEXT[account.role]}</Text>
              <Text variant="small" tone="muted">{account.last_login_at ? `Last signed in ${timeAgo(account.last_login_at)}` : 'Has not signed in yet'}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button small kind="secondary" icon={Pencil} label="Edit" onPress={() => setForm(account)} />
              {account.uuid === me.uuid ? null : <Button small kind="ghost" icon={account.is_active ? UserX : UserCheck} label={account.is_active ? 'Deactivate' : 'Activate'} onPress={() => toggle(account)} />}
            </View>
          </View>
        )) : accounts.error ? <ErrorState offline={accounts.offline} message={accounts.offline ? 'Accounts are managed on the server.' : accounts.error} onRetry={accounts.reload} /> : <Skeleton rows={3} />}
      </Panel>
      {form ? <AccountForm account={form === 'new' ? null : form} self={form !== 'new' && form.uuid === me.uuid} onClose={() => setForm(null)} onSaved={accounts.reload} /> : null}
    </Page>
  );
}

function AccountForm({ account, self, onClose, onSaved }: { account: Account | null; self: boolean; onClose: () => void; onSaved: () => void }) {
  const { api } = useServices();
  const { toast } = useFeedback();
  const form = useForm({ name: account?.name ?? '', email: account?.email ?? '', role: account?.role ?? (null as Role | null), password: '' }, (v) => ({
    name: v.name.trim() ? undefined : 'Enter the name.',
    email: /^\S+@\S+\.\S+$/.test(v.email.trim()) ? undefined : 'Enter an email address.',
    role: v.role ? undefined : 'Choose a role.',
    password: account && !v.password ? undefined : passwordProblem(v.password),
  }));
  const { values: v, errors: e, set } = form;
  const submit = async () => {
    const done = await form.submit(async (values) => {
      const body = { name: values.name.trim(), email: values.email.trim(), role: values.role, ...(values.password ? { password: values.password } : {}) };
      if (account) await api.updateAccount(account.uuid, body);
      else await api.createAccount(body);
      toast('success', account ? 'Account updated' : `${body.name} can now sign in`);
      onSaved();
    });
    if (done) onClose();
  };
  return (
    <FormDialog title={account ? 'Edit account' : 'Add an account'} dirty={form.dirty} busy={form.busy} error={e.form} onClose={onClose} onSave={submit}>
      <TextField autoFocus label="Name" required value={v.name} onChange={(x) => set('name', x)} error={e.name} autoCapitalize="words" />
      <TextField label="Email address" required value={v.email} onChange={(x) => set('email', x)} error={e.email} keyboardType="email-address" autoCapitalize="none" />
      {self ? null : <Choice label="Role" required options={ROLES} value={v.role} onChange={(x) => set('role', x)} error={e.role} hint={v.role ? ROLE_TEXT[v.role] : undefined} />}
      <TextField label={account ? 'New password' : 'Password'} required={!account} password value={v.password} onChange={(x) => set('password', x)} error={e.password} hint={account ? 'Leave empty to keep the current one. A new password signs them out everywhere.' : 'At least 10 characters, with letters and numbers. Give it to them in person.'} autoComplete="new-password" />
    </FormDialog>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  divided: { borderTopWidth: 1, borderTopColor: color.line },
});
