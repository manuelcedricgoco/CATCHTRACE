import { useRouter } from 'expo-router';
import { MapPinned, OctagonAlert, WifiOff, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { formatCoordinates, formatKg, round3 } from '@/core/format';
import { label, OPTIONS } from '@/core/options';
import type { Location, RiskLevel } from '@/core/types';
import { LATEST_RISK } from '@/features/batches/queries';
import { LeafletMap } from '@/features/map/LeafletMap';
import { TYPE_COLOR } from '@/features/map/types';
import { useQuery, useSticky } from '@/state/hooks';
import { RiskBadge } from '@/ui/Badge';
import { IconButton, type PressState } from '@/ui/Button';
import { SearchField } from '@/ui/Field';
import { EmptyState, Notice, Page, Panel, Skeleton } from '@/ui/Page';
import { Select } from '@/ui/Select';
import { Text } from '@/ui/Text';
import { color, radius, space, useLayout } from '@/ui/theme';

interface Stock { location_uuid: string; state: string; quantity_kg: number; uuid: string; batch_code: string; species: string | null; risk_level: RiskLevel | null }
interface Place extends Location { stock: Stock[]; kg: number }

const SHOW = [{ value: 'stock', label: 'With fish now' }, { value: 'high', label: 'With high-risk fish' }, { value: 'moderate', label: 'With moderate-risk fish' }];

export default function MapScreen() {
  const { wide, height } = useLayout();
  const router = useRouter();
  const [term, setTerm] = useSticky('map.search', '');
  const [type, setType] = useSticky<string | null>('map.type', null);
  const [show, setShow] = useSticky<string | null>('map.show', null);
  const [selected, setSelected] = useSticky<string | null>('map.selected', null);
  const [tiles, setTiles] = useState(true);
  const { data } = useQuery(async (db) => {
    const [places, stock] = await Promise.all([
      db.all<Location>('SELECT * FROM locations WHERE deleted_at IS NULL AND is_active = 1 ORDER BY name'),
      db.all<Stock>(`SELECT p.location_uuid, p.state, p.quantity_kg, b.uuid, b.batch_code, COALESCE(s.local_name, s.common_name) AS species, k.risk_level FROM batch_positions p JOIN catch_batches b ON b.uuid = p.batch_uuid AND b.deleted_at IS NULL
        LEFT JOIN fish_species s ON s.uuid = b.species_uuid LEFT JOIN risk_predictions k ON k.uuid = ${LATEST_RISK} WHERE p.state = 'on_hand' ORDER BY p.quantity_kg DESC`),
    ]);
    return places.map((l): Place => {
      const here = stock.filter((s) => s.location_uuid === l.uuid);
      return { ...l, stock: here, kg: round3(here.reduce((sum, s) => sum + s.quantity_kg, 0)) };
    });
  });
  const words = term.trim().toLowerCase();
  const places = (data ?? []).filter((p) =>
    (!words || [p.name, p.address, ...p.stock.map((s) => `${s.batch_code} ${s.species}`)].join(' ').toLowerCase().includes(words)) &&
    (!type || p.type === type) &&
    (!show || (show === 'stock' ? p.kg > 0 : p.stock.some((s) => s.risk_level === show))));
  const open = places.find((p) => p.uuid === selected);
  const mapHeight = wide ? Math.max(460, height - 250) : 360;

  const list = (
    <ScrollView style={{ maxHeight: wide ? mapHeight : undefined }} nestedScrollEnabled>
      {places.length === 0 ? <EmptyState icon={MapPinned} title="No location matches" message="Try other words or remove a filter." /> : null}
      {places.map((p, i) => (
        <Pressable key={p.uuid} accessibilityRole="button" accessibilityLabel={`${p.name}, ${label(p.type)}`} onPress={() => setSelected(p.uuid)} style={(state) => [styles.row, i > 0 && styles.divided, (state as PressState).hovered && { backgroundColor: color.sunken }]}>
          <View style={[styles.swatch, { backgroundColor: TYPE_COLOR[p.type] }]} />
          <View style={{ flex: 1 }}><Text variant="label" numberOfLines={1}>{p.name}</Text><Text variant="small" tone="muted">{label(p.type)}</Text></View>
          {p.stock.some((s) => s.risk_level === 'high') ? <OctagonAlert size={16} color={color.red} accessibilityLabel="High-risk fish here" /> : null}
          {p.kg ? <Text variant="smallStrong">{formatKg(p.kg)}</Text> : null}
        </Pressable>
      ))}
    </ScrollView>
  );

  return (
    <Page title="Map" subtitle="Locations and where fish is right now.">
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: space.sm }}>
        <View style={{ flex: wide ? 1.4 : undefined }}><SearchField value={term} onChange={setTerm} placeholder="Search place, batch or species" /></View>
        <View style={{ flex: wide ? 1.4 : undefined, flexDirection: 'row', gap: space.sm }}>
          <View style={{ flex: 1 }}><Select bare label="Type" placeholder="All types" options={OPTIONS.locationTypes} value={type} onChange={setType} /></View>
          <View style={{ flex: 1 }}><Select bare label="Show" placeholder="All places" options={SHOW} value={show} onChange={setShow} /></View>
        </View>
      </View>
      {tiles ? null : <Notice icon={WifiOff} tone="neutral">The background map is not available here offline. Areas you opened before while online stay available. Markers and coordinates come from this device and are complete.</Notice>}
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: space.lg, alignItems: 'flex-start' }}>
        <View style={[styles.map, { height: mapHeight }, wide ? { flex: 1 } : { width: '100%' }]}>
          <LeafletMap
            markers={places.map((p) => ({ id: p.uuid, latitude: p.latitude, longitude: p.longitude, type: p.type, label: p.name, tag: p.kg ? formatKg(p.kg) : undefined, alert: p.stock.some((s) => s.risk_level === 'high') }))}
            selected={selected}
            onSelect={setSelected}
            onTiles={setTiles}
          />
        </View>
        <Panel flush style={{ width: wide ? 330 : '100%' }}>
          {!data ? <Skeleton /> : open ? (
            <View style={{ padding: space.lg, gap: space.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                <View style={{ flex: 1 }}><Text variant="heading">{open.name}</Text><Text variant="small" tone="muted">{label(open.type)}</Text></View>
                <IconButton icon={X} label="Back to all locations" onPress={() => setSelected(null)} style={{ marginTop: -8, marginRight: -8 }} />
              </View>
              {open.address ? <Text variant="small">{open.address}</Text> : null}
              <Text variant="small" tone="muted">{formatCoordinates(open.latitude, open.longitude)}</Text>
              <Text variant="label">{open.kg ? `${formatKg(open.kg)} here now` : 'No fish here now'}</Text>
              {open.stock.slice(0, 12).map((s) => (
                <Pressable key={s.uuid} accessibilityRole="link" accessibilityLabel={`Open batch ${s.batch_code}`} onPress={() => router.push({ pathname: '/batches/[uuid]', params: { uuid: s.uuid } })} style={(state) => [styles.batch, (state as PressState).hovered && { backgroundColor: color.hover }]}>
                  <View style={{ flexDirection: 'row', gap: 8 }}><Text variant="code" style={{ flex: 1 }}>{s.batch_code}</Text><Text variant="smallStrong">{formatKg(s.quantity_kg)}</Text></View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text variant="small" tone="muted" style={{ flex: 1 }}>{s.species}</Text><RiskBadge level={s.risk_level} /></View>
                </Pressable>
              ))}
              {open.stock.length > 12 ? <Text variant="small" tone="muted">And {open.stock.length - 12} more.</Text> : null}
            </View>
          ) : list}
        </Panel>
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  map: { borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, paddingHorizontal: space.lg, paddingVertical: 8 },
  divided: { borderTopWidth: 1, borderTopColor: color.line },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  batch: { gap: 4, padding: 10, borderRadius: radius.md, borderWidth: 1, borderColor: color.line },
});
