import { formatKg } from '@/core/format';
import { label } from '@/core/options';
import type { LocationType } from '@/core/types';
import { useQuery } from '@/state/hooks';
import type { Option } from '@/ui/Select';

/** Choices for dropdowns. Inactive records are left out, except the one already chosen. */
const active = (current: string | null | undefined) => ({ where: '(is_active = 1 OR uuid = ?) AND deleted_at IS NULL', params: [current ?? ''] });

export function useOperators(current?: string | null): Option[] | undefined {
  return useQuery((db) => db.all<{ uuid: string; name: string; operator_type: string }>(`SELECT uuid, name, operator_type FROM operators WHERE ${active(current).where} ORDER BY name COLLATE NOCASE`, active(current).params), [current]).data?.map((o) => ({ value: o.uuid, label: o.name, detail: label(o.operator_type) }));
}

export function useVessels(operator: string | null, current?: string | null): Option[] | undefined {
  return useQuery((db) => db.all<{ uuid: string; name: string; registration_number: string | null }>(`SELECT uuid, name, registration_number FROM vessels WHERE operator_uuid = ? AND ${active(current).where} ORDER BY name COLLATE NOCASE`, [operator ?? '', ...active(current).params]), [operator, current]).data?.map((v) => ({ value: v.uuid, label: v.name, detail: v.registration_number ?? undefined }));
}

export function useSpecies(current?: string | null): Option[] | undefined {
  return useQuery((db) => db.all<{ uuid: string; common_name: string; local_name: string | null; scientific_name: string }>(`SELECT uuid, common_name, local_name, scientific_name FROM fish_species WHERE ${active(current).where} ORDER BY COALESCE(local_name, common_name) COLLATE NOCASE`, active(current).params), [current]).data?.map((s) => ({ value: s.uuid, label: s.local_name ? `${s.local_name} (${s.common_name})` : s.common_name, detail: s.scientific_name }));
}

export function useLocations(types: LocationType[], current?: string | null): Option[] | undefined {
  return useQuery((db) => db.all<{ uuid: string; name: string; type: string; address: string | null }>(`SELECT uuid, name, type, address FROM locations WHERE type IN (${types.map(() => '?').join(',')}) AND ${active(current).where} ORDER BY name COLLATE NOCASE`, [...types, ...active(current).params]), [types, current]).data?.map((l) => ({ value: l.uuid, label: l.name, detail: types.length > 1 ? label(l.type) : (l.address ?? undefined) }));
}

export function useFacilities(current?: string | null): Option[] | undefined {
  return useQuery((db) => db.all<{ uuid: string; name: string; code: string; storage_type: string }>(`SELECT uuid, name, code, storage_type FROM storage_facilities WHERE ${active(current).where} ORDER BY name COLLATE NOCASE`, active(current).params), [current]).data?.map((f) => ({ value: f.uuid, label: f.name, detail: `${f.code} · ${label(f.storage_type)}` }));
}

/** Batches, newest first. By default only those that still have fish somewhere. */
export function useBatches(all = false): Option[] | undefined {
  return useQuery((db) => db.all<{ uuid: string; batch_code: string; species: string | null; quantity_kg: number }>(`SELECT b.uuid, b.batch_code, COALESCE(s.local_name, s.common_name) AS species, b.quantity_kg FROM catch_batches b LEFT JOIN fish_species s ON s.uuid = b.species_uuid WHERE b.deleted_at IS NULL ${all ? '' : "AND b.status <> 'delivered'"} ORDER BY b.caught_at DESC`), [all]).data?.map((b) => ({ value: b.uuid, label: b.batch_code, detail: `${b.species ?? 'Unknown species'}, ${formatKg(b.quantity_kg)}` }));
}
