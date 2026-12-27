import { LocateFixed } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { saveFacility } from '@/core/monitoring';
import { OPTIONS } from '@/core/options';
import type { Facility, Location, LocationType } from '@/core/types';
import { currentPosition } from '@/platform/location';
import { useServices } from '@/state/app';
import { errorText, useForm } from '@/state/hooks';
import { Button } from '@/ui/Button';
import { useFeedback } from '@/ui/Feedback';
import { Choice, FormRow, NumberField, parseNumber, SwitchField, TextField } from '@/ui/Field';
import { Text } from '@/ui/Text';
import { color, radius } from '@/ui/theme';
import { LeafletMap } from '../map/LeafletMap';
import { FormDialog } from '../records/FormDialog';
import { useSaved, useSaveRecord } from '../records/useSave';

interface Point { latitude: string; longitude: string; accuracy_m: number | null }

const pointErrors = (v: Point) => {
  const [lat, lng] = [parseNumber(v.latitude), parseNumber(v.longitude)];
  return {
    latitude: lat === null || lat < -90 || lat > 90 ? 'Enter a latitude, such as 13.22330.' : undefined,
    longitude: lng === null || lng < -180 || lng > 180 ? 'Enter a longitude, such as 120.59600.' : undefined,
  };
};

/** Three ways to set a position: this device's GPS, a tap on the map, or typed coordinates. */
export function PositionField({ value, onChange, errors }: { value: Point; onChange: (value: Point) => void; errors: { latitude?: string; longitude?: string } }) {
  const { toast } = useFeedback();
  const [locating, setLocating] = useState(false);
  const [lat, lng] = [parseNumber(value.latitude), parseNumber(value.longitude)];
  const locate = async () => {
    setLocating(true);
    try {
      const fix = await currentPosition();
      onChange({ latitude: String(fix.latitude), longitude: String(fix.longitude), accuracy_m: fix.accuracy_m });
    } catch (error) {
      toast('warning', 'Position not found', errorText(error));
    } finally {
      setLocating(false);
    }
  };
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text variant="label" style={{ flex: 1 }}>Position<Text variant="label" tone="red"> *</Text></Text>
        <Button kind="secondary" small icon={LocateFixed} label="Use my location" busy={locating} onPress={locate} />
      </View>
      <View style={styles.map}><LeafletMap markers={[]} pick={lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { latitude: lat, longitude: lng } : null} onPick={(a, b) => onChange({ latitude: String(a), longitude: String(b), accuracy_m: null })} /></View>
      <Text variant="small" tone="muted">{value.accuracy_m !== null ? `Accurate to about ${value.accuracy_m} m.` : 'Tap the map to place the pin, or drag it.'}</Text>
      <FormRow>
        <NumberField label="Latitude" required negative value={value.latitude} onChange={(x) => onChange({ ...value, latitude: x, accuracy_m: null })} error={errors.latitude} />
        <NumberField label="Longitude" required negative value={value.longitude} onChange={(x) => onChange({ ...value, longitude: x, accuracy_m: null })} error={errors.longitude} />
      </FormRow>
    </View>
  );
}

const TITLES: Record<LocationType, string> = { catch_area: 'fishing area', landing_site: 'landing site', storage: 'storage location', delivery_destination: 'delivery destination' };

export function LocationForm({ record, type, onClose, onSaved }: { record: Location | null; type?: LocationType; onClose: () => void; onSaved?: (uuid: string) => void }) {
  const save = useSaveRecord();
  const form = useForm({ name: record?.name ?? '', type: record?.type ?? type ?? ('landing_site' as LocationType), latitude: record?.latitude.toString() ?? '', longitude: record?.longitude.toString() ?? '', accuracy_m: record?.accuracy_m ?? null, address: record?.address ?? '', remarks: record?.remarks ?? '', is_active: Boolean(record?.is_active ?? 1) }, (v) => ({ name: v.name.trim() ? undefined : 'Enter a name people will recognize.', ...pointErrors(v) }));
  const { values: v, errors: e, set } = form;
  const submit = async () => {
    if (await form.submit(async (values) => {
      const uuid = await save('locations', record, { ...values, latitude: parseNumber(values.latitude), longitude: parseNumber(values.longitude) }, values.name.trim());
      onSaved?.(uuid);
    })) onClose();
  };
  return (
    <FormDialog title={`${record ? 'Edit' : 'New'} ${type || record ? TITLES[v.type] : 'location'}`} dirty={form.dirty} busy={form.busy} error={e.form} onClose={onClose} onSave={submit}>
      <TextField autoFocus={!record} label="Name" required value={v.name} onChange={(x) => set('name', x)} error={e.name} autoCapitalize="words" />
      {type || record ? null : <Choice label="Type" required options={OPTIONS.locationTypes.filter((t) => t.value !== 'storage') as { value: LocationType; label: string }[]} value={v.type} onChange={(x) => set('type', x)} error={e.type} />}
      <PositionField value={v} onChange={(p) => { set('latitude', p.latitude); set('longitude', p.longitude); set('accuracy_m', p.accuracy_m); }} errors={e} />
      <TextField label="Address" value={v.address} onChange={(x) => set('address', x)} error={e.address} maxLength={200} />
      <TextField label="Remarks" multiline value={v.remarks} onChange={(x) => set('remarks', x)} error={e.remarks} />
      {record ? <SwitchField label="Active" hint="Inactive locations keep their history but cannot be chosen." value={v.is_active} onChange={(x) => set('is_active', x)} /> : null}
    </FormDialog>
  );
}

export function FacilityForm({ record, location, onClose }: { record: Facility | null; location: Location | null; onClose: () => void }) {
  const { store } = useServices();
  const saved = useSaved();
  const form = useForm({ code: record?.code ?? '', name: record?.name ?? '', storage_type: record?.storage_type ?? 'cold_room', capacity_kg: record?.capacity_kg.toString() ?? '', latitude: location?.latitude.toString() ?? '', longitude: location?.longitude.toString() ?? '', accuracy_m: location?.accuracy_m ?? null, address: location?.address ?? '', remarks: record?.remarks ?? '', is_active: Boolean(record?.is_active ?? 1) }, (v) => ({
    code: /^[A-Za-z0-9-]{2,20}$/.test(v.code.trim()) ? undefined : 'Use 2 to 20 letters, numbers or dashes.',
    name: v.name.trim() ? undefined : 'Enter the facility name.',
    capacity_kg: (parseNumber(v.capacity_kg) ?? 0) > 0 ? undefined : 'Enter the capacity in kilograms, above 0.',
    ...pointErrors(v),
  }));
  const { values: v, errors: e, set } = form;
  const submit = async () => {
    const done = await form.submit(async (values) => {
      await saveFacility(store, { code: values.code.trim().toUpperCase(), name: values.name.trim(), storage_type: values.storage_type, capacity_kg: parseNumber(values.capacity_kg)!, is_active: values.is_active, remarks: values.remarks.trim() || null, latitude: parseNumber(values.latitude)!, longitude: parseNumber(values.longitude)!, address: values.address.trim() || null }, record);
      saved(record ? `${values.name.trim()} updated` : `${values.name.trim()} added`);
    });
    if (done) onClose();
  };
  return (
    <FormDialog title={record ? 'Edit storage facility' : 'New storage facility'} dirty={form.dirty} busy={form.busy} error={e.form} onClose={onClose} onSave={submit}>
      <FormRow>
        <TextField autoFocus={!record} label="Name" required value={v.name} onChange={(x) => set('name', x)} error={e.name} autoCapitalize="words" />
        <TextField label="Code" required value={v.code} onChange={(x) => set('code', x)} error={e.code} autoCapitalize="characters" maxLength={20} placeholder="CR-02" />
      </FormRow>
      <Choice label="Type" required options={OPTIONS.storageTypes} value={v.storage_type} onChange={(x) => set('storage_type', x)} error={e.storage_type} />
      <NumberField label="Capacity" required unit="kg" value={v.capacity_kg} onChange={(x) => set('capacity_kg', x)} error={e.capacity_kg} hint="Storing more than this needs an Administrator's reason." />
      <PositionField value={v} onChange={(p) => { set('latitude', p.latitude); set('longitude', p.longitude); set('accuracy_m', p.accuracy_m); }} errors={e} />
      <TextField label="Address" value={v.address} onChange={(x) => set('address', x)} error={e.address} maxLength={200} />
      <TextField label="Remarks" multiline value={v.remarks} onChange={(x) => set('remarks', x)} error={e.remarks} />
      {record ? <SwitchField label="Active" hint="Fish cannot be moved into an inactive facility." value={v.is_active} onChange={(x) => set('is_active', x)} /> : null}
    </FormDialog>
  );
}

const styles = StyleSheet.create({
  map: { height: 230, borderRadius: radius.md, borderWidth: 1, borderColor: color.lineStrong, overflow: 'hidden' },
});
