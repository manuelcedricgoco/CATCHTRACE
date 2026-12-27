import { Info, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { formatCelsius } from '@/core/format';
import { label, OPTIONS } from '@/core/options';
import { can } from '@/core/permissions';
import type { Species, Threshold } from '@/core/types';
import { CardRow, Cell } from '@/features/records/Bits';
import { SpeciesForm, ThresholdForm } from '@/features/records/forms';
import { RecordList } from '@/features/records/ListPage';
import { RecordDialog } from '@/features/records/RecordDialog';
import { useRemoveRecord } from '@/features/records/useSave';
import { useUser } from '@/state/app';
import { useQuery, useSticky } from '@/state/hooks';
import { ActiveBadge, Badge, SyncBadge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Notice, Page, Panel } from '@/ui/Page';
import { Segments } from '@/ui/Segments';
import { Text } from '@/ui/Text';
import { space } from '@/ui/theme';

type SpeciesRow = Species & { batches: number };
type ThresholdRow = Threshold & { species: string | null };

export default function SpeciesScreen() {
  const { role } = useUser();
  const write = can(role, 'species.write');
  const removeRecord = useRemoveRecord();
  const [tab, setTab] = useSticky<'species' | 'thresholds'>('species.tab', 'species');
  const [form, setForm] = useState<{ species: Species | null } | { threshold: Threshold | null } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const species = useQuery((db) => db.all<SpeciesRow>('SELECT s.*, COUNT(b.uuid) AS batches FROM fish_species s LEFT JOIN catch_batches b ON b.species_uuid = s.uuid AND b.deleted_at IS NULL WHERE s.deleted_at IS NULL GROUP BY s.uuid ORDER BY s.common_name'));
  const thresholds = useQuery((db) => db.all<ThresholdRow>('SELECT t.*, COALESCE(s.local_name, s.common_name) AS species FROM temperature_thresholds t LEFT JOIN fish_species s ON s.uuid = t.species_uuid WHERE t.deleted_at IS NULL ORDER BY s.common_name'));
  const fish = species.data?.find((s) => s.uuid === open);
  const limit = thresholds.data?.find((t) => t.uuid === open);
  const range = (t: Threshold) => (t.min_celsius === null ? `Up to ${formatCelsius(t.max_celsius)}` : `${formatCelsius(t.min_celsius)} to ${formatCelsius(t.max_celsius)}`);
  return (
    <Page
      title="Species and references"
      subtitle="Fish that can be registered, and the temperatures they are checked against."
      actions={write ? (tab === 'species' ? <Button icon={Plus} label="Add species" onPress={() => setForm({ species: null })} /> : <Button icon={Plus} label="Add reference" onPress={() => setForm({ threshold: null })} />) : undefined}
    >
      <Panel flush>
        <Segments value={tab} onChange={setTab} items={[{ value: 'species', label: 'Species', count: species.data?.length }, { value: 'thresholds', label: 'Temperature references', count: thresholds.data?.length }]} />
        {tab === 'species' ? (
          <RecordList<SpeciesRow>
            key="species"
            name="species"
            query={species}
            searchHint="Search by any name"
            searchText={(s) => [s.common_name, s.local_name, s.scientific_name]}
            filters={[{ key: 'histamine', label: 'Histamine', options: [{ value: '1', label: 'Can form histamine' }, { value: '0', label: 'Not listed' }], test: (s, v) => String(Number(Boolean(s.histamine_forming))) === v }]}
            columns={[
              { key: 'name', title: 'Species', flex: 1.6, sort: (s) => s.local_name ?? s.common_name, cell: (s) => <Cell main={s.local_name ?? s.common_name} sub={s.local_name ? s.common_name : null} extra={<SyncBadge status={s.sync_status} />} /> },
              { key: 'scientific', title: 'Scientific name', flex: 1.6, sort: (s) => s.scientific_name, cell: (s) => <Text variant="label" style={{ fontStyle: 'italic' }}>{s.scientific_name}</Text> },
              { key: 'histamine', title: 'Histamine', flex: 1.4, sort: (s) => s.histamine_forming, cell: (s) => (s.histamine_forming ? <Badge tone="warning" text="Can form histamine" /> : '') },
              { key: 'life', title: 'Shelf life on ice', align: 'right', flex: 1.2, sort: (s) => s.ice_shelf_life_days, cell: (s) => (s.ice_shelf_life_days ? `${s.ice_shelf_life_days} days` : 'Default') },
              { key: 'batches', title: 'Batches', align: 'right', sort: (s) => s.batches, cell: (s) => s.batches },
              { key: 'active', title: 'Status', sort: (s) => s.is_active, cell: (s) => <ActiveBadge active={s.is_active} /> },
            ]}
            initialSort={{ key: 'name', descending: false }}
            card={(s) => <CardRow title={s.local_name ?? s.common_name} badge={<ActiveBadge active={s.is_active} />} lines={[s.common_name, s.scientific_name, `${s.batches} ${s.batches === 1 ? 'batch' : 'batches'}`]} foot={<>{s.histamine_forming ? <Badge tone="warning" text="Can form histamine" /> : null}<SyncBadge status={s.sync_status} /></>} />}
            rowKey={(s) => s.uuid}
            rowLabel={(s) => s.common_name}
            onPress={(s) => setOpen(s.uuid)}
            empty={{ title: 'No species yet', message: 'An Administrator adds the species that are landed here.' }}
          />
        ) : (
          <>
            <Panel style={{ borderWidth: 0 }}><Notice icon={Info}>Each reference states its source. The most specific one applies: a species reference first, then the general one for the same condition.</Notice></Panel>
            <RecordList<ThresholdRow>
              key="thresholds"
              name="thresholds"
              query={thresholds}
              searchHint="Search species or source"
              searchText={(t) => [t.species ?? 'All species', t.source_reference]}
              filters={[{ key: 'condition', label: 'Condition', options: OPTIONS.conditions, test: (t, v) => t.product_condition === v }]}
              columns={[
                { key: 'species', title: 'Applies to', flex: 1.2, sort: (t) => t.species, cell: (t) => <Cell main={t.species ?? 'All species'} extra={<SyncBadge status={t.sync_status} />} /> },
                { key: 'condition', title: 'Condition', sort: (t) => t.product_condition, cell: (t) => label(t.product_condition) },
                { key: 'range', title: 'Reference range', flex: 1.2, cell: range },
                { key: 'critical', title: 'Critical above', align: 'right', sort: (t) => t.critical_celsius, cell: (t) => formatCelsius(t.critical_celsius) },
                { key: 'source', title: 'Source', flex: 2.4, cell: (t) => <Text variant="small" numberOfLines={2}>{t.source_reference}</Text> },
                { key: 'active', title: 'Status', sort: (t) => t.is_active, cell: (t) => <ActiveBadge active={t.is_active} /> },
              ]}
              card={(t) => <CardRow title={t.species ?? 'All species'} badge={<ActiveBadge active={t.is_active} />} lines={[`${label(t.product_condition)}: ${range(t)}`, t.critical_celsius !== null && `Critical above ${formatCelsius(t.critical_celsius)}`, t.source_reference]} foot={<SyncBadge status={t.sync_status} />} />}
              rowKey={(t) => t.uuid}
              rowLabel={(t) => `Reference for ${t.species ?? 'all species'}`}
              onPress={(t) => setOpen(t.uuid)}
              empty={{ title: 'No references yet', message: 'Without a reference, readings are stored but not judged.' }}
            />
          </>
        )}
      </Panel>
      {fish && !form ? (
        <RecordDialog title={fish.local_name ?? fish.common_name} record={fish} badge={<><ActiveBadge active={fish.is_active} />{fish.histamine_forming ? <Badge tone="warning" text="Can form histamine" /> : null}</>} items={[['Common name', fish.common_name], ['Scientific name', fish.scientific_name], ['Shelf life on ice', fish.ice_shelf_life_days ? `${fish.ice_shelf_life_days} days` : 'Default from settings'], ['Batches', fish.batches]]} onClose={() => setOpen(null)} onEdit={write ? () => setForm({ species: fish }) : undefined} onDelete={can(role, 'records.delete') ? async () => { if (await removeRecord('fish_species', fish, fish.common_name, 'This only works when no batch uses the species. Otherwise make it inactive.')) setOpen(null); } : undefined}>
          {fish.description ? <Text style={{ paddingTop: space.xs }}>{fish.description}</Text> : null}
        </RecordDialog>
      ) : null}
      {limit && !form ? (
        <RecordDialog title={`Reference for ${limit.species ?? 'all species'}`} record={limit} badge={<ActiveBadge active={limit.is_active} />} items={[['Condition', label(limit.product_condition)], ['Reference range', range(limit)], ['Critical above', formatCelsius(limit.critical_celsius) || null], ['Source', limit.source_reference]]} onClose={() => setOpen(null)} onEdit={write ? () => setForm({ threshold: limit }) : undefined} onDelete={can(role, 'records.delete') ? async () => { if (await removeRecord('temperature_thresholds', limit, `Reference for ${limit.species ?? 'all species'}`, 'New readings are no longer checked against it. Earlier readings keep their result.')) setOpen(null); } : undefined} />
      ) : null}
      {form && 'species' in form ? <SpeciesForm record={form.species} onClose={() => setForm(null)} /> : null}
      {form && 'threshold' in form ? <ThresholdForm record={form.threshold} onClose={() => setForm(null)} /> : null}
    </Page>
  );
}
