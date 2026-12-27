import { Redirect, useRouter } from 'expo-router';
import { View } from 'react-native';
import { AuthFrame } from '@/features/auth/AuthFrame';
import { useSignIn } from '@/features/auth/useSignIn';
import { passwordProblem } from '@/features/auth/password';
import { useServices } from '@/state/app';
import { useForm, useRemote } from '@/state/hooks';
import { Button } from '@/ui/Button';
import { FormError, TextField } from '@/ui/Field';
import { ErrorState, Skeleton } from '@/ui/Page';

/** Only for a new installation. The server closes this for good once an account exists. */
export default function Setup() {
  const { createFirstAccount } = useSignIn();
  const { api } = useServices();
  const router = useRouter();
  const status = useRemote(() => api.status());
  const form = useForm({ name: '', email: '', password: '', repeat: '' }, (v) => ({
    name: v.name.trim() ? undefined : 'Enter your name.',
    email: /^\S+@\S+\.\S+$/.test(v.email.trim()) ? undefined : 'Enter an email address.',
    password: passwordProblem(v.password),
    repeat: v.repeat === v.password ? undefined : 'The passwords are different.',
  }));
  if (status.data && !status.data.setup_required) return <Redirect href="/login" />;
  return (
    <AuthFrame title="Create the Administrator" intro="This account manages the system and can add up to two more people.">
      {status.error ? <ErrorState message={status.error} offline={status.offline} onRetry={status.reload} /> : !status.data ? <Skeleton rows={3} /> : (
        <>
          <FormError message={form.errors.form} />
          <View style={{ gap: 16 }}>
            <TextField label="Full name" required value={form.values.name} onChange={(v) => form.set('name', v)} error={form.errors.name} autoCapitalize="words" autoComplete="name" />
            <TextField label="Email address" required value={form.values.email} onChange={(v) => form.set('email', v)} error={form.errors.email} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
            <TextField label="Password" required password value={form.values.password} onChange={(v) => form.set('password', v)} error={form.errors.password} hint="At least 10 characters, with letters and numbers." autoComplete="new-password" />
            <TextField label="Repeat password" required password value={form.values.repeat} onChange={(v) => form.set('repeat', v)} error={form.errors.repeat} autoComplete="new-password" />
          </View>
          <Button label="Create account" busy={form.busy} onPress={() => form.submit(({ name, email, password }) => createFirstAccount({ name: name.trim(), email: email.trim(), password }))} />
        </>
      )}
      <Button kind="ghost" label="Back to sign in" onPress={() => router.replace('/login')} />
    </AuthFrame>
  );
}
