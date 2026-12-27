import { useRouter } from 'expo-router';
import { BadgeCheck, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { formatCoordinates, formatDateTime } from '@/core/format';
import { label, OPTIONS } from '@/core/options';
import { can } from '@/core/permissions';
import { type HandlingRow, type InspectionRow, listHandling, listInspections } from '@/features/batches/queries';
import { HandlingForm, InspectionForm } from '@/features/monitoring/forms';
import { Photos } from '@/features/monitoring/Photos';
import { CardRow, Cell, When } from '@/features/records/Bits';
import { RecordList } from '@/features/records/ListPage';
import { useApp, useServices, useUser } from '@/state/app';
import { errorText, useQuery, useSticky } from '@/state/hooks';
import { Badge, StatusBadge, SyncBadge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { useFeedback } from '@/ui/Feedback';
import { Dialog } from '@/ui/Overlay';
import { Details, Page, Panel } from '@/ui/Page';
import { Segments } from '@/ui/Segments';
import { Text } from '@/ui/Text';

export default function Inspections() {
  const { role } = useUser();
  const [tab, setTab] = useSticky<'inspections' | 'handling'>('inspections.tab', 'inspections');
  const [adding, setAdding] = useState<'inspection' | 'handling' | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const inspections = useQuery(listInspections);
  const handling = useQuery(listHandling);
  const photos = (n: number) => (n ? `${n} ${n === 1 ? 'photo' : 'photos'}` : '');
  const inspection = inspections.data?.find((i) => i.uuid === open);
  const log = handling.data?.find((h) => h.uuid === open);
  return (
    <Page
      title="Inspections and handling"
      subtitle="What people saw and did, with photos."
      actions={
        <>
          {can(role, 'inspections.create') ? <Button icon={Plus} label="Record inspection" onPress={() => setAdding('inspection')} /> : null}
          <Button kind={can(role, 'inspections.create') ? 'secondary' : 'primary'} icon={Plus} label="Record handling" onPress={() => setAdding('handling')} />
        </>
      }
    >
      <Panel flush>
        <Segments value={tab} onChange={setTab} items={[{ value: 'inspections', label: 'Inspections', count: inspections.data?.length }, { value: 'handling', label: 'Handling', count: handling.data?.length }]} />
        {tab === 'inspections' ? (
          <RecordList<InspectionRow>
            key="inspections"
            name="inspections"
            query={inspections}
            searchHint="Search batch, facility or inspector"
            searchText={(i) => [i.batch_code, i.facility, i.recorded_by, i.remarks]}
            filters={[
              { key: 'grade', label: 'Result', options: OPTIONS.grades, test: (i, v) => i.grade === v },
              { key: 'verified', label: 'Verification', options: [{ value: 'yes', label: 'Verified' }, { value: 'no', label: 'Not verified' }], test: (i, v) => (i.verified_at !== null) === (v === 'yes') },
            ]}
            columns={[
              { key: 'at', title: 'Inspected on', flex: 1.3, sort: (i) => i.inspected_at, cell: (i) => <When at={i.inspected_at} by={i.recorded_by} extra={<SyncBadge status={i.sync_status} />} /> },
              { key: 'subject', title: 'Batch or facility', flex: 1.5, code: true, sort: (i) => i.batch_code ?? i.facility, cell: (i) => <Cell code={Boolean(i.batch_code)} main={i.batch_code ?? i.facility ?? 'Unknown'} /> },
              { key: 'grade', title: 'Result', sort: (i) => ['good', 'acceptable', 'poor', 'rejected'].indexOf(i.grade), cell: (i) => <StatusBadge status={i.grade} /> },
              { key: 'remarks', title: 'Remarks', flex: 2, cell: (i) => <Cell main={i.remarks ?? ''} sub={photos(i.photos)} /> },
              { key: 'verified', title: 'Verification', sort: (i) => (i.verified_at ? 1 : 0), cell: (i) => (i.verified_at ? <Badge tone="success" icon={BadgeCheck} text="Verified" /> : <Text variant="small" tone="muted">Not verified</Text>) },
            ]}
            initialSort={{ key: 'at', descending: true }}
            card={(i) => <CardRow title={i.batch_code ?? i.facility ?? 'Unknown'} code={Boolean(i.batch_code)} badge={<StatusBadge status={i.grade} />} lines={[`${formatDateTime(i.inspected_at)}, ${i.recorded_by ?? ''}`, i.remarks, photos(i.photos)]} foot={<>{i.verified_at ? <Badge tone="success" icon={BadgeCheck} text="Verified" /> : null}<SyncBadge status={i.sync_status} /></>} />}
            rowKey={(i) => i.uuid}
            rowLabel={(i) => `Inspection of ${i.batch_code ?? i.facility}`}
            onPress={(i) => setOpen(i.uuid)}
            empty={{ title: 'No inspections yet', message: 'Inspections by Field Inspectors and Administrators appear here.' }}
          />
        ) : (
          <RecordList<HandlingRow>
            key="handling"
            name="handling"
            query={handling}
            searchHint="Search batch, place or person"
            searchText={(h) => [h.batch_code, h.location, h.recorded_by, h.remarks]}
            filters={[
              { key: 'activity', label: 'Activity', options: OPTIONS.activities, test: (h, v) => h.activity === v },
              { key: 'condition', label: 'Condition', options: OPTIONS.handlingConditions, test: (h, v) => h.condition === v },
            ]}
            columns={[
              { key: 'at', title: 'Done on', flex: 1.3, sort: (h) => h.handled_at, cell: (h) => <When at={h.handled_at} by={h.recorded_by} extra={<SyncBadge status={h.sync_status} />} /> },
              { key: 'batch', title: 'Batch', flex: 1.4, code: true, sort: (h) => h.batch_code, cell: (h) => <Cell code main={h.batch_code ?? 'Unknown'} /> },
              { key: 'activity', title: 'Activity', sort: (h) => h.activity, cell: (h) => label(h.activity) },
              { key: 'place', title: 'Location', flex: 1.3, sort: (h) => h.location, cell: (h) => h.location ?? '' },
              { key: 'condition', title: 'Condition', flex: 1.2, sort: (h) => h.condition, cell: (h) => <StatusBadge status={h.condition} /> },
              { key: 'remarks', title: 'Remarks', flex: 1.6, cell: (h) => <Cell main={h.remarks ?? ''} sub={photos(h.photos)} /> },
            ]}
            initialSort={{ key: 'at', descending: true }}
            card={(h) => <CardRow title={`${label(h.activity)}, ${h.batch_code}`} badge={<StatusBadge status={h.condition} />} lines={[`${formatDateTime(h.handled_at)}, ${h.recorded_by ?? ''}`, h.location, h.remarks, photos(h.photos)]} foot={<SyncBadge status={h.sync_status} />} />}
            rowKey={(h) => h.uuid}
            rowLabel={(h) => `${label(h.activity)} of ${h.batch_code}`}
            onPress={(h) => setOpen(h.uuid)}
            empty={{ title: 'No handling yet', message: 'Record icing, washing, sorting and other work on a batch.' }}
          />
        )}
      </Panel>
      {adding === 'inspection' ? <InspectionForm onClose={() => setAdding(null)} /> : null}
      {adding === 'handling' ? <HandlingForm onClose={() => setAdding(null)} /> : null}
      {inspection ? <InspectionDialog inspection={inspection} onClose={() => setOpen(null)} /> : null}
      {log ? (
        <RecordDialog title={`${label(log.activity)} of ${log.batch_code}`} batch={log.batch_uuid} photos={log.photos ? log.uuid : null} onClose={() => setOpen(null)} badge={<StatusBadge status={log.condition} />} error={log.sync_error} items={[['Done on', formatDateTime(log.handled_at)], ['Recorded by', log.recorded_by], ['Location', log.location], ['Remarks', log.remarks]]} />
      ) : null}
    </Page>
  );
}

function RecordDialog({ title, batch, photos, badge, items, error, onClose, footer }: { title: string; batch: string | null; photos: string | null; badge: React.ReactNode; items: [string, React.ReactNode][]; error: string | null; onClose: () => void; footer?: React.ReactNode }) {
  const router = useRouter();
  return (
    <Dialog open onClose={onClose} title={title} footer={<>{footer}{batch ? <Button kind="secondary" label="Open batch" onPress={() => { onClose(); router.push({ pathname: '/batches/[uuid]', params: { uuid: batch } }); }} /> : null}</>}>
      <View style={{ flexDirection: 'row', gap: 8 }}>{badge}</View>
      {error ? <Text tone="red">{error}</Text> : null}
      <Details items={items} />
      {photos ? <Photos subject={photos} /> : null}
    </Dialog>
  );
}

function InspectionDialog({ inspection: i, onClose }: { inspection: InspectionRow; onClose: () => void }) {
  const { role } = useUser();
  const { online } = useApp();
  const { api, sync } = useServices();
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const verify = async () => {
    setBusy(true);
    try {
      await api.verifyInspection(i.uuid, i.verified_at === null);
      await sync.sync();
      toast('success', i.verified_at ? 'Verification removed' : 'Inspection verified');
    } catch (error) {
      toast('error', 'That did not work', errorText(error));
    } finally {
      setBusy(false);
    }
  };
  const signs: [string, React.ReactNode][] = ([['Odor', i.odor], ['Eyes', i.eyes], ['Gills', i.gills], ['Texture', i.texture]] as const).filter(([, v]) => v).map(([k, v]) => [k, label(v)]);
  return (
    <RecordDialog
      title={`Inspection of ${i.batch_code ?? i.facility}`}
      batch={i.batch_uuid}
      photos={i.photos ? i.uuid : null}
      onClose={onClose}
      error={i.sync_error}
      badge={<><StatusBadge status={i.grade} />{i.verified_at ? <Badge tone="success" icon={BadgeCheck} text="Verified" /> : null}<SyncBadge status={i.sync_status} /></>}
      items={[['Inspected on', formatDateTime(i.inspected_at)], ['Inspected by', i.recorded_by], ...signs, ...(i.latitude !== null && i.longitude !== null ? [['Position', formatCoordinates(i.latitude, i.longitude)] as [string, string]] : []), ['Remarks', i.remarks]]}
      footer={can(role, 'inspections.verify') && i.server_id !== null ? <Button kind={i.verified_at ? 'ghost' : 'primary'} icon={BadgeCheck} label={i.verified_at ? 'Remove verification' : 'Verify'} busy={busy} disabled={!online} onPress={verify} /> : undefined}
    />
  );
}
