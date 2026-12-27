import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { formatKg, formatNumber } from '@/core/format';
import { label, OPTIONS } from '@/core/options';
import { can } from '@/core/permissions';
import type { Vessel } from '@/core/types';
import { useOperators } from '@/features/options';
import { CardRow, Cell } from '@/features/records/Bits';
import { VesselForm } from '@/features/records/forms';
import { ListPage } from '@/features/records/ListPage';
import { RecordDialog } from '@/features/records/RecordDialog';
import { useRemoveRecord } from '@/features/records/useSave';
import { useUser } from '@/state/app';
import { useQuery } from '@/state/hooks';
import { ActiveBadge, SyncBadge } from '@/ui/Badge';
import { Button } from '@/ui/Button';

type Row = Vessel & { operator: string | null; batches: number; kg: number };

export default function Vessels() {
  const { role } = useUser();
  const write = can(role, 'vessels.write');
  const removeRecord = useRemoveRecord();
  const operators = useOperators();
  const [form, setForm] = useState<Vessel | 'new' | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const query = useQuery((db) => db.all<Row>(`SELECT v.*, o.name AS operator, COUNT(b.uuid) AS batches, COALESCE(SUM(b.quantity_kg), 0) AS kg FROM vessels v LEFT JOIN operators o ON o.uuid = v.operator_uuid
    LEFT JOIN catch_batches b ON b.vessel_uuid = v.uuid AND b.deleted_at IS NULL WHERE v.deleted_at IS NULL GROUP BY v.uuid ORDER BY v.name`));
  const shown = query.data?.find((v) => v.uuid === open);
  const add = write ? <Button icon={Plus} label="Add vessel" onPress={() => setForm('new')} /> : undefined;
  return (
    <>
      <ListPage<Row>
        name="vessels"
        title="Vessels"
        subtitle="Boats and who operates them."
        actions={add}
        query={query}
        searchHint="Search name or operator"
        searchText={(v) => [v.name, v.registration_number, v.operator, v.fishing_gear]}
        filters={[
          { key: 'type', label: 'Type', options: OPTIONS.vesselTypes, test: (v, x) => v.vessel_type === x },
          { key: 'operator', label: 'Operator', options: operators, test: (v, x) => v.operator_uuid === x },
        ]}
        columns={[
          { key: 'name', title: 'Vessel', flex: 1.6, sort: (v) => v.name, cell: (v) => <Cell main={v.name} sub={v.registration_number} extra={<SyncBadge status={v.sync_status} />} /> },
          { key: 'operator', title: 'Operator', flex: 1.8, sort: (v) => v.operator, cell: (v) => v.operator ?? 'Unknown' },
          { key: 'type', title: 'Type', flex: 1.2, sort: (v) => v.vessel_type, cell: (v) => label(v.vessel_type) },
          { key: 'gear', title: 'Fishing gear', flex: 1.2, sort: (v) => v.fishing_gear, cell: (v) => v.fishing_gear ?? '' },
          { key: 'batches', title: 'Batches', align: 'right', sort: (v) => v.batches, cell: (v) => v.batches },
          { key: 'kg', title: 'Total catch', align: 'right', sort: (v) => v.kg, cell: (v) => formatKg(v.kg) },
          { key: 'active', title: 'Status', sort: (v) => v.is_active, cell: (v) => <ActiveBadge active={v.is_active} /> },
        ]}
        initialSort={{ key: 'name', descending: false }}
        card={(v) => <CardRow title={v.name} badge={<ActiveBadge active={v.is_active} />} lines={[v.operator, [label(v.vessel_type), v.fishing_gear].filter(Boolean).join(', '), `${v.batches} ${v.batches === 1 ? 'batch' : 'batches'}, ${formatKg(v.kg)}`]} foot={<SyncBadge status={v.sync_status} />} />}
        rowKey={(v) => v.uuid}
        rowLabel={(v) => v.name}
        onPress={(v) => setOpen(v.uuid)}
        empty={{ title: 'No vessels yet', message: 'Add the boats that bring in the catch.', action: add }}
      />
      {shown && !form ? (
        <RecordDialog
          title={shown.name}
          record={shown}
          badge={<ActiveBadge active={shown.is_active} />}
          items={[['Operator', shown.operator], ['Registration number', shown.registration_number], ['Type', label(shown.vessel_type)], ['Fishing gear', shown.fishing_gear], ['Gross tonnage', shown.gross_tonnage === null ? null : formatNumber(shown.gross_tonnage)], ['Total catch', formatKg(shown.kg)], ...(shown.remarks ? [['Remarks', shown.remarks] as [string, string]] : [])]}
          onClose={() => setOpen(null)}
          onEdit={write ? () => setForm(shown) : undefined}
          onDelete={can(role, 'records.delete') ? async () => { if (await removeRecord('vessels', shown, shown.name, 'This only works when no batch uses the vessel. Otherwise make it inactive.')) setOpen(null); } : undefined}
        />
      ) : null}
      {form ? <VesselForm record={form === 'new' ? null : form} onClose={() => setForm(null)} /> : null}
    </>
  );
}
