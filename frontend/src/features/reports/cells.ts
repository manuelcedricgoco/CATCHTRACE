import { formatCelsius, formatDate, formatDateTime, formatKg, formatNumber } from '@/core/format';
import { label } from '@/core/options';

/** The server sends times in UTC, sometimes without saying so. */
export const asInstant = (value: string | number): string => (String(value).includes('T') ? String(value) : `${String(value).replace(' ', 'T')}Z`);

/** Report values arrive raw, so the screen, the printout and the exports word them the same way. */
export function reportCell(value: string | number | null, type: string): string {
  if (value === null || value === undefined || value === '') return '';
  switch (type) {
    case 'date': return formatDate(`${value}T04:00:00Z`);
    case 'datetime': return formatDateTime(asInstant(value));
    case 'kg': return formatKg(Number(value));
    case 'celsius': return formatCelsius(Number(value));
    case 'percent': return `${formatNumber(Number(value), 1)}%`;
    case 'number': return formatNumber(Number(value));
    case 'label': case 'status': return label(String(value));
    default: return String(value);
  }
}

export const isNumeric = (type: string): boolean => ['kg', 'celsius', 'percent', 'number'].includes(type);
