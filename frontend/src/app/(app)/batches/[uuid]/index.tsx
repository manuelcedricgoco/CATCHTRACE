import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeftRight, ClipboardCheck, PackageSearch, Pencil, RefreshCw, Sparkles, Thermometer, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { hasMoved } from '@/core/batches';
import { formatCelsius, formatDateTime, formatKg } from '@/core/format';
import { label } from '@/core/options';
import { can } from '@/core/permissions';
import { Balance } from '@/features/batches/Balance';
import { Journey } from '@/features/batches/Journey';
import { MovementForm } from '@/features/batches/MovementForm';
import { QrPanel } from '@/features/batches/QrPanel';
import { type BatchDetail, loadBatch, type TemperatureRow } from '@/features/batches/queries';
import { HandlingForm, InspectionForm, TemperatureForm } from '@/features/monitoring/forms';
import { TemperatureChart } from '@/features/monitoring/TemperatureChart';
import { CardRow, Cell, When } from '@/features/records/Bits';
import { useRemoveRecord } from '@/features/records/useSave';
import { RiskCard } from '@/features/risk/RiskCard';
import { useApp, useServices, useUser } from '@/state/app';
import { errorText, useQuery, useSticky } from '@/state/hooks';
import { EvaluationBadge, StatusBadge, SyncBadge } from '@/ui/Badge';
import { Button, IconButton } from '@/ui/Button';
import { useFeedback } from '@/ui/Feedback';
import { Details, EmptyState, ErrorState, Notice, Page, Panel, Skeleton } from '@/ui/Page';
import { Segments } from '@/ui/Segments';
import { Table } from '@/ui/Table';
import { Text } from '@/ui/Text';
import { color, space, useLayout } from '@/ui/theme';

type Tab = 'journey' | 'temperatures' | 'deliveries';
type FormName = 'movement' | 'temperature' | 'handling' | 'inspection';

export default function BatchScreen() {
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  const router = useRouter();
  const query = useQuery((db) => loadBatch(db, uuid), [uuid]);
  if (query.error) return <Page back="/batches" title="Batch"><Panel><ErrorState message={query.error} onRetry={query.reload} /></Panel></Page>;
  if (query.data === undefined) return <Page back="/batches" title="Batch"><Panel><Skeleton /></Panel></Page>;
  if (query.data === null) {
    return (
      <Page back="/batches" title="Batch not found">
        <Panel><EmptyState icon={PackageSearch} title="This batch is not on this device" message="If it was registered elsewhere, synchronize and try again. It may also have been deleted." action={<Button kind="secondary" label="Open synchronization" onPress={() => router.push('/sync')} />} /></Panel>
      </Page>
    );
  }
  return <Detail detail={query.data} />;
}

function Detail({ detail }: { detail: BatchDetail }) {
  const { batch, positions, temperatures, risks, deliveries } = detail;
  const { role } = useUser();
  const { online } = useApp();
  const { store, api, sync } = useServices();
  const { toast } = useFeedback();
  const router = useRouter();
  const { width } = useLayout();
  const columns = width >= 1180;
  const [tab, setTab] = useSticky<Tab>('batch.tab', 'journey');
  const [form, setForm] = useState<FormName | null>(null);
  const [assessing, setAssessing] = useState(false);
  const removeRecord = useRemoveRecord();
  const open = batch.status !== 'delivered';
  const close = () => setForm(null);

  const remove = async () => {
    if (await hasMoved(store, batch.uuid)) return toast('warning', 'This batch cannot be deleted', 'It has movements or deliveries that depend on it.');
    if (await removeRecord('catch_batches', batch, `Batch ${batch.batch_code}`, 'The batch, its code and its QR label stop working.')) router.replace('/batches');
  };
  const assess = async () => {
    setAssessing(true);
    try {
      await sync.sync();
      await api.assessRisk(batch.uuid);
      await sync.sync();
      toast('success', 'Risk assessed again');
    } catch (error) {
      toast('error', 'The risk was not assessed', errorText(error));
    } finally {
      setAssessing(false);
    }
  };

  const side = (
    <View style={{ gap: space.lg, width: columns ? 340 : undefined }}>
      <Panel title="QR label"><QrPanel batch={batch} species={batch.species ?? 'Unknown species'} landing={batch.landing ?? 'Unknown'} /></Panel>
      <Panel title="Risk" action={<IconButton icon={RefreshCw} label="Assess again" disabled={!online || assessing || batch.server_id === null} onPress={assess} />}><RiskCard risk={risks[0]} /></Panel>
    </View>
  );

  return (
    <Page
      back="/batches"
      title={batch.batch_code}
      subtitle={`${batch.species ?? 'Unknown species'}, ${formatKg(batch.quantity_kg)}`}
      badge={<><StatusBadge status={batch.status} /><SyncBadge status={batch.sync_status} /></>}
      actions={
        <>
          {can(role, 'movements.create') && open ? <Button icon={ArrowLeftRight} label="Movement" onPress={() => setForm('movement')} /> : null}
          <Button kind="secondary" icon={Thermometer} label="Temperature" onPress={() => setForm('temperature')} />
          <Button kind="secondary" icon={Sparkles} label="Handling" onPress={() => setForm('handling')} />
          {can(role, 'inspections.create') ? <Button kind="secondary" icon={ClipboardCheck} label="Inspection" onPress={() => setForm('inspection')} /> : null}
          {can(role, 'batches.write') ? <Button kind="ghost" icon={Pencil} label="Edit" onPress={() => router.push({ pathname: '/batches/[uuid]/edit', params: { uuid: batch.uuid } })} /> : null}
          {can(role, 'records.delete') ? <IconButton icon={Trash2} label="Delete batch" tint={color.red} onPress={remove} /> : null}
        </>
      }
    >
      {batch.sync_error ? <Notice icon={RefreshCw} tone={batch.sync_status === 'conflict' ? 'warning' : 'danger'} action={<Button small kind="secondary" label="Review" onPress={() => router.push('/sync')} />}>{batch.sync_error}</Notice> : null}
      <View style={{ flexDirection: columns ? 'row' : 'column', gap: space.lg, alignItems: columns ? 'flex-start' : 'stretch' }}>
        <View style={{ flex: columns ? 1 : undefined, minWidth: 0, gap: space.lg }}>
          <Panel title="Where the fish is"><Balance registered={batch.quantity_kg} positions={positions} /></Panel>
          <Panel title="Details">
            <Details columns={3} items={[
              ['Caught on', formatDateTime(batch.caught_at)], ['Operator', batch.operator ?? 'Unknown'], ['Vessel', batch.vessel],
              ['Fishing area', batch.origin ?? 'Unknown'], ['Landing site', batch.landing ?? 'Unknown'], ['Condition', label(batch.product_condition)], ['Registered by', batch.recorded_by ?? 'Unknown'],
              ...(batch.remarks ? [['Remarks', batch.remarks] as [string, string]] : []),
            ]} />
          </Panel>
          <Panel flush>
            <Segments<Tab> value={tab} onChange={setTab} items={[{ value: 'journey', label: 'Journey' }, { value: 'temperatures', label: 'Temperatures', count: temperatures.length }, { value: 'deliveries', label: 'Deliveries', count: deliveries.length }]} />
            {tab === 'journey' ? <View style={{ padding: space.lg }}><Journey detail={detail} /></View> : null}
            {tab === 'temperatures' ? <Temperatures readings={temperatures} onAdd={() => setForm('temperature')} /> : null}
            {tab === 'deliveries' ? (
              <Table
                name="batch.deliveries"
                rows={deliveries}
                rowKey={(d) => d.uuid}
                rowLabel={(d) => `Delivery ${d.delivery_code}`}
                onPress={(d) => router.push({ pathname: '/deliveries/[uuid]', params: { uuid: d.uuid } })}
                columns={[
                  { key: 'code', title: 'Delivery', flex: 1.3, code: true, cell: (d) => <Cell code main={d.delivery_code} sub={d.recipient_name} /> },
                  { key: 'kg', title: 'Sent', align: 'right', cell: (d) => formatKg(d.quantity_kg) },
                  { key: 'accepted', title: 'Accepted', align: 'right', cell: (d) => (d.delivered_quantity_kg === null ? '' : formatKg(d.delivered_quantity_kg)) },
                  { key: 'status', title: 'Status', cell: (d) => <StatusBadge status={d.status} /> },
                ]}
                card={(d) => <CardRow code title={d.delivery_code} badge={<StatusBadge status={d.status} />} lines={[d.recipient_name, `${formatKg(d.quantity_kg)} sent${d.delivered_quantity_kg === null ? '' : `, ${formatKg(d.delivered_quantity_kg)} accepted`}`]} />}
                empty={<EmptyState title="No deliveries yet" message="Deliveries that include this batch appear here." />}
              />
            ) : null}
          </Panel>
        </View>
        {side}
      </View>
      {form === 'movement' ? <MovementForm batch={batch.uuid} onClose={close} /> : null}
      {form === 'temperature' ? <TemperatureForm batch={batch.uuid} onClose={close} /> : null}
      {form === 'handling' ? <HandlingForm batch={batch.uuid} onClose={close} /> : null}
      {form === 'inspection' ? <InspectionForm batch={batch.uuid} onClose={close} /> : null}
    </Page>
  );
}

function Temperatures({ readings, onAdd }: { readings: TemperatureRow[]; onAdd: () => void }) {
  return (
    <>
      {readings.length > 1 ? <View style={{ padding: space.lg, paddingBottom: space.sm, gap: 6 }}><Text variant="small" tone="muted">Recorded temperature. Dashed lines are the configured reference, not measurements.</Text><TemperatureChart readings={readings} /></View> : null}
      <Table
        name="batch.temperatures"
        pageSize={10}
        rows={readings}
        rowKey={(t) => t.uuid}
        rowLabel={(t) => `${formatCelsius(t.celsius)} on ${formatDateTime(t.measured_at)}`}
        columns={[
          { key: 'at', title: 'Measured on', flex: 1.4, sort: (t) => t.measured_at, cell: (t) => <When at={t.measured_at} by={t.recorded_by} extra={<SyncBadge status={t.sync_status} />} /> },
          { key: 'c', title: 'Recorded', align: 'right', sort: (t) => t.celsius, cell: (t) => formatCelsius(t.celsius) },
          { key: 'ref', title: 'Reference max', align: 'right', cell: (t) => <Text variant="label" tone="muted">{formatCelsius(t.threshold_max)}</Text> },
          { key: 'where', title: 'Measured', cell: (t) => <Cell main={label(t.measurement_point)} sub={label(t.method)} /> },
          { key: 'result', title: 'System result', flex: 1.3, cell: (t) => <EvaluationBadge evaluation={t.evaluation} /> },
        ]}
        card={(t) => <CardRow title={formatCelsius(t.celsius)} badge={<EvaluationBadge evaluation={t.evaluation} />} lines={[formatDateTime(t.measured_at), `${label(t.measurement_point)}, ${label(t.method).toLowerCase()}`, t.threshold_max !== null && `Reference maximum ${formatCelsius(t.threshold_max)}`]} foot={<SyncBadge status={t.sync_status} />} />}
        empty={<EmptyState icon={Thermometer} title="No temperatures recorded" message="Without readings, the cold chain of this batch cannot be judged." action={<Button label="Record a temperature" onPress={onAdd} />} />}
      />
    </>
  );
}
