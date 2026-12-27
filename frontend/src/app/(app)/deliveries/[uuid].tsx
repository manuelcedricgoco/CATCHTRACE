import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ban, PackageCheck, RefreshCw, Truck, Undo2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { cancelDelivery, confirmDelivery, dispatchDelivery } from '@/core/deliveries';
import { formatDateTime, formatKg, round3, toIso } from '@/core/format';
import { can } from '@/core/permissions';
import type { Delivery, DeliveryItem } from '@/core/types';
import { CardRow, Cell } from '@/features/records/Bits';
import { FormDialog } from '@/features/records/FormDialog';
import { useSaved } from '@/features/records/useSave';
import { useServices, useUser } from '@/state/app';
import { errorText, useForm, useQuery } from '@/state/hooks';
import { StatusBadge, SyncBadge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { DateField } from '@/ui/DateField';
import { useFeedback } from '@/ui/Feedback';
import { NumberField, parseNumber, TextField } from '@/ui/Field';
import { Details, EmptyState, Notice, Page, Panel, Skeleton } from '@/ui/Page';
import { Table } from '@/ui/Table';
import { Text } from '@/ui/Text';

type Item = DeliveryItem & { batch_code: string | null; species: string | null; source: string | null };

export default function DeliveryScreen() {
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  const { store } = useServices();
  const { role } = useUser();
  const { confirm, toast } = useFeedback();
  const saved = useSaved();
  const router = useRouter();
  const [form, setForm] = useState<'dispatch' | 'deliver' | null>(null);
  const { data } = useQuery(async (db) => ({
    delivery: await db.first<Delivery & { destination: string | null; address: string | null }>('SELECT d.*, l.name AS destination, l.address FROM deliveries d LEFT JOIN locations l ON l.uuid = d.destination_location_uuid WHERE d.uuid = ? AND d.deleted_at IS NULL', [uuid]),
    items: await db.all<Item>('SELECT i.*, b.batch_code, COALESCE(s.local_name, s.common_name) AS species, l.name AS source FROM delivery_items i LEFT JOIN catch_batches b ON b.uuid = i.batch_uuid LEFT JOIN fish_species s ON s.uuid = b.species_uuid LEFT JOIN locations l ON l.uuid = i.source_location_uuid WHERE i.delivery_uuid = ? AND i.deleted_at IS NULL', [uuid]),
  }), [uuid]);
  if (!data) return <Page back="/deliveries" title="Delivery"><Panel><Skeleton /></Panel></Page>;
  const { delivery, items } = data;
  if (!delivery) return <Page back="/deliveries" title="Delivery not found"><Panel><EmptyState title="This delivery is not on this device" message="Synchronize and try again. It may also have been deleted." /></Panel></Page>;

  const write = can(role, 'deliveries.write');
  const [scheduled, moving] = [delivery.status === 'scheduled', delivery.status === 'in_transit'];
  const sent = round3(items.reduce((sum, i) => sum + i.quantity_kg, 0));
  const accepted = round3(items.reduce((sum, i) => sum + (i.delivered_quantity_kg ?? 0), 0));
  const cancel = async () => {
    const reason = await confirm({
      title: moving ? 'Return this delivery?' : 'Cancel this delivery?',
      subject: `${delivery.delivery_code}, ${formatKg(sent)} for ${delivery.recipient_name}`,
      message: moving ? 'All of the fish goes back to where it came from, and the return is added to each batch.' : 'The reserved stock becomes available again.',
      confirmLabel: moving ? 'Return delivery' : 'Cancel delivery', cancelLabel: 'Keep it', danger: true, reason: { label: 'Reason' },
    });
    if (reason === null) return;
    try {
      await cancelDelivery(store, uuid, toIso(new Date()), reason);
      saved(moving ? 'Delivery returned' : 'Delivery cancelled');
    } catch (error) {
      toast('error', 'That did not work', errorText(error));
    }
  };

  return (
    <Page
      back="/deliveries"
      title={delivery.delivery_code}
      subtitle={`${formatKg(sent)} for ${delivery.recipient_name}`}
      badge={<><StatusBadge status={delivery.status} /><SyncBadge status={delivery.sync_status} /></>}
      actions={write && (scheduled || moving) ? (
        <>
          {scheduled ? <Button icon={Truck} label="Dispatch" onPress={() => setForm('dispatch')} /> : <Button icon={PackageCheck} label="Confirm delivery" onPress={() => setForm('deliver')} />}
          <Button kind="secondary" icon={moving ? Undo2 : Ban} label={moving ? 'Return all' : 'Cancel delivery'} onPress={cancel} />
        </>
      ) : undefined}
    >
      {delivery.sync_error ? <Notice icon={RefreshCw} tone="danger" action={<Button small kind="secondary" label="Review" onPress={() => router.push('/sync')} />}>{delivery.sync_error}</Notice> : null}
      <Panel title="Details">
        <Details columns={3} items={[
          ['Recipient', delivery.recipient_name], ['Contact', delivery.recipient_contact], ['Destination', delivery.destination ?? 'Unknown'],
          ['Vehicle', delivery.vehicle], ['Scheduled', formatDateTime(delivery.scheduled_at)], ['Dispatched', formatDateTime(delivery.dispatched_at) || null],
          ['Delivered', formatDateTime(delivery.delivered_at) || null], ['Received by', delivery.received_by], ['Remarks', delivery.remarks],
        ]} />
      </Panel>
      <Panel title="Fish" flush action={delivery.status === 'delivered' && sent > accepted ? <Text variant="small" tone="muted">{formatKg(sent - accepted)} came back</Text> : undefined}>
        <Table<Item>
          name="delivery.items"
          rows={items}
          rowKey={(i) => i.uuid}
          rowLabel={(i) => `Batch ${i.batch_code}`}
          onPress={(i) => router.push({ pathname: '/batches/[uuid]', params: { uuid: i.batch_uuid } })}
          columns={[
            { key: 'batch', title: 'Batch', flex: 1.4, code: true, cell: (i) => <Cell code main={i.batch_code ?? 'Unknown'} sub={i.species} /> },
            { key: 'source', title: 'From', flex: 1.4, cell: (i) => i.source ?? 'Unknown' },
            { key: 'sent', title: 'Sent', align: 'right', cell: (i) => formatKg(i.quantity_kg) },
            { key: 'accepted', title: 'Accepted', align: 'right', cell: (i) => (i.delivered_quantity_kg === null ? '' : formatKg(i.delivered_quantity_kg)) },
            { key: 'back', title: 'Returned', align: 'right', cell: (i) => (i.delivered_quantity_kg === null ? '' : formatKg(round3(i.quantity_kg - i.delivered_quantity_kg))) },
          ]}
          card={(i) => <CardRow code title={i.batch_code ?? 'Unknown'} lines={[`${i.species ?? ''} from ${i.source ?? 'unknown'}`, `${formatKg(i.quantity_kg)} sent${i.delivered_quantity_kg === null ? '' : `, ${formatKg(i.delivered_quantity_kg)} accepted`}`]} />}
          empty={<EmptyState title="Nothing in this delivery" />}
        />
      </Panel>
      {form === 'dispatch' ? <DispatchForm delivery={delivery} onClose={() => setForm(null)} /> : null}
      {form === 'deliver' ? <DeliverForm delivery={delivery} items={items} onClose={() => setForm(null)} /> : null}
    </Page>
  );
}

function DispatchForm({ delivery, onClose }: { delivery: Delivery; onClose: () => void }) {
  const { store } = useServices();
  const saved = useSaved();
  const [now] = useState(() => toIso(new Date()));
  const form = useForm({ at: now as string | null }, (v) => ({ at: v.at ? undefined : 'Enter when it left.' }));
  const submit = async () => {
    if (await form.submit(async (v) => { await dispatchDelivery(store, delivery.uuid, v.at!); saved('Delivery dispatched'); })) onClose();
  };
  return (
    <FormDialog title="Dispatch this delivery" description={`${delivery.delivery_code} for ${delivery.recipient_name}`} width={440} dirty={form.dirty} busy={form.busy} error={form.errors.form} onClose={onClose} onSave={submit} saveLabel="Dispatch">
      <Text>The fish leaves storage and is shown as in transit until the delivery is confirmed.</Text>
      <DateField label="Left on" required mode="datetime" value={form.values.at} max={now} onChange={(x) => form.set('at', x)} error={form.errors.at} />
    </FormDialog>
  );
}

function DeliverForm({ delivery, items, onClose }: { delivery: Delivery; items: Item[]; onClose: () => void }) {
  const { store } = useServices();
  const saved = useSaved();
  const [now] = useState(() => toIso(new Date()));
  const [quantities, setQuantities] = useState<Record<string, string>>(() => Object.fromEntries(items.map((i) => [i.uuid, String(i.quantity_kg)])));
  const wrong = (i: Item) => {
    const kg = parseNumber(quantities[i.uuid]);
    return kg === null || kg < 0 || kg > i.quantity_kg ? `Enter 0 to ${formatKg(i.quantity_kg)}.` : undefined;
  };
  const [tried, setTried] = useState(false);
  const form = useForm({ at: now as string | null, received_by: delivery.recipient_name }, (v) => ({
    at: v.at ? undefined : 'Enter when it arrived.',
    received_by: v.received_by.trim() ? undefined : 'Enter who received it.',
  }));
  const back = round3(items.reduce((sum, i) => sum + i.quantity_kg - (parseNumber(quantities[i.uuid]) ?? 0), 0));
  const submit = async () => {
    setTried(true);
    if (items.some(wrong)) return;
    if (await form.submit(async (v) => { await confirmDelivery(store, delivery.uuid, v.at!, v.received_by.trim(), Object.fromEntries(items.map((i) => [i.uuid, parseNumber(quantities[i.uuid])!]))); saved('Delivery confirmed'); })) onClose();
  };
  return (
    <FormDialog title="Confirm delivery" description="Enter what the recipient accepted. Anything less goes back to where it came from." dirty={form.dirty} busy={form.busy} error={form.errors.form} onClose={onClose} onSave={submit} saveLabel="Confirm delivery">
      {items.map((i) => <NumberField key={i.uuid} label={`${i.batch_code}, ${i.species}`} required unit="kg" value={quantities[i.uuid]} onChange={(x) => setQuantities({ ...quantities, [i.uuid]: x })} error={tried ? wrong(i) : undefined} hint={`${formatKg(i.quantity_kg)} sent from ${i.source}`} />)}
      {back > 0 ? <Notice icon={Undo2} tone="warning">{`${formatKg(back)} will be recorded as returned.`}</Notice> : null}
      <View style={{ gap: 16 }}>
        <DateField label="Arrived on" required mode="datetime" value={form.values.at} min={delivery.dispatched_at ?? undefined} max={now} onChange={(x) => form.set('at', x)} error={form.errors.at} />
        <TextField label="Received by" required value={form.values.received_by} onChange={(x) => form.set('received_by', x)} error={form.errors.received_by} autoCapitalize="words" />
      </View>
    </FormDialog>
  );
}
