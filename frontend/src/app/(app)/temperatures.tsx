import { useRouter } from 'expo-router';
import { Info, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { formatCelsius, formatDateTime } from '@/core/format';
import { label } from '@/core/options';
import { can } from '@/core/permissions';
import { listTemperatures, type TemperatureRow } from '@/features/batches/queries';
import { TemperatureForm } from '@/features/monitoring/forms';
import { useFacilities } from '@/features/options';
import { CardRow, Cell, When } from '@/features/records/Bits';
import { ListPage } from '@/features/records/ListPage';
import { useUser } from '@/state/app';
import { useQuery } from '@/state/hooks';
import { EvaluationBadge, SyncBadge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Notice } from '@/ui/Page';
import { Text } from '@/ui/Text';

const RESULTS = ['within', 'warning', 'critical', 'no_reference'].map((value) => ({ value, label: label(value) }));

export default function Temperatures() {
  const router = useRouter();
  const { role } = useUser();
  const [adding, setAdding] = useState(false);
  const query = useQuery(listTemperatures);
  const facilities = useFacilities();
  return (
    <>
      <ListPage<TemperatureRow>
        name="temperatures"
        title="Temperatures"
        subtitle="Cold-chain readings of batches and storage."
        actions={<Button icon={Plus} label="Record temperature" onPress={() => setAdding(true)} />}
        above={<Notice icon={Info} action={<Button small kind="ghost" label={can(role, 'species.write') ? 'Manage references' : 'See references'} onPress={() => router.push('/species')} />}>Recorded is what an instrument showed. Reference is a limit set by your Administrator. The result compares the two and is not a laboratory finding.</Notice>}
        query={query}
        searchHint="Search batch or facility"
        searchText={(t) => [t.batch_code, t.facility, t.instrument, t.recorded_by, t.remarks]}
        filters={[
          { key: 'result', label: 'Result', options: RESULTS, test: (t, v) => t.evaluation === v },
          { key: 'facility', label: 'Facility', options: facilities, test: (t, v) => t.facility_uuid === v },
        ]}
        columns={[
          { key: 'at', title: 'Measured on', flex: 1.4, sort: (t) => t.measured_at, cell: (t) => <When at={t.measured_at} by={t.recorded_by} extra={<SyncBadge status={t.sync_status} />} /> },
          { key: 'subject', title: 'Batch or facility', flex: 1.6, code: true, sort: (t) => t.batch_code ?? t.facility, cell: (t) => <Cell code={Boolean(t.batch_code)} main={t.batch_code ?? t.facility ?? 'Unknown'} sub={t.batch_code ? t.facility : null} /> },
          { key: 'c', title: 'Recorded', align: 'right', sort: (t) => t.celsius, cell: (t) => <Text variant="strong">{formatCelsius(t.celsius)}</Text> },
          { key: 'ref', title: 'Reference max', align: 'right', sort: (t) => t.threshold_max, cell: (t) => <Text variant="label" tone="muted">{formatCelsius(t.threshold_max)}</Text> },
          { key: 'where', title: 'Measured', flex: 1.2, cell: (t) => <Cell main={label(t.measurement_point)} sub={[label(t.method), t.instrument].filter(Boolean).join(', ')} /> },
          { key: 'result', title: 'System result', flex: 1.4, sort: (t) => ['no_reference', 'within', 'warning', 'critical'].indexOf(t.evaluation), cell: (t) => <EvaluationBadge evaluation={t.evaluation} /> },
        ]}
        initialSort={{ key: 'at', descending: true }}
        card={(t) => <CardRow title={formatCelsius(t.celsius)} badge={<EvaluationBadge evaluation={t.evaluation} />} lines={[t.batch_code ?? t.facility, `${label(t.measurement_point)}${t.threshold_max === null ? '' : `, reference maximum ${formatCelsius(t.threshold_max)}`}`, formatDateTime(t.measured_at)]} foot={<SyncBadge status={t.sync_status} />} />}
        rowKey={(t) => t.uuid}
        rowLabel={(t) => `${formatCelsius(t.celsius)}, ${t.batch_code ?? t.facility}`}
        onPress={(t) => (t.batch_uuid ? router.push({ pathname: '/batches/[uuid]', params: { uuid: t.batch_uuid } }) : router.push('/facilities'))}
        empty={{ title: 'No temperatures yet', message: 'Record the first reading of a batch or a storage facility.' }}
      />
      {adding ? <TemperatureForm onClose={() => setAdding(false)} /> : null}
    </>
  );
}
