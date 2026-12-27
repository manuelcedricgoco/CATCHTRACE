import type { LocationType } from '@/core/types';

export interface MapMarker { id: string; latitude: number; longitude: number; type: LocationType; label: string; /** Shown as a small tag, such as the weight on hand. */ tag?: string; alert?: boolean }

/** Checked with the palette validator for colour vision deficiency. Each type also has its own symbol. */
export const TYPE_COLOR: Record<LocationType, string> = { catch_area: '#2A78D6', landing_site: '#1BAF7A', storage: '#EDA100', delivery_destination: '#4A3AA7' };

export interface MapProps {
  markers: MapMarker[];
  selected?: string | null;
  onSelect?: (id: string) => void;
  /** Turns the map into a position picker with one draggable pin. */
  pick?: { latitude: number; longitude: number } | null;
  onPick?: (latitude: number, longitude: number) => void;
  /** Whether the last background tiles could be loaded, from the network or the cache. */
  onTiles?: (available: boolean) => void;
}

export type ToMap = { type: 'data'; markers: MapMarker[]; selected: string | null; picking: boolean; pick: { latitude: number; longitude: number } | null };
export type FromMap = { type: 'ready' } | { type: 'select'; id: string } | { type: 'pick'; latitude: number; longitude: number } | { type: 'tiles'; available: boolean };
