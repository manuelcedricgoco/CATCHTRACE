import { Camera, ImagePlus, X } from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Image, View } from 'react-native';
import { formatCelsius, toIso } from '@/core/format';
import { type PhotoInput, recordHandling, recordInspection, recordTemperature } from '@/core/monitoring';
import { label, OPTIONS } from '@/core/options';
import { keepPhoto } from '@/platform/files';
import { currentPosition } from '@/platform/location';
import { useServices } from '@/state/app';
import { errorText, useForm } from '@/state/hooks';
import { Button, IconButton } from '@/ui/Button';
import { DateField } from '@/ui/DateField';
import { useFeedback } from '@/ui/Feedback';
import { Choice, Field, FormRow, NumberField, parseNumber, SwitchField, TextField } from '@/ui/Field';
import { Select } from '@/ui/Select';
import { Text } from '@/ui/Text';
import { color, isWeb, radius } from '@/ui/theme';
import { useBatches, useFacilities, useLocations } from '../options';
import { FormDialog } from '../records/FormDialog';
import { useSaved } from '../records/useSave';

interface Subject { batch?: string; facility?: string; onClose: () => void }

export function TemperatureForm({ batch, facility, onClose }: Subject) {
  const { store } = useServices();
  const { toast } = useFeedback();
  const saved = useSaved();
  const batches = useBatches();
  const facilities = useFacilities(facility);
  const [now] = useState(() => toIso(new Date()));
  const form = useForm({ batch_uuid: batch ?? (null as string | null), facility_uuid: facility ?? (null as string | null), celsius: '', measurement_point: facility ? 'storage_air' : 'product_core', method: 'manual', instrument: '', measured_at: now as string | null, remarks: '' }, (v) => {
    const c = parseNumber(v.celsius);
    return {
      batch_uuid: v.batch_uuid || v.facility_uuid ? undefined : 'Choose a batch, a facility or both.',
      celsius: c === null || c < -60 || c > 60 ? 'Enter the reading in °C, from -60 to 60.' : undefined,
      measured_at: v.measured_at ? undefined : 'Enter when it was measured.',
    };
  });
  const { values: v, errors: e, set } = form;
  const submit = async () => {
    const done = await form.submit(async (values) => {
      const { evaluation, threshold } = await recordTemperature(store, { ...values, celsius: parseNumber(values.celsius)!, instrument: values.instrument.trim() || null, measured_at: values.measured_at!, remarks: values.remarks.trim() || null });
      const text = formatCelsius(parseNumber(values.celsius));
      if (evaluation === 'warning' || evaluation === 'critical') toast('warning', `${text} is outside the reference`, `The configured maximum is ${formatCelsius(threshold!.max_celsius)}. Check the ice and the storage now.`);
      else saved(`${text} recorded`);
    });
    if (done) onClose();
  };
  return (
    <FormDialog title="Record a temperature" description="Enter only what a thermometer or sensor showed." dirty={form.dirty} busy={form.busy} error={e.form} onClose={onClose} onSave={submit} saveLabel="Record">
      {batch ? null : <Select label="Batch" options={batches} value={v.batch_uuid} onChange={(x) => set('batch_uuid', x)} error={e.batch_uuid} />}
      {facility ? null : <Select label="Storage facility" options={facilities} value={v.facility_uuid} onChange={(x) => set('facility_uuid', x)} error={e.facility_uuid} hint={batch ? 'Where the batch was when measured, if in storage.' : undefined} />}
      <FormRow>
        <NumberField label="Temperature" required negative unit="°C" value={v.celsius} onChange={(x) => set('celsius', x)} error={e.celsius} autoFocus={isWeb} />
        <DateField label="Measured on" required mode="datetime" value={v.measured_at} max={now} onChange={(x) => set('measured_at', x)} error={e.measured_at} />
      </FormRow>
      <Choice label="Measured" required options={OPTIONS.measurementPoints} value={v.measurement_point} onChange={(x) => set('measurement_point', x)} error={e.measurement_point} />
      <Choice label="Method" required options={OPTIONS.methods} value={v.method} onChange={(x) => set('method', x)} error={e.method} />
      <TextField label="Instrument" value={v.instrument} onChange={(x) => set('instrument', x)} error={e.instrument} placeholder="Probe thermometer" />
      <TextField label="Remarks" multiline value={v.remarks} onChange={(x) => set('remarks', x)} error={e.remarks} />
    </FormDialog>
  );
}

const MAX_PHOTOS = 5;

function PhotoField({ photos, onChange }: { photos: PhotoInput[]; onChange: (photos: PhotoInput[]) => void }) {
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const add = async (source: 'camera' | 'library') => {
    try {
      if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error('Camera access was not allowed. You can choose an existing photo instead.');
      const result = source === 'camera' ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: true, selectionLimit: MAX_PHOTOS - photos.length });
      if (result.canceled) return;
      setBusy(true);
      const kept = [];
      for (const asset of result.assets.slice(0, MAX_PHOTOS - photos.length)) kept.push(await keepPhoto(asset.uri, asset.width, asset.height));
      onChange([...photos, ...kept]);
    } catch (error) {
      toast('error', 'The photo was not added', errorText(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Field label="Photos" hint={`Up to ${MAX_PHOTOS}. They upload when you are online.`}>
      {photos.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {photos.map((photo, i) => (
            <View key={photo.uri}>
              <Image source={{ uri: photo.uri }} accessibilityLabel={`Photo ${i + 1}`} style={{ width: 84, height: 84, borderRadius: radius.md, backgroundColor: color.hover }} />
              <IconButton icon={X} label={`Remove photo ${i + 1}`} size={14} tint="#FFFFFF" hover={color.red} onPress={() => onChange(photos.filter((p) => p !== photo))} style={{ position: 'absolute', top: 4, right: 4, width: 26, height: 26, backgroundColor: 'rgba(7,31,56,.75)' }} />
            </View>
          ))}
        </View>
      ) : null}
      {photos.length < MAX_PHOTOS ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {isWeb ? null : <Button small kind="secondary" icon={Camera} label="Take photo" busy={busy} onPress={() => add('camera')} />}
          <Button small kind="secondary" icon={ImagePlus} label="Choose photos" busy={busy} onPress={() => add('library')} />
        </View>
      ) : null}
    </Field>
  );
}

export function HandlingForm({ batch, onClose }: Subject) {
  const { store } = useServices();
  const saved = useSaved();
  const batches = useBatches();
  const places = useLocations(['landing_site', 'storage']);
  const [now] = useState(() => toIso(new Date()));
  const [photos, setPhotos] = useState<PhotoInput[]>([]);
  const form = useForm({ batch_uuid: batch ?? (null as string | null), activity: 'icing' as string | null, condition: 'satisfactory', handled_at: now as string | null, location_uuid: null as string | null, remarks: '' }, (v) => ({
    batch_uuid: v.batch_uuid ? undefined : 'Choose the batch.',
    activity: v.activity ? undefined : 'Choose what was done.',
    handled_at: v.handled_at ? undefined : 'Enter when it was done.',
    remarks: v.condition === 'needs_attention' && !v.remarks.trim() ? 'Describe what needs attention.' : undefined,
  }));
  const { values: v, errors: e, set } = form;
  const submit = async () => {
    const done = await form.submit(async (values) => {
      await recordHandling(store, { batch_uuid: values.batch_uuid!, activity: values.activity!, condition: values.condition, handled_at: values.handled_at!, location_uuid: values.location_uuid, remarks: values.remarks.trim() || null }, photos);
      saved(`${label(values.activity)} recorded`);
    });
    if (done) onClose();
  };
  return (
    <FormDialog title="Record handling" dirty={form.dirty || photos.length > 0} busy={form.busy} error={e.form} onClose={onClose} onSave={submit} saveLabel="Record">
      {batch ? null : <Select label="Batch" required options={batches} value={v.batch_uuid} onChange={(x) => set('batch_uuid', x)} error={e.batch_uuid} />}
      <FormRow>
        <Select label="Activity" required options={OPTIONS.activities} value={v.activity} onChange={(x) => set('activity', x)} error={e.activity} />
        <DateField label="Done on" required mode="datetime" value={v.handled_at} max={now} onChange={(x) => set('handled_at', x)} error={e.handled_at} />
      </FormRow>
      <Choice label="Condition" required options={OPTIONS.handlingConditions} value={v.condition} onChange={(x) => set('condition', x)} error={e.condition} />
      <Select label="Location" options={places} value={v.location_uuid} onChange={(x) => set('location_uuid', x)} error={e.location_uuid} />
      <TextField label="Remarks" required={v.condition === 'needs_attention'} multiline value={v.remarks} onChange={(x) => set('remarks', x)} error={e.remarks} />
      <PhotoField photos={photos} onChange={setPhotos} />
    </FormDialog>
  );
}

export function InspectionForm({ batch, facility, onClose }: Subject) {
  const { store } = useServices();
  const saved = useSaved();
  const batches = useBatches();
  const facilities = useFacilities(facility);
  const [now] = useState(() => toIso(new Date()));
  const [photos, setPhotos] = useState<PhotoInput[]>([]);
  const [locate, setLocate] = useState(false);
  const form = useForm({ batch_uuid: batch ?? (null as string | null), facility_uuid: facility ?? (null as string | null), inspected_at: now as string | null, grade: null as string | null, odor: null as string | null, eyes: null as string | null, gills: null as string | null, texture: null as string | null, remarks: '' }, (v) => ({
    batch_uuid: v.batch_uuid || v.facility_uuid ? undefined : 'Choose the batch or facility you inspected.',
    inspected_at: v.inspected_at ? undefined : 'Enter when you inspected it.',
    grade: v.grade ? undefined : 'Choose the overall result.',
    remarks: (v.grade === 'poor' || v.grade === 'rejected') && !v.remarks.trim() ? 'Describe what you found.' : undefined,
  }));
  const { values: v, errors: e, set } = form;
  const submit = async () => {
    const done = await form.submit(async (values) => {
      const fix = locate ? await currentPosition() : null;
      const onFish = values.batch_uuid !== null;
      await recordInspection(store, { batch_uuid: values.batch_uuid, facility_uuid: values.facility_uuid, inspected_at: values.inspected_at!, grade: values.grade!, odor: onFish ? values.odor : null, eyes: onFish ? values.eyes : null, gills: onFish ? values.gills : null, texture: onFish ? values.texture : null, latitude: fix?.latitude ?? null, longitude: fix?.longitude ?? null, remarks: values.remarks.trim() || null }, photos);
      saved('Inspection recorded');
    });
    if (done) onClose();
  };
  return (
    <FormDialog title="Record an inspection" dirty={form.dirty || photos.length > 0} busy={form.busy} error={e.form} onClose={onClose} onSave={submit} saveLabel="Record">
      {batch ? null : <Select label="Batch" options={batches} value={v.batch_uuid} onChange={(x) => set('batch_uuid', x)} error={e.batch_uuid} />}
      {facility || batch ? null : <Select label="Storage facility" options={facilities} value={v.facility_uuid} onChange={(x) => set('facility_uuid', x)} error={e.facility_uuid} />}
      <DateField label="Inspected on" required mode="datetime" value={v.inspected_at} max={now} onChange={(x) => set('inspected_at', x)} error={e.inspected_at} />
      <Choice label="Overall result" required options={OPTIONS.grades} value={v.grade} onChange={(x) => set('grade', x)} error={e.grade} />
      {v.batch_uuid ? (
        <>
          <Choice label="Odor" options={OPTIONS.sensory} value={v.odor} onChange={(x) => set('odor', x)} />
          <Choice label="Eyes" options={OPTIONS.sensory} value={v.eyes} onChange={(x) => set('eyes', x)} />
          <Choice label="Gills" options={OPTIONS.sensory} value={v.gills} onChange={(x) => set('gills', x)} />
          <Choice label="Texture" options={OPTIONS.sensory} value={v.texture} onChange={(x) => set('texture', x)} />
          <Text variant="small" tone="muted">Leave out anything you did not check. For gutted or frozen fish, some signs cannot be judged.</Text>
        </>
      ) : null}
      <TextField label="Remarks" required={v.grade === 'poor' || v.grade === 'rejected'} multiline value={v.remarks} onChange={(x) => set('remarks', x)} error={e.remarks} />
      <PhotoField photos={photos} onChange={setPhotos} />
      <SwitchField label="Add my location" hint="Stores where this inspection was made." value={locate} onChange={setLocate} />
    </FormDialog>
  );
}
