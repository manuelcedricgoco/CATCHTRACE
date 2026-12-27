import { formatNumber } from '@/core/format';
import { OtherServerError, useApp } from '@/state/app';
import { useFeedback } from '@/ui/Feedback';

/** Signing in, with the one question it can raise: what to do with entries that belong to another server. */
export function useSignIn() {
  const app = useApp();
  const { confirm } = useFeedback();
  const ask = async (run: (discardUnsent: boolean) => Promise<void>) => {
    try {
      await run(false);
    } catch (error) {
      if (!(error instanceof OtherServerError)) throw error;
      const answer = await confirm({
        title: 'Discard unsent entries?',
        subject: `${formatNumber(error.unsent)} unsent ${error.unsent === 1 ? 'entry' : 'entries'} on this device`,
        message: 'They belong to another CATCHTRACE server, or this server was reset, so they cannot be sent here. To keep them, cancel and connect to the previous server first.',
        confirmLabel: 'Discard and sign in',
        danger: true,
      });
      if (answer === null) throw error;
      await run(true);
    }
  };
  return {
    signIn: (email: string, password: string) => ask((discard) => app.signIn(email, password, discard)),
    createFirstAccount: (input: { name: string; email: string; password: string }) => ask((discard) => app.createFirstAccount(input, discard)),
  };
}
