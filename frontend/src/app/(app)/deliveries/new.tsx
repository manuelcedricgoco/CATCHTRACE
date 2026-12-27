import { Redirect, useRouter } from 'expo-router';
import { Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { deliverableStock, scheduleDelivery } from '@/core/deliveries';
import { formatKg, round3, toIso } from '@/core/format';
import { can } from '@/core/permissions';
import { LocationForm } from '@/features/locations/LocationForm';
import { useLocations } from '@/features/options';
import { useCloseGuard, useSaved } from '@/features/records/useSave';
import { useServices, useUser } from '@/state/app';
import { useForm, useQuery } from '@/state/hooks';
import { Button, IconButton } from '@/ui/Button';
import { DateField } from '@/ui/DateField';
import { FormError, FormRow, NumberField, parseNumber, TextField } from '@/ui/Field';
import { Page, Panel } from '@/ui/Page';
import { Select } from '@/ui/Select';
import { Text } from '@/ui/Text';
import { color, radius, space, useLayout } from '@/ui/theme';

interface Line { key: number; stock: string | null; quantity: string; error?: { stock?: string; quantity?: string } }

export default function NewDelivery() {
  const { role } = useUser();
  const { store } = useServices();
  const { medium } = useLayout();
  const router = useRouter();
  const saved = useSaved();
  const [adding, setAdding] = useState(false);
  const [now] = useState(() => toIso(new Date()));
  const [lines, setLines] = useState<Line[]>([{ key: 1, stock: null, quantity: '' }]);
  const stock = useQuery(() => deliverableStock(store)).data?.map((s) => ({ ...s, key: `${s.uuid}|${s.location_uuid}`, free: round3(s.quantity_kg - s.reserved) })).filter((s) => s.free > 0);
  const destinations = useLocations(['delivery_destination']);
  const form = useForm({ recipient_name: '', recipient_contact: '', destination_location_uuid: null as string | null, vehicle: '', scheduled_at: now as string | null, remarks: '' }, (v) => ({
    recipient_name: v.recipient_name.trim() ? undefined : 'Enter who receives the fish.',
    recipient_contact: !v.recipient_contact.trim() || /^[0-9+()\- ]{7,20}$/.test(v.recipient_contact.trim()) ? undefined : 'Enter a phone number such as 0917 123 4567.',
    destination_location_uuid: v.destination_location_uuid ? undefined : 'Choose where the fish goes.',
    scheduled_at: v.scheduled_at ? undefined : 'Enter when it should leave.',
  }));
  const { values: v, errors: e, set } = form;
  const leave = useCloseGuard(form.dirty || lines.some((l) => l.stock || l.quantity), () => (router.canGoBack() ? router.back() : router.replace('/deliveries')));
  if (!can(role, 'deliveries.write')) return <Redirect href="/deliveries" />;

  const change = (key: number, values: Partial<Line>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, error: undefined, ...values } : l)));
  const total = round3(lines.reduce((sum, l) => sum + (parseNumber(l.quantity) ?? 0), 0));
  const submit = async () => {
    const checked = lines.map((l) => {
      const free = stock?.find((s) => s.key === l.stock)?.free ?? 0;
      const kg = parseNumber(l.quantity) ?? 0;
      return { ...l, error: { stock: l.stock ? undefined : 'Choose a batch.', quantity: kg <= 0 ? 'Enter the weight, above 0.' : l.stock && kg > free ? `Only ${formatKg(free)} is available.` : undefined } };
    });
    setLines(checked);
    const linesOk = checked.every((l) => !l.error.stock && !l.error.quantity);
    await form.submit(async (values) => {
      if (!linesOk) return;
      const uuid = await scheduleDelivery(store, {
        recipient_name: values.recipient_name.trim(), recipient_contact: values.recipient_contact.trim() || null, destination_location_uuid: values.destination_location_uuid!, vehicle: values.vehicle.trim() || null, scheduled_at: values.scheduled_at!, remarks: values.remarks.trim() || null,
        items: lines.map((l) => ({ batch_uuid: l.stock!.split('|')[0], source_location_uuid: l.stock!.split('|')[1], quantity_kg: round3(parseNumber(l.quantity)!) })),
      });
      saved('Delivery scheduled');
      router.replace({ pathname: '/deliveries/[uuid]', params: { uuid } });
    });
  };

  return (
    <Page narrow back="/deliveries" title="New delivery" subtitle="Scheduling reserves the stock. It leaves storage when you dispatch it.">
      <FormError message={e.form} />
      <Panel title="Recipient">
        <View style={{ gap: 18 }}>
          <FormRow>
            <TextField label="Recipient" required value={v.recipient_name} onChange={(x) => set('recipient_name', x)} error={e.recipient_name} autoCapitalize="words" />
            <TextField label="Contact number" value={v.recipient_contact} onChange={(x) => set('recipient_contact', x)} error={e.recipient_contact} keyboardType="phone-pad" maxLength={20} />
          </FormRow>
          <FormRow>
            <Select label="Destination" required options={destinations} value={v.destination_location_uuid} onChange={(x) => set('destination_location_uuid', x)} error={e.destination_location_uuid} create={{ label: 'Add a destination', onPress: () => setAdding(true) }} />
            <DateField label="Leaves on" required mode="datetime" value={v.scheduled_at} onChange={(x) => set('scheduled_at', x)} error={e.scheduled_at} />
          </FormRow>
          <TextField label="Vehicle" value={v.vehicle} onChange={(x) => set('vehicle', x)} error={e.vehicle} placeholder="Insulated van, plate number" />
        </View>
      </Panel>
      <Panel title="Fish to send" action={<Text variant="strong">{formatKg(total)}</Text>}>
        <View style={{ gap: space.md }}>
          {lines.map((line, index) => {
            const chosen = stock?.find((s) => s.key === line.stock);
            return (
              <View key={line.key} style={[styles.line, medium && { flexDirection: 'row', alignItems: 'flex-start' }]}>
                <View style={{ flex: medium ? 2 : undefined }}>
                  <Select label={`Batch ${index + 1}`} required value={line.stock} error={line.error?.stock} emptyText="Nothing is in storage or at a landing site." options={stock?.map((s) => ({ value: s.key, label: `${s.batch_code}, ${s.species}`, detail: `${formatKg(s.free)} at ${s.location_name}` }))} onChange={(x) => change(line.key, { stock: x, quantity: x ? String(stock?.find((s) => s.key === x)?.free ?? '') : '' })} />
                </View>
                <View style={{ flex: medium ? 1 : undefined }}><NumberField label="Weight" required unit="kg" value={line.quantity} error={line.error?.quantity} hint={chosen ? `${formatKg(chosen.free)} available` : undefined} onChange={(x) => change(line.key, { quantity: x })} /></View>
                {lines.length > 1 ? <IconButton icon={Trash2} label={`Remove batch ${index + 1}`} onPress={() => setLines(lines.filter((l) => l.key !== line.key))} style={{ marginTop: medium ? 28 : 0, alignSelf: medium ? 'auto' : 'flex-end' }} /> : null}
              </View>
            );
          })}
          <Button kind="ghost" icon={Plus} label="Add another batch" onPress={() => setLines([...lines, { key: Math.max(...lines.map((l) => l.key)) + 1, stock: null, quantity: '' }])} style={{ alignSelf: 'flex-start' }} />
        </View>
      </Panel>
      <Panel><TextField label="Remarks" multiline value={v.remarks} onChange={(x) => set('remarks', x)} error={e.remarks} /></Panel>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm }}>
        <Button kind="secondary" label="Cancel" onPress={leave} />
        <Button label="Schedule delivery" busy={form.busy} onPress={submit} />
      </View>
      {adding ? <LocationForm record={null} type="delivery_destination" onClose={() => setAdding(false)} onSaved={(uuid) => set('destination_location_uuid', uuid)} /> : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  line: { gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: color.sunken, borderWidth: 1, borderColor: color.line },
});
