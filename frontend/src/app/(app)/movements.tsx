import { useRouter } from 'expo-router';
import { ArrowRight, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { formatDateTime, formatKg } from '@/core/format';
import { label } from '@/core/options';
import { can } from '@/core/permissions';
import { describeMovement } from '@/features/batches/Journey';
import { MovementForm } from '@/features/batches/MovementForm';
import { listMovements, type MovementRow } from '@/features/batches/queries';
import { useLocations } from '@/features/options';
import { CardRow, Cell, When } from '@/features/records/Bits';
import { ListPage } from '@/features/records/ListPage';
import { useUser } from '@/state/app';
import { useQuery } from '@/state/hooks';
import { Badge, SyncBadge, type Tone } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { color } from '@/ui/theme';

const TYPES = ['registration', 'landing', 'storage', 'transfer', 'dispatch', 'delivery', 'return'];
const TONE: Record<string, Tone> = { registration: 'neutral', landing: 'info', storage: 'teal', transfer: 'teal', dispatch: 'warning', delivery: 'success', return: 'danger' };

export default function Movements() {
  const { role } = useUser();
  const router = useRouter();
  const query = useQuery(listMovements);
  const places = useLocations(['catch_area', 'landing_site', 'storage', 'delivery_destination']);
  const [adding, setAdding] = useState(false);
  const add = can(role, 'movements.create') ? <Button icon={Plus} label="Record movement" onPress={() => setAdding(true)} /> : undefined;
  return (
    <>
      <ListPage<MovementRow>
        name="movements"
        title="Movements"
        subtitle="How catch moves from the sea to the buyer."
        actions={add}
        query={query}
        searchHint="Search batch, species or place"
        searchText={(m) => [m.batch_code, m.species, m.source, m.destination, m.recorded_by, m.remarks]}
        filters={[
          { key: 'type', label: 'Type', options: TYPES.map((t) => ({ value: t, label: label(t) })), test: (m, v) => m.type === v },
          { key: 'place', label: 'Place', options: places, test: (m, v) => m.source_location_uuid === v || m.destination_location_uuid === v },
        ]}
        columns={[
          { key: 'at', title: 'Date and time', flex: 1.3, sort: (m) => m.moved_at, cell: (m) => <When at={m.moved_at} by={m.recorded_by} /> },
          { key: 'batch', title: 'Batch', flex: 1.4, code: true, sort: (m) => m.batch_code, cell: (m) => <Cell code main={m.batch_code ?? 'Unknown'} sub={m.species} extra={<SyncBadge status={m.sync_status} />} /> },
          { key: 'type', title: 'Type', sort: (m) => m.type, cell: (m) => <Badge text={label(m.type)} tone={TONE[m.type]} /> },
          { key: 'route', title: 'From and to', flex: 2.4, cell: (m) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>{m.source ? <><Text variant="label">{m.source}</Text><ArrowRight size={14} color={color.muted} /></> : null}<Text variant="label">{m.destination}</Text></View> },
          { key: 'kg', title: 'Weight', align: 'right', sort: (m) => m.quantity_kg, cell: (m) => formatKg(m.quantity_kg) },
        ]}
        initialSort={{ key: 'at', descending: true }}
        card={(m) => <CardRow title={describeMovement(m)} badge={<Badge text={label(m.type)} tone={TONE[m.type]} />} lines={[`${m.batch_code ?? 'Unknown batch'}, ${m.species ?? ''}`, formatDateTime(m.moved_at)]} foot={<SyncBadge status={m.sync_status} />} />}
        rowKey={(m) => m.uuid}
        rowLabel={(m) => `${m.batch_code}, ${describeMovement(m)}`}
        onPress={(m) => router.push({ pathname: '/batches/[uuid]', params: { uuid: m.batch_uuid } })}
        empty={{ title: 'No movements yet', message: 'Movements appear when a batch is registered, landed, stored or sent.' }}
      />
      {adding ? <MovementForm onClose={() => setAdding(false)} /> : null}
    </>
  );
}
