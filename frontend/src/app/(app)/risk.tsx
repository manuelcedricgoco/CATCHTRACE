import { useRouter } from 'expo-router';
import { CircleHelp, ShieldAlert } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { formatDateTime, formatKg, formatNumber, timeAgo } from '@/core/format';
import type { RiskFactor, RiskPrediction } from '@/core/types';
import { LATEST_RISK } from '@/features/batches/queries';
import { useSpecies } from '@/features/options';
import { CardRow, Cell } from '@/features/records/Bits';
import { ListPage } from '@/features/records/ListPage';
import { RISK_DISCLAIMER, RiskCard } from '@/features/risk/RiskCard';
import { useServices } from '@/state/app';
import { useQuery, useRemote } from '@/state/hooks';
import { RISK_TONE, RiskBadge, StatusBadge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Meter } from '@/ui/Meter';
import { Dialog } from '@/ui/Overlay';
import { Notice } from '@/ui/Page';
import { Text } from '@/ui/Text';

type Row = RiskPrediction & { batch_code: string; species: string | null; species_uuid: string; status: string; left_kg: number };

const reasons = (r: Row) => (JSON.parse(r.factors) as RiskFactor[]).filter((f) => f.points === undefined || f.points > 0);

export default function Risk() {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const species = useSpecies();
  const query = useQuery((db) => db.all<Row>(`SELECT k.*, b.batch_code, b.species_uuid, b.status, COALESCE(s.local_name, s.common_name) AS species, COALESCE((SELECT SUM(p.quantity_kg) FROM batch_positions p WHERE p.batch_uuid = b.uuid AND p.state <> 'delivered'), 0) AS left_kg
    FROM catch_batches b JOIN risk_predictions k ON k.uuid = ${LATEST_RISK} LEFT JOIN fish_species s ON s.uuid = b.species_uuid WHERE b.deleted_at IS NULL ORDER BY k.score DESC`));
  const shown = query.data?.find((r) => r.uuid === open);
  return (
    <>
      <ListPage<Row>
        name="risk"
        title="Risk"
        subtitle="Batches ordered by how much attention they need."
        actions={<Button kind="secondary" icon={CircleHelp} label="How this works" onPress={() => setHelp(true)} />}
        above={<Notice icon={ShieldAlert} tone="neutral">{RISK_DISCLAIMER}</Notice>}
        query={query}
        searchHint="Search batch or species"
        searchText={(r) => [r.batch_code, r.species]}
        filters={[
          { key: 'level', label: 'Level', options: [{ value: 'high', label: 'High risk' }, { value: 'moderate', label: 'Moderate risk' }, { value: 'low', label: 'Low risk' }], test: (r, v) => r.risk_level === v },
          { key: 'open', label: 'Batches', options: [{ value: 'yes', label: 'Not yet delivered' }, { value: 'no', label: 'Delivered' }], test: (r, v) => (r.status !== 'delivered') === (v === 'yes') },
          { key: 'species', label: 'Species', options: species, test: (r, v) => r.species_uuid === v },
        ]}
        columns={[
          { key: 'batch', title: 'Batch', flex: 1.3, code: true, sort: (r) => r.batch_code, cell: (r) => <Cell code main={r.batch_code} sub={r.species} /> },
          { key: 'level', title: 'Risk', flex: 1.1, sort: (r) => ['low', 'moderate', 'high'].indexOf(r.risk_level), cell: (r) => <RiskBadge level={r.risk_level} /> },
          { key: 'score', title: 'Points', flex: 1, sort: (r) => r.score, cell: (r) => <View style={{ gap: 5 }}><Text variant="label">{formatNumber(r.score, 0)} of 100</Text><Meter share={r.score / 100} tone={RISK_TONE[r.risk_level]} /></View> },
          { key: 'why', title: 'Main reason', flex: 2.4, cell: (r) => { const why = reasons(r)[0]; return why ? <View style={{ gap: 1 }}><Text variant="label">{why.label}</Text><Text variant="small" tone="muted" numberOfLines={2}>{why.detail}</Text></View> : <Text variant="small" tone="muted">Nothing found</Text>; } },
          { key: 'stage', title: 'Stage', flex: 1.2, sort: (r) => r.status, cell: (r) => <View style={{ gap: 3 }}><StatusBadge status={r.status} />{r.left_kg ? <Text variant="small" tone="muted">{formatKg(r.left_kg)} left</Text> : null}</View> },
          { key: 'at', title: 'Assessed', sort: (r) => r.predicted_at, cell: (r) => <Text variant="small" tone="muted">{timeAgo(r.predicted_at)}</Text> },
        ]}
        initialSort={{ key: 'score', descending: true }}
        card={(r) => <CardRow code title={r.batch_code} badge={<RiskBadge level={r.risk_level} />} lines={[`${r.species ?? ''}, ${formatNumber(r.score, 0)} of 100 points`, reasons(r)[0]?.detail]} foot={<StatusBadge status={r.status} />} />}
        rowKey={(r) => r.uuid}
        rowLabel={(r) => `Batch ${r.batch_code}, ${r.risk_level} risk`}
        onPress={(r) => setOpen(r.uuid)}
        empty={{ title: 'No assessments yet', message: 'The server assesses each batch after it synchronizes.' }}
      />
      {shown ? (
        <Dialog open onClose={() => setOpen(null)} title={`Risk of ${shown.batch_code}`} description={shown.species ?? undefined} footer={<Button label="Open batch" onPress={() => { setOpen(null); router.push({ pathname: '/batches/[uuid]', params: { uuid: shown.batch_uuid } }); }} />}>
          <RiskCard risk={shown} />
        </Dialog>
      ) : null}
      {help ? <Help onClose={() => setHelp(false)} /> : null}
    </>
  );
}

const RULES: [string, string][] = [
  ['Time and temperature since catch', 'Recorded temperatures are converted to days on ice, using the spoilage rate for tropical fish in FAO Technical Paper 348. 25 points from half of the reference shelf life, 45 from three quarters, 70 when it is used up.'],
  ['Histamine exposure', 'For species that can form histamine. Hours recorded above 4.4 °C count against 8 hours, or 4 hours if any reading was above 21.1 °C (US FDA hazards guide, chapter 7). 30 points from half of the limit, 70 above it.'],
  ['Latest inspection', 'Acceptable 10, poor 45, rejected 80 points.'],
  ['Latest temperature reading', 'Outside the reference range 15, above the critical reference 30 points.'],
  ['Handling', '10 points for each record that needs attention, at most 20.'],
  ['Missing temperature data', '15 points when readings cover less than half of the time since catch, 30 when there are none after 6 hours.'],
];

const percent = (value: number) => `${formatNumber(value * 100, 0)}%`;

function Help({ onClose }: { onClose: () => void }) {
  const { api } = useServices();
  const status = useRemote(() => api.riskStatus());
  const s = status.data;
  const modelInUse = s?.active_engine === 'machine_learning' && s.model.ready;
  return (
    <Dialog open onClose={onClose} title="How risk is worked out" width={640}>
      <Text>{modelInUse ? 'A trained model estimates the risk from the recorded history of the batch. When it cannot be reached, the rules below are used, and the assessment says so.' : 'Fixed rules add points for each finding. The sum decides the level. No machine learning is used at the moment.'}</Text>
      <View style={{ gap: 12 }}>{RULES.map(([name, text]) => <View key={name} style={{ gap: 1 }}><Text variant="label">{name}</Text><Text variant="small" tone="muted">{text}</Text></View>)}</View>
      <Text variant="small">The limits are published figures. The point values are working values chosen for this system, and a fisheries expert should review them before anyone relies on them.</Text>
      <View style={{ gap: 2 }}>
        <Text variant="label">Trained model</Text>
        <Text variant="small" tone="muted">{!s ? (status.loading ? 'Checking' : 'Its state is shown when you are online.') : s.model.ready ? `Version ${s.model.model_version}${s.model.trained_at ? `, trained ${formatDateTime(s.model.trained_at)}` : ''}.${s.model.test_accuracy === undefined ? '' : ` It gave the same level as the inspector for ${percent(s.model.test_accuracy)} of the inspections kept aside for testing, from ${s.model.test_batches} batches.`}` : `Not available. ${s.model.reason ?? ''} Training needs enough batches with verified inspections.`}</Text>
      </View>
      <Text variant="small" tone="muted">{RISK_DISCLAIMER}</Text>
    </Dialog>
  );
}
