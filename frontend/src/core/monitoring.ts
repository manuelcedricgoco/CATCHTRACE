import { newUuid } from './codes';
import type { Store } from './store';
import { RuleError, type Batch, type Evaluation, type Facility, type Threshold } from './types';

export interface PhotoInput { uri: string; mime_type: string; size_bytes: number }

/** The reference that applies. A species-specific one wins over the general one. */
export async function findThreshold(store: Store, batch: Batch | null, facility: Facility | null): Promise<Threshold | null> {
  const condition = batch ? batch.product_condition : facility?.storage_type === 'freezer' ? 'frozen' : 'fresh_chilled';
  return store.db.first<Threshold>('SELECT * FROM temperature_thresholds WHERE product_condition = ? AND is_active = 1 AND deleted_at IS NULL AND (species_uuid IS NULL OR species_uuid = ?) ORDER BY species_uuid IS NULL LIMIT 1', [condition, batch?.species_uuid ?? '']);
}

export function evaluate(celsius: number, t: Pick<Threshold, 'min_celsius' | 'max_celsius' | 'critical_celsius'> | null): Evaluation {
  if (!t) return 'no_reference';
  if (t.critical_celsius !== null && celsius > t.critical_celsius) return 'critical';
  if (celsius > t.max_celsius || (t.min_celsius !== null && celsius < t.min_celsius)) return 'warning';
  return 'within';
}

export interface TemperatureInput { batch_uuid: string | null; facility_uuid: string | null; celsius: number; measurement_point: string; method: string; instrument: string | null; measured_at: string; remarks: string | null }

export async function recordTemperature(store: Store, input: TemperatureInput): Promise<{ evaluation: Evaluation; threshold: Threshold | null }> {
  const uuid = newUuid();
  return store.db.write(async () => {
    const batch = await store.find<Batch>('catch_batches', input.batch_uuid);
    const facility = await store.find<Facility>('storage_facilities', input.facility_uuid);
    if (!batch && !facility) throw new RuleError('no_subject', 'Choose a batch, a storage facility or both.', 'batch_uuid');
    if (batch && input.measured_at < batch.caught_at) throw new RuleError('before_catch', 'The reading is earlier than the catch time.', 'measured_at');
    const threshold = await findThreshold(store, batch, facility);
    const evaluation = evaluate(input.celsius, threshold);
    // The server works the result out again from its own references.
    await store.insert('temperature_logs', uuid, { ...input, threshold_min: threshold?.min_celsius, threshold_max: threshold?.max_celsius, threshold_critical: threshold?.critical_celsius, evaluation });
    await store.enqueue({ entity: 'temperature_logs', action: 'create', uuid, label: `Temperature of ${batch?.batch_code ?? facility?.name}`, payload: { ...input } });
    return { evaluation, threshold };
  });
}

async function addPhotos(store: Store, subjectType: 'inspections' | 'handling_logs', subject: string, photos: PhotoInput[]): Promise<void> {
  for (const photo of photos) {
    const uuid = newUuid();
    await store.insert('attachments', uuid, { subject_type: subjectType, subject_uuid: subject, mime_type: photo.mime_type, size_bytes: photo.size_bytes, captured_at: store.now });
    await store.db.run('UPDATE attachments SET local_uri = ? WHERE uuid = ?', [photo.uri, uuid]);
  }
}

export interface HandlingInput { batch_uuid: string; activity: string; condition: string; handled_at: string; location_uuid: string | null; remarks: string | null }

export async function recordHandling(store: Store, input: HandlingInput, photos: PhotoInput[]): Promise<void> {
  const uuid = newUuid();
  await store.db.write(async () => {
    const batch = await store.get<Batch>('catch_batches', input.batch_uuid);
    if (input.handled_at < batch.caught_at) throw new RuleError('before_catch', 'The activity is earlier than the catch time.', 'handled_at');
    await store.insert('handling_logs', uuid, { ...input });
    await store.enqueue({ entity: 'handling_logs', action: 'create', uuid, label: `Handling of ${batch.batch_code}`, payload: { ...input } });
    await addPhotos(store, 'handling_logs', uuid, photos);
  });
}

export interface InspectionInput { batch_uuid: string | null; facility_uuid: string | null; inspected_at: string; grade: string; odor: string | null; eyes: string | null; gills: string | null; texture: string | null; latitude: number | null; longitude: number | null; remarks: string | null }

export async function recordInspection(store: Store, input: InspectionInput, photos: PhotoInput[]): Promise<void> {
  const uuid = newUuid();
  await store.db.write(async () => {
    const batch = await store.find<Batch>('catch_batches', input.batch_uuid);
    const facility = await store.find<Facility>('storage_facilities', input.facility_uuid);
    if (!batch && !facility) throw new RuleError('no_subject', 'Choose the batch or facility you inspected.', 'batch_uuid');
    if (batch && input.inspected_at < batch.caught_at) throw new RuleError('before_catch', 'The inspection is earlier than the catch time.', 'inspected_at');
    await store.insert('inspections', uuid, { ...input });
    await store.enqueue({ entity: 'inspections', action: 'create', uuid, label: `Inspection of ${batch?.batch_code ?? facility?.name}`, payload: { ...input } });
    await addPhotos(store, 'inspections', uuid, photos);
  });
}

export interface FacilityInput { code: string; name: string; storage_type: string; capacity_kg: number; is_active: boolean; remarks: string | null; latitude: number; longitude: number; address: string | null }

/** A facility and its map location are entered together but stored as two linked records. */
export async function saveFacility(store: Store, input: FacilityInput, existing: Facility | null): Promise<void> {
  const { latitude, longitude, address, ...facility } = input;
  const place = { name: input.name, type: 'storage', latitude, longitude, address };
  await store.db.write(async () => {
    if (existing) {
      await store.applyUpdate('locations', existing.location_uuid, place, `Location ${input.name}`);
      await store.applyUpdate('storage_facilities', existing.uuid, facility, `Facility ${input.name}`);
      return;
    }
    const [location, uuid] = [newUuid(), newUuid()];
    await store.insert('locations', location, place);
    await store.enqueue({ entity: 'locations', action: 'create', uuid: location, label: `Location ${input.name}`, payload: place });
    await store.insert('storage_facilities', uuid, { ...facility, location_uuid: location });
    await store.enqueue({ entity: 'storage_facilities', action: 'create', uuid, label: `Facility ${input.name}`, payload: { ...facility, location_uuid: location } });
  });
}
