import { AlertTriangle, CheckCircle2, CircleDashed, CloudUpload, GitCompareArrows, type LucideIcon, OctagonAlert, XCircle } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { label } from '@/core/options';
import type { Evaluation, RiskLevel, SyncStatus } from '@/core/types';
import { Text } from './Text';
import { color, radius } from './theme';

export type Tone = 'neutral' | 'info' | 'teal' | 'success' | 'warning' | 'danger';

export const TONES: Record<Tone, { back: string; text: string; mark: string }> = {
  neutral: { back: '#E9EEF3', text: '#40546A', mark: '#7F91A3' },
  info: { back: color.oceanSoft, text: color.ocean, mark: color.ocean },
  teal: { back: color.tealSoft, text: color.tealDark, mark: color.teal },
  success: { back: color.greenSoft, text: color.green, mark: color.greenMark },
  warning: { back: color.amberSoft, text: color.amber, mark: color.amberMark },
  danger: { back: color.redSoft, text: color.red, mark: color.redMark },
};

export function Badge({ text, tone = 'neutral', icon: Icon }: { text: string; tone?: Tone; icon?: LucideIcon }) {
  return (
    <View style={[styles.badge, { backgroundColor: TONES[tone].back }]}>
      {Icon ? <Icon size={13} color={TONES[tone].text} strokeWidth={2.4} /> : null}
      <Text variant="smallStrong" numberOfLines={1} style={{ color: TONES[tone].text }}>{text}</Text>
    </View>
  );
}

const STATUS: Record<string, Tone> = {
  registered: 'neutral', landed: 'info', in_storage: 'teal', in_transit: 'warning', partially_delivered: 'info', delivered: 'success',
  scheduled: 'neutral', returned: 'warning', cancelled: 'danger',
  good: 'success', acceptable: 'info', poor: 'warning', rejected: 'danger',
  satisfactory: 'success', needs_attention: 'warning',
};

export const StatusBadge = ({ status }: { status: string }) => <Badge text={label(status)} tone={STATUS[status] ?? 'neutral'} />;
export const ActiveBadge = ({ active }: { active: boolean | number }) => <Badge text={active ? 'Active' : 'Inactive'} tone={active ? 'success' : 'neutral'} />;

const EVALUATION: Record<Evaluation, [Tone, LucideIcon]> = { within: ['success', CheckCircle2], warning: ['warning', AlertTriangle], critical: ['danger', OctagonAlert], no_reference: ['neutral', CircleDashed] };
export const EvaluationBadge = ({ evaluation }: { evaluation: Evaluation }) => <Badge text={label(evaluation)} tone={EVALUATION[evaluation][0]} icon={EVALUATION[evaluation][1]} />;

export const RISK_TONE: Record<RiskLevel, Tone> = { low: 'success', moderate: 'warning', high: 'danger' };
export const RISK_ICON: Record<RiskLevel, LucideIcon> = { low: CheckCircle2, moderate: AlertTriangle, high: OctagonAlert };
export const RiskBadge = ({ level }: { level: RiskLevel | null | undefined }) =>
  level ? <Badge text={`${label(level)} risk`} tone={RISK_TONE[level]} icon={RISK_ICON[level]} /> : <Badge text="Not assessed" icon={CircleDashed} />;

const SYNC: Record<Exclude<SyncStatus, 'synced'>, [Tone, LucideIcon]> = { pending: ['neutral', CloudUpload], failed: ['danger', XCircle], conflict: ['warning', GitCompareArrows] };
/** Shown only when a record still needs something. Everything else is already on the server. */
export const SyncBadge = ({ status }: { status: SyncStatus }) => (status === 'synced' ? null : <Badge text={label(status)} tone={SYNC[status][0]} icon={SYNC[status][1]} />);

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, minHeight: 24, paddingHorizontal: 8, borderRadius: radius.sm },
});
