import { Gauge, ShieldAlert } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { formatDateTime, formatNumber } from '@/core/format';
import { label } from '@/core/options';
import type { RiskFactor, RiskPrediction } from '@/core/types';
import { RISK_TONE, RiskBadge, TONES } from '@/ui/Badge';
import { EmptyState } from '@/ui/Page';
import { Text } from '@/ui/Text';
import { color, radius } from '@/ui/theme';

export const RISK_DISCLAIMER = 'This helps decide what to check first. It is not a food safety certification and does not replace an inspection.';

/** What was decided, why, from which data, and by which version. */
export function RiskCard({ risk }: { risk: RiskPrediction | undefined }) {
  if (!risk) return <EmptyState icon={Gauge} title="Not assessed yet" message="The server assesses a batch after it synchronizes." />;
  const factors = JSON.parse(risk.factors) as RiskFactor[];
  const tone = TONES[RISK_TONE[risk.risk_level]];
  const rules = risk.engine === 'rule_based';
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <RiskBadge level={risk.risk_level} />
        <Text variant="small" tone="muted" style={{ flex: 1 }}>{rules ? `${formatNumber(risk.score, 0)} of 100 points` : risk.probability === null ? '' : `${formatNumber(risk.probability * 100, 0)}% of the model agrees`}</Text>
      </View>
      <View style={styles.track} accessible accessibilityLabel={`Risk ${formatNumber(risk.score, 0)} of 100`}><View style={{ width: `${Math.min(100, Math.max(2, risk.score))}%`, height: '100%', borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: tone.mark }} /></View>
      <View>
        {factors.length === 0 ? <Text variant="small" tone="muted">{rules ? 'No finding raised the risk.' : 'No single record explains this estimate.'}</Text> : null}
        {factors.map((factor, index) => (
          <View key={factor.key} style={[styles.factor, index > 0 && { borderTopWidth: 1, borderTopColor: color.line }]}>
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="label">{factor.label}</Text>
              <Text variant="small" tone="muted">{factor.detail}</Text>
            </View>
            {factor.points === undefined ? null : <Text variant="smallStrong" tone={factor.points ? 'text' : 'muted'}>{factor.points ? `+${factor.points}` : '0'}</Text>}
          </View>
        ))}
      </View>
      <Text variant="small" tone="muted">{label(risk.engine)} assessment, version {risk.model_version}, {formatDateTime(risk.predicted_at)}. Temperature records cover {formatNumber(risk.data_completeness * 100, 0)}% of the time since catch.{rules ? '' : ' The percentage shows how much of the model agrees. It is not the chance that the fish is spoiled.'}</Text>
      <View style={styles.note}><ShieldAlert size={16} color={color.muted} style={{ marginTop: 1 }} /><Text variant="small" tone="muted" style={{ flex: 1 }}>{RISK_DISCLAIMER}</Text></View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: 4, backgroundColor: '#E3EAF0', overflow: 'hidden' },
  factor: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 9 },
  note: { flexDirection: 'row', gap: 8, padding: 10, borderRadius: radius.md, backgroundColor: color.sunken },
});
