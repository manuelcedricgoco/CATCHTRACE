import { useState } from 'react';
import { View } from 'react-native';
import { OPTIONS } from '@/core/options';
import type { Operator, Species, Threshold, Vessel } from '@/core/types';
import { useForm } from '@/state/hooks';
import { Choice, FormRow, NumberField, parseNumber, SwitchField, TextField } from '@/ui/Field';
import { Select } from '@/ui/Select';
import { useOperators, useSpecies } from '../options';
import { FormDialog } from './FormDialog';
import { useSaveRecord } from './useSave';

interface FormProps<T> { record: T | null; onClose: () => void; /** Receives the UUID, for example to select it in the form that opened this one. */ onSaved?: (uuid: string) => void }

export function OperatorForm({ record, onClose, onSaved }: FormProps<Operator>) {
  const save = useSaveRecord();
  const form = useForm({ name: record?.name ?? '', operator_type: record?.operator_type ?? 'individual', registration_number: record?.registration_number ?? '', contact_number: record?.contact_number ?? '', address: record?.address ?? '', remarks: record?.remarks ?? '', is_active: Boolean(record?.is_active ?? 1) }, (v) => ({
    name: v.name.trim() ? undefined : 'Enter the name of the fisher or group.',
    contact_number: !v.contact_number.trim() || /^[0-9+()\- ]{7,20}$/.test(v.contact_number.trim()) ? undefined : 'Enter a phone number such as 0917 123 4567.',
  }));
  const { values: v, errors: e, set } = form;
  const submit = async () => {
    if (await form.submit(async (values) => {
      const uuid = await save('operators', record, values, values.name.trim());
      onSaved?.(uuid);
    })) onClose();
  };
  return (
    <FormDialog title={record ? 'Edit operator' : 'New operator'} dirty={form.dirty} busy={form.busy} error={e.form} onClose={onClose} onSave={submit}>
      <TextField label="Name" required value={v.name} onChange={(x) => set('name', x)} error={e.name} autoCapitalize="words" autoFocus={!record} />
      <Choice label="Type" required options={OPTIONS.operatorTypes} value={v.operator_type} onChange={(x) => set('operator_type', x)} error={e.operator_type} />
      <FormRow>
        <TextField label="Registration number" value={v.registration_number} onChange={(x) => set('registration_number', x)} error={e.registration_number} autoCapitalize="characters" maxLength={60} />
        <TextField label="Contact number" value={v.contact_number} onChange={(x) => set('contact_number', x)} error={e.contact_number} keyboardType="phone-pad" maxLength={20} />
      </FormRow>
      <TextField label="Address" value={v.address} onChange={(x) => set('address', x)} error={e.address} maxLength={200} hint="Barangay and municipality are enough." />
      <TextField label="Remarks" multiline value={v.remarks} onChange={(x) => set('remarks', x)} error={e.remarks} />
      {record ? <SwitchField label="Active" hint="Inactive operators keep their history but cannot be chosen for new catches." value={v.is_active} onChange={(x) => set('is_active', x)} /> : null}
    </FormDialog>
  );
}

export function VesselForm({ record, onClose, onSaved, operator }: FormProps<Vessel> & { operator?: string | null }) {
  const save = useSaveRecord();
  const form = useForm({ operator_uuid: record?.operator_uuid ?? operator ?? null, name: record?.name ?? '', registration_number: record?.registration_number ?? '', vessel_type: record?.vessel_type ?? 'motorized', fishing_gear: record?.fishing_gear ?? '', gross_tonnage: record?.gross_tonnage?.toString() ?? '', remarks: record?.remarks ?? '', is_active: Boolean(record?.is_active ?? 1) }, (v) => ({
    operator_uuid: v.operator_uuid ? undefined : 'Choose the operator of this vessel.',
    name: v.name.trim() ? undefined : 'Enter the vessel name.',
    gross_tonnage: !v.gross_tonnage || (parseNumber(v.gross_tonnage) ?? -1) > 0 ? undefined : 'Enter a number above 0.',
  }));
  const { values: v, errors: e, set } = form;
  const operators = useOperators(v.operator_uuid);
  const submit = async () => {
    if (await form.submit(async (values) => {
      const uuid = await save('vessels', record, { ...values, gross_tonnage: parseNumber(values.gross_tonnage) }, values.name.trim());
      onSaved?.(uuid);
    })) onClose();
  };
  return (
    <FormDialog title={record ? 'Edit vessel' : 'New vessel'} dirty={form.dirty} busy={form.busy} error={e.form} onClose={onClose} onSave={submit}>
      <Select label="Operator" required options={operators} value={v.operator_uuid} onChange={(x) => set('operator_uuid', x)} error={e.operator_uuid} emptyText="Add an operator first." />
      <FormRow>
        <TextField label="Vessel name" required value={v.name} onChange={(x) => set('name', x)} error={e.name} autoCapitalize="words" />
        <TextField label="Registration number" value={v.registration_number} onChange={(x) => set('registration_number', x)} error={e.registration_number} autoCapitalize="characters" maxLength={60} />
      </FormRow>
      <Choice label="Type" required options={OPTIONS.vesselTypes} value={v.vessel_type} onChange={(x) => set('vessel_type', x)} error={e.vessel_type} />
      <FormRow>
        <TextField label="Fishing gear" value={v.fishing_gear} onChange={(x) => set('fishing_gear', x)} error={e.fishing_gear} placeholder="Hook and line, gill net" />
        <NumberField label="Gross tonnage" unit="GT" value={v.gross_tonnage} onChange={(x) => set('gross_tonnage', x)} error={e.gross_tonnage} />
      </FormRow>
      <TextField label="Remarks" multiline value={v.remarks} onChange={(x) => set('remarks', x)} error={e.remarks} />
      {record ? <SwitchField label="Active" hint="Inactive vessels keep their history but cannot be chosen for new catches." value={v.is_active} onChange={(x) => set('is_active', x)} /> : null}
    </FormDialog>
  );
}

export function SpeciesForm({ record, onClose, onSaved }: FormProps<Species>) {
  const save = useSaveRecord();
  const form = useForm({ common_name: record?.common_name ?? '', local_name: record?.local_name ?? '', scientific_name: record?.scientific_name ?? '', description: record?.description ?? '', histamine_forming: Boolean(record?.histamine_forming), ice_shelf_life_days: record?.ice_shelf_life_days?.toString() ?? '', is_active: Boolean(record?.is_active ?? 1) }, (v) => ({
    common_name: v.common_name.trim() ? undefined : 'Enter the common name.',
    scientific_name: /^[A-Z][a-z-]+( [a-z.-]+)+$/.test(v.scientific_name.trim()) ? undefined : 'Enter genus and species, such as Rastrelliger kanagurta.',
    ice_shelf_life_days: !v.ice_shelf_life_days || ((parseNumber(v.ice_shelf_life_days) ?? 0) >= 1 && parseNumber(v.ice_shelf_life_days)! <= 60) ? undefined : 'Enter 1 to 60 days.',
  }));
  const { values: v, errors: e, set } = form;
  const submit = async () => {
    if (await form.submit(async (values) => {
      const uuid = await save('fish_species', record, { ...values, ice_shelf_life_days: parseNumber(values.ice_shelf_life_days) }, values.local_name.trim() || values.common_name.trim());
      onSaved?.(uuid);
    })) onClose();
  };
  return (
    <FormDialog title={record ? 'Edit species' : 'New species'} dirty={form.dirty} busy={form.busy} error={e.form} onClose={onClose} onSave={submit}>
      <FormRow>
        <TextField autoFocus={!record} label="Common name" required value={v.common_name} onChange={(x) => set('common_name', x)} error={e.common_name} autoCapitalize="words" />
        <TextField label="Local name" value={v.local_name} onChange={(x) => set('local_name', x)} error={e.local_name} autoCapitalize="words" />
      </FormRow>
      <TextField label="Scientific name" required value={v.scientific_name} onChange={(x) => set('scientific_name', x)} error={e.scientific_name} />
      <NumberField label="Shelf life in ice" unit="days" value={v.ice_shelf_life_days} onChange={(x) => set('ice_shelf_life_days', x)} error={e.ice_shelf_life_days} hint="From a published source. Used by the risk rules. Leave empty to use the system default." />
      <SwitchField label="Can form histamine" hint="Tuna, mackerel, sardine and similar species." value={v.histamine_forming} onChange={(x) => set('histamine_forming', x)} />
      <TextField label="Description" multiline value={v.description} onChange={(x) => set('description', x)} error={e.description} />
      {record ? <SwitchField label="Active" hint="Inactive species keep their history but cannot be chosen for new catches." value={v.is_active} onChange={(x) => set('is_active', x)} /> : null}
    </FormDialog>
  );
}

export function ThresholdForm({ record, onClose, onSaved, species }: FormProps<Threshold> & { species?: string | null }) {
  const save = useSaveRecord();
  const all = useSpecies(record?.species_uuid);
  const [initial] = useState(() => ({ species_uuid: record?.species_uuid ?? species ?? null, product_condition: record?.product_condition ?? 'fresh_chilled', min_celsius: record?.min_celsius?.toString() ?? '', max_celsius: record?.max_celsius.toString() ?? '', critical_celsius: record?.critical_celsius?.toString() ?? '', source_reference: record?.source_reference ?? '', is_active: Boolean(record?.is_active ?? 1) }));
  const form = useForm(initial, (v) => {
    const [min, max, critical] = [parseNumber(v.min_celsius), parseNumber(v.max_celsius), parseNumber(v.critical_celsius)];
    return {
      max_celsius: max === null ? 'Enter the highest acceptable temperature.' : undefined,
      min_celsius: v.min_celsius && min === null ? 'Enter a number.' : min !== null && max !== null && min >= max ? 'This must be below the maximum.' : undefined,
      critical_celsius: v.critical_celsius && critical === null ? 'Enter a number.' : critical !== null && max !== null && critical < max ? 'This cannot be below the maximum.' : undefined,
      source_reference: v.source_reference.trim() ? undefined : 'Enter where these limits come from.',
    };
  });
  const { values: v, errors: e, set } = form;
  const submit = async () => {
    const done = await form.submit(async (values) => {
      const uuid = await save('temperature_thresholds', record, { ...values, min_celsius: parseNumber(values.min_celsius), max_celsius: parseNumber(values.max_celsius), critical_celsius: parseNumber(values.critical_celsius) }, 'Temperature reference');
      onSaved?.(uuid);
    });
    if (done) onClose();
  };
  return (
    <FormDialog title={record ? 'Edit temperature reference' : 'New temperature reference'} description="Readings are compared with this reference. It is not a measurement." dirty={form.dirty} busy={form.busy} error={e.form} onClose={onClose} onSave={submit}>
      <Select label="Species" options={all} value={v.species_uuid} onChange={(x) => set('species_uuid', x)} error={e.species_uuid} placeholder="All species" hint="A reference for one species is used before the general one." />
      <Choice label="Product condition" required options={OPTIONS.conditions} value={v.product_condition} onChange={(x) => set('product_condition', x)} error={e.product_condition} />
      <View><FormRow>
        <NumberField label="Minimum" unit="°C" negative value={v.min_celsius} onChange={(x) => set('min_celsius', x)} error={e.min_celsius} />
        <NumberField label="Maximum" required unit="°C" negative value={v.max_celsius} onChange={(x) => set('max_celsius', x)} error={e.max_celsius} />
        <NumberField label="Critical above" unit="°C" negative value={v.critical_celsius} onChange={(x) => set('critical_celsius', x)} error={e.critical_celsius} />
      </FormRow></View>
      <TextField label="Source" required multiline value={v.source_reference} onChange={(x) => set('source_reference', x)} error={e.source_reference} hint="Name the standard, code or adviser." maxLength={500} />
      {record ? <SwitchField label="Active" value={v.is_active} onChange={(x) => set('is_active', x)} /> : null}
    </FormDialog>
  );
}
