import { KeyRound, LogOut } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { label } from '@/core/options';
import { passwordProblem } from '@/features/auth/password';
import { FormDialog } from '@/features/records/FormDialog';
import { useSignOut } from '@/features/shell/Shell';
import { DEVICE_NAME, useApp, useServices, useUser } from '@/state/app';
import { useForm, useQuery } from '@/state/hooks';
import { Button } from '@/ui/Button';
import { useFeedback } from '@/ui/Feedback';
import { TextField } from '@/ui/Field';
import { Details, Page, Panel } from '@/ui/Page';
import { Text } from '@/ui/Text';
import { space } from '@/ui/theme';

export default function Profile() {
  const user = useUser();
  const { online, serverUrl } = useApp();
  const leave = useSignOut();
  const [changing, setChanging] = useState(false);
  const device = useQuery((db) => db.getMeta('device_id')).data;
  return (
    <Page narrow title="My account">
      <Panel title="Account">
        <View style={{ gap: space.lg }}>
          <Details items={[['Name', user.name], ['Email address', user.email], ['Role', label(user.role)]]} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <Button kind="secondary" icon={KeyRound} label="Change password" disabled={!online} onPress={() => setChanging(true)} />
            <Button kind="secondary" icon={LogOut} label="Sign out" onPress={leave} />
          </View>
          {online ? null : <Text variant="small" tone="muted">Changing the password needs a connection.</Text>}
        </View>
      </Panel>
      <Panel title="This device">
        <Details items={[['Type', DEVICE_NAME], ['Server', serverUrl.replace(/^https?:\/\//, '').replace(/\/api\/v1$/, '')], ['Device ID', device ?? '']]} />
      </Panel>
      {changing ? <PasswordForm onClose={() => setChanging(false)} /> : null}
    </Page>
  );
}

function PasswordForm({ onClose }: { onClose: () => void }) {
  const { api } = useServices();
  const { toast } = useFeedback();
  const form = useForm({ current_password: '', password: '', again: '' }, (v) => ({
    current_password: v.current_password ? undefined : 'Enter your current password.',
    password: passwordProblem(v.password),
    again: v.again === v.password ? undefined : 'The two passwords differ.',
  }));
  const submit = async () => {
    if (await form.submit(async (v) => { await api.changePassword({ current_password: v.current_password, password: v.password }); toast('success', 'Password changed', 'Other devices were signed out.'); })) onClose();
  };
  return (
    <FormDialog title="Change password" width={440} dirty={form.dirty} busy={form.busy} error={form.errors.form} onClose={onClose} onSave={submit}>
      <TextField autoFocus label="Current password" required password value={form.values.current_password} onChange={(v) => form.set('current_password', v)} error={form.errors.current_password} autoComplete="current-password" />
      <TextField label="New password" required password value={form.values.password} onChange={(v) => form.set('password', v)} error={form.errors.password} hint="At least 10 characters, with letters and numbers." autoComplete="new-password" />
      <TextField label="New password again" required password value={form.values.again} onChange={(v) => form.set('again', v)} error={form.errors.again} autoComplete="new-password" />
    </FormDialog>
  );
}
