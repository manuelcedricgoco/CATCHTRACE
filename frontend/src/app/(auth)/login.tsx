import { useRouter } from 'expo-router';
import { Server, ShieldCheck } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { AuthFrame } from '@/features/auth/AuthFrame';
import { useSignIn } from '@/features/auth/useSignIn';
import { DEFAULT_API_URL, normalizeServerUrl } from '@/platform/config';
import { useApp, useServices } from '@/state/app';
import { useForm } from '@/state/hooks';
import { Button } from '@/ui/Button';
import { FormError, TextField } from '@/ui/Field';
import { Dialog } from '@/ui/Overlay';
import { Notice } from '@/ui/Page';
import { Text } from '@/ui/Text';
import { type InputRef, isWeb } from '@/ui/theme';

export default function Login() {
  const { serverUrl } = useApp();
  const { signIn } = useSignIn();
  const { api } = useServices();
  const router = useRouter();
  const [firstTime, setFirstTime] = useState(false);
  const [server, setServer] = useState(false);
  const password = useRef<InputRef>(null);
  const form = useForm({ email: '', password: '' }, (v) => ({
    email: /^\S+@\S+\.\S+$/.test(v.email.trim()) ? undefined : 'Enter your email address.',
    password: v.password ? undefined : 'Enter your password.',
  }));

  useEffect(() => {
    let current = true;
    api.status().then((s) => current && setFirstTime(s.setup_required), () => {});
    return () => {
      current = false;
    };
  }, [api, serverUrl]);

  const submit = () => form.submit((v) => signIn(v.email.trim(), v.password));
  return (
    <AuthFrame title="Sign in" intro="Use the account your Administrator gave you.">
      {firstTime ? <Notice icon={ShieldCheck} action={<Button small label="Set up" onPress={() => router.push('/setup')} />}>This server has no accounts yet. Create the first Administrator to begin.</Notice> : null}
      <FormError message={form.errors.form} />
      <View style={{ gap: 16 }}>
        <TextField label="Email address" value={form.values.email} onChange={(v) => form.set('email', v)} error={form.errors.email} keyboardType="email-address" autoCapitalize="none" autoComplete="email" onSubmit={() => password.current?.focus()} />
        <TextField label="Password" password value={form.values.password} onChange={(v) => form.set('password', v)} error={form.errors.password} autoComplete="current-password" inputRef={password} onSubmit={submit} />
      </View>
      <Button label="Sign in" busy={form.busy} onPress={submit} />
      <Text variant="small" tone="muted" center>Signing in needs a connection. After that, you can work offline.</Text>
      {isWeb ? null : <Button kind="ghost" small icon={Server} label="Server address" onPress={() => setServer(true)} />}
      <ServerDialog key={serverUrl} open={server} onClose={() => setServer(false)} />
    </AuthFrame>
  );
}

function ServerDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { serverUrl, setServerUrl } = useApp();
  const form = useForm({ url: serverUrl }, (v) => ({ url: normalizeServerUrl(v.url) ? undefined : 'Enter an address such as 192.168.1.10:8000.' }));
  const save = async () => {
    if (await form.submit((v) => setServerUrl(normalizeServerUrl(v.url)!))) onClose();
  };
  return (
    <Dialog open={open} onClose={onClose} title="Server address" description="Where this device sends its records." width={460} footer={<><Button kind="secondary" label="Use default" onPress={() => form.set('url', DEFAULT_API_URL)} /><Button label="Save" busy={form.busy} onPress={save} /></>}>
      <TextField label="Address" value={form.values.url} onChange={(v) => form.set('url', v)} error={form.errors.url} keyboardType="url" autoCapitalize="none" hint="Ask your Administrator. Use https unless the server is on your own local network." />
    </Dialog>
  );
}
