import { AlertTriangle, CheckCircle2, Info, type LucideIcon, OctagonAlert, X } from 'lucide-react-native';
import { createContext, type ReactNode, use, useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp, FadeOut, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, IconButton } from './Button';
import { TextField } from './Field';
import { Dialog } from './Overlay';
import { Text } from './Text';
import { color, floating, radius, space, useLayout } from './theme';

type ToastTone = 'success' | 'warning' | 'error' | 'info';
interface Toast { id: number; tone: ToastTone; message: string; detail?: string }

const LOOK: Record<ToastTone, { icon: LucideIcon; tint: string }> = {
  success: { icon: CheckCircle2, tint: color.greenMark },
  warning: { icon: AlertTriangle, tint: color.amberMark },
  error: { icon: OctagonAlert, tint: color.redMark },
  info: { icon: Info, tint: color.ocean },
};

export interface ConfirmOptions {
  title: string;
  /** What will happen, in one or two sentences. */
  message: string;
  /** The record this is about, shown on its own line. */
  subject?: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  /** Asks for a written reason, which is then returned. */
  reason?: { label: string; placeholder?: string };
}

interface Feedback {
  toast(tone: ToastTone, message: string, detail?: string): void;
  /** Resolves to null when cancelled, otherwise to the reason or an empty string. */
  confirm(options: ConfirmOptions): Promise<string | null>;
}

const FeedbackContext = createContext<Feedback | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [question, setQuestion] = useState<ConfirmOptions | null>(null);
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const answer = useRef<((value: string | null) => void) | null>(null);
  const next = useRef(1);
  const { wide } = useLayout();
  const insets = useSafeAreaInsets();

  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const value = useMemo<Feedback>(() => ({
    toast(tone, message, detail) {
      const id = next.current++;
      setToasts((all) => [...all.slice(-2), { id, tone, message, detail }]);
      setTimeout(() => dismiss(id), tone === 'error' || tone === 'warning' ? 8000 : 4500);
    },
    confirm: (options) =>
      new Promise((resolve) => {
        answer.current = resolve;
        setReason('');
        setMissing(false);
        setQuestion(options);
      }),
  }), [dismiss]);

  const close = (result: string | null) => {
    setQuestion(null);
    answer.current?.(result);
    answer.current = null;
  };
  const accept = () => {
    if (question?.reason && !reason.trim()) return setMissing(true);
    close(reason.trim());
  };

  return (
    <FeedbackContext value={value}>
      {children}
      <Dialog
        open={question !== null}
        onClose={() => close(null)}
        role="alertdialog"
        title={question?.title ?? ''}
        width={460}
        footer={
          <>
            <Button kind="secondary" label={question?.cancelLabel ?? 'Cancel'} onPress={() => close(null)} />
            <Button kind={question?.danger ? 'danger' : 'primary'} label={question?.confirmLabel ?? ''} onPress={accept} />
          </>
        }
      >
        {question?.subject ? <View style={styles.subject}><Text variant="strong">{question.subject}</Text></View> : null}
        <Text>{question?.message}</Text>
        {question?.reason ? <TextField autoFocus label={question.reason.label} required multiline value={reason} onChange={(text) => { setReason(text); setMissing(false); }} placeholder={question.reason.placeholder} error={missing ? 'Enter a reason.' : undefined} /> : null}
      </Dialog>
      <View pointerEvents="box-none" style={[styles.toasts, wide ? { bottom: 24, right: 24, width: 380 } : { top: insets.top + 8, left: 12, right: 12 }]}>
        {toasts.map(({ id, tone, message, detail }) => {
          const { icon: Icon, tint } = LOOK[tone];
          return (
            <Animated.View key={id} entering={(wide ? FadeInDown : FadeInUp).duration(180).reduceMotion(ReduceMotion.System)} exiting={FadeOut.duration(120)} role="alert" accessibilityLiveRegion="polite" style={[styles.toast, floating]}>
              <Icon size={20} color={tint} strokeWidth={2.2} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="label">{message}</Text>
                {detail ? <Text variant="small" tone="muted">{detail}</Text> : null}
              </View>
              <IconButton icon={X} label="Dismiss" size={16} onPress={() => dismiss(id)} style={{ width: 28, height: 28 }} />
            </Animated.View>
          );
        })}
      </View>
    </FeedbackContext>
  );
}

export function useFeedback(): Feedback {
  const value = use(FeedbackContext);
  if (!value) throw new Error('useFeedback needs FeedbackProvider.');
  return value;
}

const styles = StyleSheet.create({
  toasts: { position: 'absolute', gap: space.sm, zIndex: 50 },
  toast: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 12, paddingLeft: 14, paddingRight: 8, backgroundColor: color.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line },
  subject: { padding: space.md, borderRadius: radius.md, backgroundColor: color.sunken, borderWidth: 1, borderColor: color.line },
});
