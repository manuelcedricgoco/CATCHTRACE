import { useState } from 'react';
import { type ManualMovement, recordMovement, ROUTES } from '@/core/batches';
import { formatKg, toIso } from '@/core/format';
import { can } from '@/core/permissions';
import { RuleError } from '@/core/types';
import { useServices, useUser } from '@/state/app';
import { useForm, useQuery } from '@/state/hooks';
import { DateField } from '@/ui/DateField';
import { useFeedback } from '@/ui/Feedback';
import { Choice, FormRow, NumberField, parseNumber, TextField } from '@/ui/Field';
import { Select } from '@/ui/Select';
import { useBatches, useLocations } from '../options';
import { FormDialog } from '../records/FormDialog';
import { useSaved } from '../records/useSave';

const TYPES: { value: ManualMovement; label: string }[] = [{ value: 'landing', label: 'Landing' }, { value: 'storage', label: 'Into storage' }, { value: 'transfer', label: 'Transfer' }];

export function MovementForm({ batch, onClose }: { batch?: string; onClose: () => void }) {
  const { store } = useServices();
  const { role } = useUser();
  const { confirm } = useFeedback();
  const saved = useSaved();
  const batches = useBatches();
  const [now] = useState(() => toIso(new Date()));
  const form = useForm({ batch_uuid: batch ?? (null as string | null), type: null as ManualMovement | null, source_location_uuid: null as string | null, destination_location_uuid: null as string | null, quantity_kg: null as string | null, moved_at: now as string | null, remarks: '' }, () => ({}));
  const { values: v, errors: e, set } = form;

  // What is free to move: on hand, minus what scheduled deliveries have claimed.
  const stock = useQuery((db) => db.all<{ uuid: string; name: string; type: string; free: number }>(`
    SELECT l.uuid, l.name, l.type, ROUND(p.quantity_kg - COALESCE((SELECT SUM(i.quantity_kg) FROM delivery_items i JOIN deliveries d ON d.uuid = i.delivery_uuid WHERE d.status = 'scheduled' AND d.sync_status <> 'failed' AND d.deleted_at IS NULL AND i.deleted_at IS NULL AND i.batch_uuid = p.batch_uuid AND i.source_location_uuid = l.uuid), 0), 3) AS free
    FROM batch_positions p JOIN locations l ON l.uuid = p.location_uuid WHERE p.batch_uuid = ? AND p.state = 'on_hand' ORDER BY p.quantity_kg DESC`, [v.batch_uuid ?? '']), [v.batch_uuid]).data;

  // The most likely next step is filled in. Everything can be changed.
  const first = stock?.find((s) => s.free > 0);
  const type: ManualMovement = v.type ?? (first?.type === 'landing_site' ? 'storage' : first?.type === 'storage' ? 'transfer' : 'landing');
  const sources = stock?.filter((s) => (ROUTES[type].from as readonly string[]).includes(s.type) && s.free > 0);
  const source = v.source_location_uuid ?? (sources?.length === 1 ? sources[0].uuid : null);
  const free = sources?.find((s) => s.uuid === source)?.free;
  const quantity = v.quantity_kg ?? (free ? String(free) : '');
  const places = useLocations([ROUTES[type].to])?.filter((l) => l.value !== source);
  const planned = useQuery((db) => db.first<{ landing_location_uuid: string }>('SELECT landing_location_uuid FROM catch_batches WHERE uuid = ?', [v.batch_uuid ?? '']), [v.batch_uuid]).data;
  const destination = v.destination_location_uuid ?? (type === 'landing' ? (planned?.landing_location_uuid ?? null) : null);

  const submit = async () => {
    const kg = parseNumber(quantity);
    const missing = {
      batch_uuid: v.batch_uuid ? undefined : 'Choose the batch.',
      source_location_uuid: source ? undefined : 'Choose where the fish is now.',
      destination_location_uuid: destination ? undefined : 'Choose where the fish goes.',
      quantity_kg: kg && kg > 0 ? undefined : 'Enter the weight, above 0.',
      moved_at: v.moved_at ? undefined : 'Enter when it moved.',
    };
    if (Object.values(missing).some(Boolean)) return form.setErrors(missing);
    const input = { batch_uuid: v.batch_uuid!, type, source_location_uuid: source!, destination_location_uuid: destination!, quantity_kg: Math.round(kg! * 1000) / 1000, moved_at: v.moved_at!, remarks: v.remarks.trim() || null };
    const done = await form.submit(async () => {
      try {
        await recordMovement(store, input);
      } catch (error) {
        if (!(error instanceof RuleError) || error.code !== 'capacity_exceeded') throw error;
        if (!can(role, 'capacity.override')) throw new RuleError(error.code, `${error.message} Move less, choose another facility, or ask your Administrator.`);
        const reason = await confirm({ title: 'Store above capacity?', message: `${error.message} Crowded storage cools unevenly. Your reason is kept with this movement.`, confirmLabel: 'Authorize', danger: true, reason: { label: 'Reason', placeholder: 'For example, transfer planned within the hour' } });
        if (reason === null) throw error;
        await recordMovement(store, { ...input, override_reason: reason });
      }
      saved(`${formatKg(input.quantity_kg)} moved`);
    });
    if (done) onClose();
  };

  return (
    <FormDialog title="Record a movement" dirty={form.dirty} busy={form.busy} error={e.form} onClose={onClose} onSave={submit} saveLabel="Record movement">
      {batch ? null : <Select label="Batch" required options={batches} value={v.batch_uuid} onChange={(x) => { set('batch_uuid', x); set('type', null); set('source_location_uuid', null); set('destination_location_uuid', null); set('quantity_kg', null); }} error={e.batch_uuid} emptyText="No batch has fish left to move." />}
      <Choice label="Movement" required options={TYPES} value={type} onChange={(x) => { set('type', x); set('source_location_uuid', null); set('destination_location_uuid', null); set('quantity_kg', null); }} hint={`${ROUTES[type].hint} To send fish to a buyer, create a delivery.`} />
      <FormRow>
        <Select label="From" required options={sources?.map((s) => ({ value: s.uuid, label: s.name, detail: `${formatKg(s.free)} available` }))} value={source} onChange={(x) => { set('source_location_uuid', x); set('quantity_kg', null); }} error={e.source_location_uuid} emptyText="This batch has no free stock where this movement starts." />
        <Select label="To" required options={places} value={destination} onChange={(x) => set('destination_location_uuid', x)} error={e.destination_location_uuid} emptyText="No other location of this type." />
      </FormRow>
      <FormRow>
        <NumberField label="Weight" required unit="kg" value={quantity} onChange={(x) => set('quantity_kg', x)} error={e.quantity_kg} hint={free ? `${formatKg(free)} available` : undefined} />
        <DateField label="Moved on" required mode="datetime" value={v.moved_at} max={now} onChange={(x) => set('moved_at', x)} error={e.moved_at} />
      </FormRow>
      <TextField label="Remarks" multiline value={v.remarks} onChange={(x) => set('remarks', x)} error={e.remarks} />
    </FormDialog>
  );
}
