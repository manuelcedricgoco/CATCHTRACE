import { useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { formatDate, formatKg } from '@/core/format';
import { label, OPTIONS } from '@/core/options';
import { can } from '@/core/permissions';
import type { Operator } from '@/core/types';
import { CardRow, Cell } from '@/features/records/Bits';
import { OperatorForm } from '@/features/records/forms';
import { ListPage } from '@/features/records/ListPage';
import { RecordDialog } from '@/features/records/RecordDialog';
import { useRemoveRecord } from '@/features/records/useSave';
import { useUser } from '@/state/app';
import { useQuery } from '@/state/hooks';
import { ActiveBadge, SyncBadge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';

type Row = Operator & { vessels: number; batches: number; kg: number };

export default function Operators() {
  const { role } = useUser();
  const write = can(role, 'operators.write');
  const removeRecord = useRemoveRecord();
  const [form, setForm] = useState<Operator | 'new' | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const query = useQuery((db) => db.all<Row>(`SELECT o.*, (SELECT COUNT(*) FROM vessels v WHERE v.operator_uuid = o.uuid AND v.deleted_at IS NULL) AS vessels, COUNT(b.uuid) AS batches, COALESCE(SUM(b.quantity_kg), 0) AS kg
    FROM operators o LEFT JOIN catch_batches b ON b.operator_uuid = o.uuid AND b.deleted_at IS NULL WHERE o.deleted_at IS NULL GROUP BY o.uuid ORDER BY o.name`));
  const shown = query.data?.find((o) => o.uuid === open);
  const add = write ? <Button icon={Plus} label="Add operator" onPress={() => setForm('new')} /> : undefined;
  return (
    <>
      <ListPage<Row>
        name="operators"
        title="Operators"
        subtitle="Fishers, cooperatives and companies that land catch."
        actions={add}
        query={query}
        searchHint="Search name or registration"
        searchText={(o) => [o.name, o.registration_number, o.address, o.contact_number]}
        filters={[
          { key: 'type', label: 'Type', options: OPTIONS.operatorTypes, test: (o, v) => o.operator_type === v },
          { key: 'active', label: 'Status', options: [{ value: '1', label: 'Active' }, { value: '0', label: 'Inactive' }], test: (o, v) => String(Number(Boolean(o.is_active))) === v },
        ]}
        columns={[
          { key: 'name', title: 'Name', flex: 2, sort: (o) => o.name, cell: (o) => <Cell main={o.name} sub={o.registration_number} extra={<SyncBadge status={o.sync_status} />} /> },
          { key: 'type', title: 'Type', sort: (o) => o.operator_type, cell: (o) => label(o.operator_type) },
          { key: 'address', title: 'Address', flex: 1.6, sort: (o) => o.address, cell: (o) => o.address ?? '' },
          { key: 'vessels', title: 'Vessels', align: 'right', sort: (o) => o.vessels, cell: (o) => o.vessels },
          { key: 'batches', title: 'Batches', align: 'right', sort: (o) => o.batches, cell: (o) => o.batches },
          { key: 'kg', title: 'Total catch', align: 'right', sort: (o) => o.kg, cell: (o) => formatKg(o.kg) },
          { key: 'active', title: 'Status', sort: (o) => o.is_active, cell: (o) => <ActiveBadge active={o.is_active} /> },
        ]}
        initialSort={{ key: 'name', descending: false }}
        card={(o) => <CardRow title={o.name} badge={<ActiveBadge active={o.is_active} />} lines={[label(o.operator_type), `${o.batches} ${o.batches === 1 ? 'batch' : 'batches'}, ${formatKg(o.kg)}`]} foot={<SyncBadge status={o.sync_status} />} />}
        rowKey={(o) => o.uuid}
        rowLabel={(o) => o.name}
        onPress={(o) => setOpen(o.uuid)}
        empty={{ title: 'No operators yet', message: 'Add the people and groups who land catch. A batch needs an operator.', action: add }}
      />
      {shown && !form ? (
        <RecordDialog
          title={shown.name}
          record={shown}
          badge={<ActiveBadge active={shown.is_active} />}
          items={[['Type', label(shown.operator_type)], ['Registration number', shown.registration_number], ...(write ? [['Contact number', shown.contact_number] as [string, string | null]] : []), ['Address', shown.address], ['Added', formatDate(shown.created_at)], ['Total catch', formatKg(shown.kg)], ...(shown.remarks ? [['Remarks', shown.remarks] as [string, string]] : [])]}
          onClose={() => setOpen(null)}
          onEdit={write ? () => setForm(shown) : undefined}
          onDelete={can(role, 'records.delete') ? async () => { if (await removeRecord('operators', shown, shown.name, 'This only works when no vessel or batch uses the operator. Otherwise make it inactive.')) setOpen(null); } : undefined}
        >
          <Catches operator={shown.uuid} onLeave={() => setOpen(null)} />
        </RecordDialog>
      ) : null}
      {form ? <OperatorForm record={form === 'new' ? null : form} onClose={() => setForm(null)} /> : null}
    </>
  );
}

function Catches({ operator, onLeave }: { operator: string; onLeave: () => void }) {
  const router = useRouter();
  const { data } = useQuery((db) => db.all<{ uuid: string; batch_code: string; species: string; quantity_kg: number; caught_at: string }>('SELECT b.uuid, b.batch_code, b.quantity_kg, b.caught_at, COALESCE(s.local_name, s.common_name) AS species FROM catch_batches b LEFT JOIN fish_species s ON s.uuid = b.species_uuid WHERE b.operator_uuid = ? AND b.deleted_at IS NULL ORDER BY b.caught_at DESC LIMIT 5', [operator]), [operator]);
  if (!data?.length) return null;
  return (
    <View style={{ gap: 4 }}>
      <Text variant="label">Latest catches</Text>
      {data.map((b) => (
        <View key={b.uuid} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}><Text variant="small">{b.species}, {formatKg(b.quantity_kg)}, {formatDate(b.caught_at)}</Text></View>
          <Button small kind="ghost" label={b.batch_code} onPress={() => { onLeave(); router.push({ pathname: '/batches/[uuid]', params: { uuid: b.uuid } }); }} />
        </View>
      ))}
    </View>
  );
}
