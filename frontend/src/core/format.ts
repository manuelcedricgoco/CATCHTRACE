/** The Philippines is UTC+8 all year, so a fixed offset is exact and works without time zone data. */
const OFFSET = 8 * 60 * 60 * 1000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export interface LocalTime { year: number; month: number; day: number; hour: number; minute: number }

export const pad = (n: number): string => String(n).padStart(2, '0');

/** Server format: UTC, whole seconds. */
export const toIso = (date: Date): string => date.toISOString().replace(/\.\d+Z$/, 'Z');

export function toLocal(iso: string | Date): LocalTime {
  const d = new Date(new Date(iso).getTime() + OFFSET);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes() };
}

export const fromLocal = (t: LocalTime): string => toIso(new Date(Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute) - OFFSET));

export const localDay = (iso: string | Date): string => {
  const t = toLocal(iso);
  return `${t.year}-${pad(t.month)}-${pad(t.day)}`;
};

export const monthName = (month: number): string => MONTHS[month - 1];

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const t = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? { year: +iso.slice(0, 4), month: +iso.slice(5, 7), day: +iso.slice(8, 10) } : toLocal(iso);
  return `${MONTHS[t.month - 1].slice(0, 3)} ${t.day}, ${t.year}`;
}

export function formatTime(iso: string): string {
  const t = toLocal(iso);
  return `${t.hour % 12 || 12}:${pad(t.minute)} ${t.hour < 12 ? 'AM' : 'PM'}`;
}

export const formatDateTime = (iso: string | null | undefined): string => (iso ? `${formatDate(iso)}, ${formatTime(iso)}` : '');

export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return 'never';
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return minutes < 7 * 1440 ? `${Math.floor(minutes / 1440)} d ago` : formatDate(iso);
}

export const round3 = (n: number): number => Math.round(n * 1000) / 1000;

export const formatNumber = (n: number, decimals = 3): string => {
  const [whole, fraction] = String(Math.abs(Math.round(n * 10 ** decimals) / 10 ** decimals)).split('.');
  return `${n < 0 ? '-' : ''}${whole.replace(/\B(?=(\d{3})+$)/g, ',')}${fraction ? `.${fraction}` : ''}`;
};

export const formatKg = (n: number | null | undefined): string => `${formatNumber(n ?? 0)} kg`;
export const formatCelsius = (n: number | null | undefined): string => (n === null || n === undefined ? '' : `${formatNumber(n, 2)} °C`);
export const formatCoordinates = (lat: number, lng: number): string => `${Math.abs(lat).toFixed(5)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lng).toFixed(5)}° ${lng < 0 ? 'W' : 'E'}`;
