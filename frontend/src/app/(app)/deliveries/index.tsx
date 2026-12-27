import { useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { formatDateTime, formatKg } from '@/core/format';
import { OPTIONS } from '@/core/options';
import { can } from '@/core/permissions';
import type { Delivery } from '@/core/types';
import { CardRow, Cell, When } from '@/features/records/Bits';
import { ListPage } from '@/features/records/ListPage';
import { useUser } from '@/state/app';
import { useQuery } from '@/state/hooks';
import { StatusBadge, SyncBadge } from '@/ui/Badge';
import { Button } from '@/ui/Button';

type Row = Delivery & { destination: string | null; sent: number; accepted: number | null; batches: number; codes: string };

export default function Deliveries() {
  const router = useRouter();
  const { role } = useUser();
  const query = useQuery((db) => db.all<Row>(`SELECT d.*, l.name AS destination, COALESCE(SUM(i.quantity_kg), 0) AS sent, SUM(i.delivered_quantity_kg) AS accepted, COUNT(i.uuid) AS batches, COALESCE(GROUP_CONCAT(b.batch_code, ' '), '') AS codes
    FROM deliveries d LEFT JOIN locations l ON l.uuid = d.destination_location_uuid LEFT JOIN delivery_items i ON i.delivery_uuid = d.uuid AND i.deleted_at IS NULL LEFT JOIN catch_batches b ON b.uuid = i.batch_uuid
    WHERE d.deleted_at IS NULL GROUP BY d.uuid ORDER BY d.scheduled_at DESC`));
  const add = can(role, 'deliveries.write') ? <Button icon={Plus} label="New delivery" onPress={() => router.push('/deliveries/new')} /> : undefined;
  return (
    <ListPage<Row>
      name="deliveries"
      title="Deliveries"
      subtitle="Fish on its way to buyers, and what they accepted."
      actions={add}
      query={query}
      searchHint="Search code, recipient or batch"
      searchText={(d) => [d.delivery_code, d.recipient_name, d.destination, d.vehicle, d.codes]}
      filters={[{ key: 'status', label: 'Status', options: OPTIONS.deliveryStatuses, test: (d, v) => d.status === v }]}
      columns={[
        { key: 'code', title: 'Delivery', flex: 1.4, code: true, sort: (d) => d.delivery_code, cell: (d) => <Cell code main={d.delivery_code} extra={<SyncBadge status={d.sync_status} />} /> },
        { key: 'recipient', title: 'Recipient', flex: 1.7, sort: (d) => d.recipient_name, cell: (d) => <Cell main={d.recipient_name} sub={d.destination} /> },
        { key: 'when', title: 'Scheduled', flex: 1.4, sort: (d) => d.scheduled_at, cell: (d) => <When at={d.scheduled_at} /> },
        { key: 'sent', title: 'Sent', align: 'right', sort: (d) => d.sent, cell: (d) => <Cell main={formatKg(d.sent)} sub={`${d.batches} ${d.batches === 1 ? 'batch' : 'batches'}`} /> },
        { key: 'accepted', title: 'Accepted', align: 'right', sort: (d) => d.accepted, cell: (d) => (d.accepted === null ? '' : formatKg(d.accepted)) },
        { key: 'status', title: 'Status', sort: (d) => d.status, cell: (d) => <StatusBadge status={d.status} /> },
      ]}
      initialSort={{ key: 'when', descending: true }}
      card={(d) => <CardRow code title={d.delivery_code} badge={<StatusBadge status={d.status} />} lines={[`${d.recipient_name}, ${d.destination ?? ''}`, `${formatKg(d.sent)} sent${d.accepted === null ? '' : `, ${formatKg(d.accepted)} accepted`}`, formatDateTime(d.scheduled_at)]} foot={<SyncBadge status={d.sync_status} />} />}
      rowKey={(d) => d.uuid}
      rowLabel={(d) => `Delivery ${d.delivery_code} to ${d.recipient_name}`}
      onPress={(d) => router.push({ pathname: '/deliveries/[uuid]', params: { uuid: d.uuid } })}
      empty={{ title: 'No deliveries yet', message: 'Schedule a delivery to reserve stock for a buyer.', action: add }}
    />
  );
}
