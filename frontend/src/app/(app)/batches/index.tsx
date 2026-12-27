import { useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { formatDateTime, formatKg } from '@/core/format';
import { OPTIONS } from '@/core/options';
import { can } from '@/core/permissions';
import { type BatchRow, listBatches } from '@/features/batches/queries';
import { useSpecies } from '@/features/options';
import { CardRow, Cell, When } from '@/features/records/Bits';
import { ListPage } from '@/features/records/ListPage';
import { useUser } from '@/state/app';
import { useQuery } from '@/state/hooks';
import { RiskBadge, StatusBadge, SyncBadge } from '@/ui/Badge';
import { Button } from '@/ui/Button';

const RISK = [{ value: 'high', label: 'High risk' }, { value: 'moderate', label: 'Moderate risk' }, { value: 'low', label: 'Low risk' }, { value: 'none', label: 'Not assessed' }];

export default function Batches() {
  const router = useRouter();
  const { role } = useUser();
  const query = useQuery(listBatches);
  const species = useSpecies();
  const add = can(role, 'batches.write') ? <Button icon={Plus} label="Register batch" onPress={() => router.push('/batches/new')} /> : undefined;
  return (
    <ListPage<BatchRow>
      name="batches"
      title="Catch batches"
      subtitle="Every registered catch and where it stands."
      actions={add}
      query={query}
      searchHint="Search code, species or operator"
      searchText={(b) => [b.batch_code, b.species, b.species_common, b.operator, b.vessel, b.remarks]}
      filters={[
        { key: 'status', label: 'Stage', options: OPTIONS.batchStatuses, test: (b, v) => b.status === v },
        { key: 'species', label: 'Species', options: species, test: (b, v) => b.species_uuid === v },
        { key: 'risk', label: 'Risk', options: RISK, test: (b, v) => (b.risk_level ?? 'none') === v },
      ]}
      columns={[
        { key: 'code', title: 'Batch', flex: 1.5, code: true, sort: (b) => b.batch_code, cell: (b) => <Cell code main={b.batch_code} extra={<SyncBadge status={b.sync_status} />} /> },
        { key: 'species', title: 'Species', flex: 1.2, sort: (b) => b.species, cell: (b) => <Cell main={b.species ?? 'Unknown'} sub={b.species_common === b.species ? null : b.species_common} /> },
        { key: 'operator', title: 'Operator', flex: 1.5, sort: (b) => b.operator, cell: (b) => <Cell main={b.operator ?? 'Unknown'} sub={b.vessel} /> },
        { key: 'caught', title: 'Caught', flex: 1.4, sort: (b) => b.caught_at, cell: (b) => <When at={b.caught_at} /> },
        { key: 'quantity', title: 'Weight', align: 'right', sort: (b) => b.quantity_kg, cell: (b) => formatKg(b.quantity_kg) },
        { key: 'status', title: 'Stage', flex: 1.2, sort: (b) => b.status, cell: (b) => <StatusBadge status={b.status} /> },
        { key: 'risk', title: 'Risk', flex: 1.2, sort: (b) => ['low', 'moderate', 'high'].indexOf(b.risk_level ?? ''), cell: (b) => <RiskBadge level={b.risk_level} /> },
      ]}
      initialSort={{ key: 'caught', descending: true }}
      card={(b) => <CardRow code title={b.batch_code} badge={<StatusBadge status={b.status} />} lines={[`${b.species ?? 'Unknown species'}, ${formatKg(b.quantity_kg)}`, `${b.operator ?? 'Unknown operator'} · ${formatDateTime(b.caught_at)}`]} foot={<><RiskBadge level={b.risk_level} /><SyncBadge status={b.sync_status} /></>} />}
      rowKey={(b) => b.uuid}
      rowLabel={(b) => `Batch ${b.batch_code}, ${b.species}`}
      onPress={(b) => router.push({ pathname: '/batches/[uuid]', params: { uuid: b.uuid } })}
      empty={{ title: 'No catch batches yet', message: 'Register the first catch to give it a code and start its journey.', action: add }}
    />
  );
}
