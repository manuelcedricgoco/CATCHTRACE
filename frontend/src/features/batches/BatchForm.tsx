import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { type BatchInput, editBatch, registerBatch } from '@/core/batches';
import { toIso } from '@/core/format';
import { OPTIONS } from '@/core/options';
import { type Batch, RuleError } from '@/core/types';
import { useServices } from '@/state/app';
import { useForm } from '@/state/hooks';
import { Button } from '@/ui/Button';
import { DateField } from '@/ui/DateField';
import { useFeedback } from '@/ui/Feedback';
import { Choice, FormError, FormRow, NumberField, parseNumber, TextField } from '@/ui/Field';
import { Notice, Panel } from '@/ui/Page';
import { Select } from '@/ui/Select';
import { Lock } from 'lucide-react-native';
import { LocationForm } from '../locations/LocationForm';
import { useLocations, useOperators, useSpecies, useVessels } from '../options';
import { OperatorForm, VesselForm } from '../records/forms';
import { useCloseGuard, useSaved } from '../records/useSave';

/** locked: the batch has moved, so what the ledger is built on can no longer change. */
export function BatchForm({ batch, locked = false }: { batch: Batch | null; locked?: boolean }) {
  const { store } = useServices();
  const { confirm } = useFeedback();
  const saved = useSaved();
  const router = useRouter();
  const [adding, setAdding] = useState<'operator' | 'vessel' | 'catch_area' | 'landing_site' | null>(null);
  const [now] = useState(() => toIso(new Date()));
  const form = useForm(
    { species_uuid: batch?.species_uuid ?? null, operator_uuid: batch?.operator_uuid ?? null, vessel_uuid: batch?.vessel_uuid ?? null, caught_at: batch?.caught_at ?? null, quantity_kg: batch?.quantity_kg.toString() ?? '', origin_location_uuid: batch?.origin_location_uuid ?? null, landing_location_uuid: batch?.landing_location_uuid ?? null, product_condition: batch?.product_condition ?? 'fresh_chilled', remarks: batch?.remarks ?? '' },
    (v) => ({
      species_uuid: v.species_uuid ? undefined : 'Choose the species.',
      operator_uuid: v.operator_uuid ? undefined : 'Choose who caught it.',
      caught_at: v.caught_at ? undefined : 'Enter when it was caught.',
      quantity_kg: (parseNumber(v.quantity_kg) ?? 0) > 0 && parseNumber(v.quantity_kg)! <= 1_000_000 ? undefined : 'Enter the weight in kilograms, above 0.',
      origin_location_uuid: v.origin_location_uuid ? undefined : 'Choose the fishing area.',
      landing_location_uuid: v.landing_location_uuid ? undefined : 'Choose the landing site.',
    }),
  );
  const { values: v, errors: e, set } = form;
  const species = useSpecies(v.species_uuid);
  const operators = useOperators(v.operator_uuid);
  const vessels = useVessels(v.operator_uuid, v.vessel_uuid);
  const areas = useLocations(['catch_area'], v.origin_location_uuid);
  const sites = useLocations(['landing_site'], v.landing_location_uuid);
  const leave = useCloseGuard(form.dirty, () => (router.canGoBack() ? router.back() : router.replace('/batches')));

  const submit = () =>
    form.submit(async (values) => {
      const input = { ...values, quantity_kg: Math.round(parseNumber(values.quantity_kg)! * 1000) / 1000, remarks: values.remarks.trim() || null } as BatchInput;
      if (batch) {
        await editBatch(store, batch.uuid, input);
        saved(`Batch ${batch.batch_code} updated`);
        router.dismissTo({ pathname: '/batches/[uuid]', params: { uuid: batch.uuid } });
        return;
      }
      let created: Batch;
      try {
        created = await registerBatch(store, input);
      } catch (error) {
        if (!(error instanceof RuleError) || error.code !== 'possible_duplicate') throw error;
        const answer = await confirm({ title: 'This may already be registered', message: `${error.message} Register it only if it is a different catch.`, confirmLabel: 'Register anyway', cancelLabel: 'Go back' });
        if (answer === null) return;
        created = await registerBatch(store, input, true);
      }
      saved(`Batch ${created.batch_code} registered`);
      router.replace({ pathname: '/batches/[uuid]', params: { uuid: created.uuid } });
    });

  return (
    <Panel>
      <View style={{ gap: 18 }}>
        <FormError message={e.form} />
        {locked ? <Notice icon={Lock} tone="neutral">This batch has already moved. Its catch time, quantity and locations can no longer change.</Notice> : null}
        <Select label="Species" required options={species} value={v.species_uuid} onChange={(x) => set('species_uuid', x)} error={e.species_uuid} />
        <FormRow>
          <Select label="Operator" required options={operators} value={v.operator_uuid} onChange={(x) => { set('operator_uuid', x); set('vessel_uuid', null); }} error={e.operator_uuid} create={{ label: 'Add an operator', onPress: () => setAdding('operator') }} />
          <Select label="Vessel" options={v.operator_uuid ? vessels : []} value={v.vessel_uuid} onChange={(x) => set('vessel_uuid', x)} error={e.vessel_uuid} placeholder={v.operator_uuid ? 'Select' : 'Choose the operator first'} disabled={!v.operator_uuid} emptyText="This operator has no vessels yet." create={{ label: 'Add a vessel', onPress: () => setAdding('vessel') }} />
        </FormRow>
        <FormRow>
          {locked ? null : <DateField label="Caught on" required mode="datetime" value={v.caught_at} max={now} onChange={(x) => set('caught_at', x)} error={e.caught_at} />}
          <NumberField label="Weight" required unit="kg" disabled={locked} value={v.quantity_kg} onChange={(x) => set('quantity_kg', x)} error={e.quantity_kg} />
        </FormRow>
        <FormRow>
          <Select label="Fishing area" required disabled={locked} options={areas} value={v.origin_location_uuid} onChange={(x) => set('origin_location_uuid', x)} error={e.origin_location_uuid} create={{ label: 'Add a fishing area', onPress: () => setAdding('catch_area') }} />
          <Select label="Landing site" required disabled={locked} options={sites} value={v.landing_location_uuid} onChange={(x) => set('landing_location_uuid', x)} error={e.landing_location_uuid} create={{ label: 'Add a landing site', onPress: () => setAdding('landing_site') }} />
        </FormRow>
        <Choice label="Condition" required options={OPTIONS.conditions} value={v.product_condition} onChange={(x) => set('product_condition', x)} error={e.product_condition} />
        <TextField label="Remarks" multiline value={v.remarks} onChange={(x) => set('remarks', x)} error={e.remarks} />
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
          <Button kind="secondary" label="Cancel" onPress={leave} />
          <Button label={batch ? 'Save changes' : 'Register batch'} busy={form.busy} onPress={submit} />
        </View>
      </View>
      {adding === 'operator' ? <OperatorForm record={null} onClose={() => setAdding(null)} onSaved={(uuid) => { set('operator_uuid', uuid); set('vessel_uuid', null); }} /> : null}
      {adding === 'vessel' ? <VesselForm record={null} operator={v.operator_uuid} onClose={() => setAdding(null)} onSaved={(uuid) => set('vessel_uuid', uuid)} /> : null}
      {adding === 'catch_area' ? <LocationForm record={null} type="catch_area" onClose={() => setAdding(null)} onSaved={(uuid) => set('origin_location_uuid', uuid)} /> : null}
      {adding === 'landing_site' ? <LocationForm record={null} type="landing_site" onClose={() => setAdding(null)} onSaved={(uuid) => set('landing_location_uuid', uuid)} /> : null}
    </Panel>
  );
}
