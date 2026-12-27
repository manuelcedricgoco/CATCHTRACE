import { ClipboardCheck, Plus, Thermometer } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { formatCelsius, formatCoordinates, formatKg, formatNumber, timeAgo } from '@/core/format';
import { label, OPTIONS } from '@/core/options';
import { can } from '@/core/permissions';
import type { Evaluation, Facility, Location } from '@/core/types';
import { FacilityForm, LocationForm } from '@/features/locations/LocationForm';
import { InspectionForm, TemperatureForm } from '@/features/monitoring/forms';
import { CardRow, Cell } from '@/features/records/Bits';
import { RecordList } from '@/features/records/ListPage';
import { RecordDialog } from '@/features/records/RecordDialog';
import { useRemoveRecord } from '@/features/records/useSave';
import { useUser } from '@/state/app';
import { useQuery, useSticky } from '@/state/hooks';
import { ActiveBadge, EvaluationBadge, SyncBadge, type Tone } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Meter } from '@/ui/Meter';
import { Page, Panel } from '@/ui/Page';
import { Segments } from '@/ui/Segments';
import { Text } from '@/ui/Text';

type FacilityRow = Facility & { address: string | null; latitude: number; longitude: number; load: number; celsius: number | null; evaluation: Evaluation | null; measured_at: string | null };
type LocationRow = Location & { load: number };

const loadTone = (share: number): Tone => (share > 1 ? 'danger' : share >= 0.9 ? 'warning' : 'teal');
const loadText = (f: FacilityRow) => `${formatKg(f.load)} of ${formatKg(f.capacity_kg)}${f.load > f.capacity_kg ? ', over capacity' : ''}`;

export default function Facilities() {
  const { role } = useUser();
  const write = can(role, 'facilities.write');
  const removeRecord = useRemoveRecord();
  const [tab, setTab] = useSticky<'storage' | 'other'>('facilities.tab', 'storage');
  const [form, setForm] = useState<{ facility: Facility | null } | { location: Location | null } | 'temperature' | 'inspection' | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const facilities = useQuery((db) => db.all<FacilityRow>(`SELECT f.*, l.address, l.latitude, l.longitude, COALESCE((SELECT SUM(p.quantity_kg) FROM batch_positions p WHERE p.location_uuid = f.location_uuid AND p.state = 'on_hand'), 0) AS load, t.celsius, t.evaluation, t.measured_at
    FROM storage_facilities f LEFT JOIN locations l ON l.uuid = f.location_uuid LEFT JOIN temperature_logs t ON t.uuid = (SELECT x.uuid FROM temperature_logs x WHERE x.facility_uuid = f.uuid AND x.measurement_point = 'storage_air' AND x.deleted_at IS NULL ORDER BY x.measured_at DESC LIMIT 1) WHERE f.deleted_at IS NULL ORDER BY f.name`));
  const locations = useQuery((db) => db.all<LocationRow>("SELECT l.*, COALESCE((SELECT SUM(p.quantity_kg) FROM batch_positions p WHERE p.location_uuid = l.uuid AND p.state = 'on_hand'), 0) AS load FROM locations l WHERE l.type <> 'storage' AND l.deleted_at IS NULL ORDER BY l.name"));
  const facility = facilities.data?.find((f) => f.uuid === open);
  const place = locations.data?.find((l) => l.uuid === open);
  const own = useQuery(async (db) => (facility ? ((await db.first<Location>('SELECT * FROM locations WHERE uuid = ?', [facility.location_uuid])) ?? null) : null), [facility?.uuid]).data ?? null;
  return (
    <Page
      title="Facilities and locations"
      subtitle="Where fish is caught, landed, stored and delivered."
      actions={tab === 'storage' ? (write ? <Button icon={Plus} label="Add facility" onPress={() => setForm({ facility: null })} /> : undefined) : <Button icon={Plus} label="Add location" onPress={() => setForm({ location: null })} />}
    >
      <Panel flush>
        <Segments value={tab} onChange={setTab} items={[{ value: 'storage', label: 'Storage facilities', count: facilities.data?.length }, { value: 'other', label: 'Other locations', count: locations.data?.length }]} />
        {tab === 'storage' ? (
          <RecordList<FacilityRow>
            key="facilities"
            name="facilities"
            query={facilities}
            searchHint="Search name, code or address"
            searchText={(f) => [f.name, f.code, f.address]}
            filters={[{ key: 'type', label: 'Type', options: OPTIONS.storageTypes, test: (f, v) => f.storage_type === v }]}
            columns={[
              { key: 'name', title: 'Facility', flex: 1.7, sort: (f) => f.name, cell: (f) => <Cell main={f.name} sub={`${f.code}, ${label(f.storage_type).toLowerCase()}`} extra={<SyncBadge status={f.sync_status} />} /> },
              { key: 'address', title: 'Address', flex: 1.5, sort: (f) => f.address, cell: (f) => f.address ?? '' },
              { key: 'load', title: 'In storage', flex: 1.8, sort: (f) => f.load / f.capacity_kg, cell: (f) => <View style={{ gap: 5 }}><Text variant="label">{loadText(f)}</Text><Meter share={f.load / f.capacity_kg} tone={loadTone(f.load / f.capacity_kg)} /></View> },
              { key: 'reading', title: 'Latest air reading', flex: 1.7, sort: (f) => f.celsius, cell: (f) => (f.celsius === null ? <Text variant="small" tone="muted">None yet</Text> : <View style={{ gap: 3 }}><Text variant="label">{formatCelsius(f.celsius)} <Text variant="small" tone="muted">{timeAgo(f.measured_at)}</Text></Text><EvaluationBadge evaluation={f.evaluation!} /></View>) },
              { key: 'active', title: 'Status', sort: (f) => f.is_active, cell: (f) => <ActiveBadge active={f.is_active} /> },
            ]}
            initialSort={{ key: 'name', descending: false }}
            card={(f) => <View style={{ gap: 8 }}><CardRow title={f.name} badge={<ActiveBadge active={f.is_active} />} lines={[`${f.code}, ${label(f.storage_type).toLowerCase()}`, loadText(f)]} /><Meter share={f.load / f.capacity_kg} tone={loadTone(f.load / f.capacity_kg)} />{f.celsius === null ? null : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text variant="label">{formatCelsius(f.celsius)}</Text><EvaluationBadge evaluation={f.evaluation!} /></View>}</View>}
            rowKey={(f) => f.uuid}
            rowLabel={(f) => `${f.name}, ${loadText(f)}`}
            onPress={(f) => setOpen(f.uuid)}
            empty={{ title: 'No storage facilities yet', message: 'An Administrator adds ice boxes, chillers, cold rooms and freezers.' }}
          />
        ) : (
          <RecordList<LocationRow>
            key="locations"
            name="locations"
            query={locations}
            searchHint="Search name or address"
            searchText={(l) => [l.name, l.address]}
            filters={[{ key: 'type', label: 'Type', options: OPTIONS.locationTypes.filter((t) => t.value !== 'storage'), test: (l, v) => l.type === v }]}
            columns={[
              { key: 'name', title: 'Location', flex: 1.7, sort: (l) => l.name, cell: (l) => <Cell main={l.name} extra={<SyncBadge status={l.sync_status} />} /> },
              { key: 'type', title: 'Type', flex: 1.2, sort: (l) => l.type, cell: (l) => label(l.type) },
              { key: 'address', title: 'Address', flex: 1.6, sort: (l) => l.address, cell: (l) => l.address ?? '' },
              { key: 'position', title: 'Coordinates', flex: 1.8, cell: (l) => <Text variant="small" tone="muted">{formatCoordinates(l.latitude, l.longitude)}</Text> },
              { key: 'active', title: 'Status', sort: (l) => l.is_active, cell: (l) => <ActiveBadge active={l.is_active} /> },
            ]}
            initialSort={{ key: 'name', descending: false }}
            card={(l) => <CardRow title={l.name} badge={<ActiveBadge active={l.is_active} />} lines={[label(l.type), l.address, formatCoordinates(l.latitude, l.longitude)]} foot={<SyncBadge status={l.sync_status} />} />}
            rowKey={(l) => l.uuid}
            rowLabel={(l) => l.name}
            onPress={(l) => setOpen(l.uuid)}
            empty={{ title: 'No locations yet', message: 'Add fishing areas, landing sites and delivery destinations.' }}
          />
        )}
      </Panel>
      {facility && !form ? (
        <RecordDialog
          title={facility.name}
          record={facility}
          badge={<><ActiveBadge active={facility.is_active} />{facility.evaluation ? <EvaluationBadge evaluation={facility.evaluation} /> : null}</>}
          items={[['Code', facility.code], ['Type', label(facility.storage_type)], ['Address', facility.address], ['Coordinates', formatCoordinates(facility.latitude, facility.longitude)], ['Latest air reading', facility.celsius === null ? null : `${formatCelsius(facility.celsius)}, ${timeAgo(facility.measured_at)}`], ['Remarks', facility.remarks]]}
          onClose={() => setOpen(null)}
          onEdit={write ? () => setForm({ facility }) : undefined}
          onDelete={can(role, 'records.delete') ? async () => { if (await removeRecord('storage_facilities', facility, facility.name, 'This only works when nothing was ever stored there. Otherwise make it inactive.')) setOpen(null); } : undefined}
        >
          <View style={{ gap: 6 }}>
            <Text variant="label">{loadText(facility)} in storage ({formatNumber((facility.load / facility.capacity_kg) * 100, 0)}%)</Text>
            <Meter height={8} share={facility.load / facility.capacity_kg} tone={loadTone(facility.load / facility.capacity_kg)} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button small kind="secondary" icon={Thermometer} label="Record temperature" onPress={() => setForm('temperature')} />
            {can(role, 'inspections.create') ? <Button small kind="secondary" icon={ClipboardCheck} label="Record inspection" onPress={() => setForm('inspection')} /> : null}
          </View>
        </RecordDialog>
      ) : null}
      {place && !form ? (
        <RecordDialog title={place.name} record={place} badge={<ActiveBadge active={place.is_active} />} items={[['Type', label(place.type)], ['Address', place.address], ['Coordinates', formatCoordinates(place.latitude, place.longitude)], ['Accuracy', place.accuracy_m === null ? null : `About ${formatNumber(place.accuracy_m, 0)} m`], ['Fish there now', formatKg(place.load)], ['Remarks', place.remarks]]} onClose={() => setOpen(null)} onEdit={can(role, 'locations.edit') ? () => setForm({ location: place }) : undefined} onDelete={can(role, 'records.delete') ? async () => { if (await removeRecord('locations', place, place.name, 'This only works when no batch, movement or delivery uses it. Otherwise make it inactive.')) setOpen(null); } : undefined} />
      ) : null}
      {form === 'temperature' && facility ? <TemperatureForm facility={facility.uuid} onClose={() => setForm(null)} /> : null}
      {form === 'inspection' && facility ? <InspectionForm facility={facility.uuid} onClose={() => setForm(null)} /> : null}
      {form && typeof form === 'object' && 'facility' in form && (!form.facility || own) ? <FacilityForm record={form.facility} location={form.facility ? own : null} onClose={() => setForm(null)} /> : null}
      {form && typeof form === 'object' && 'location' in form ? <LocationForm record={form.location} onClose={() => setForm(null)} /> : null}
    </Page>
  );
}
