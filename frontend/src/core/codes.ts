import { localDay } from './format';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Random UUID version 4. src/platform/crypto.ts supplies getRandomValues on Android and iOS. */
export function newUuid(): string {
  const b = globalThis.crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Readable code such as MBO-261227-7K3QF. Skips letters that are easy to misread. */
export function newCode(prefix: 'MBO' | 'DLV', date: string): string {
  const random = [...globalThis.crypto.getRandomValues(new Uint8Array(5))].map((x) => LETTERS[x % LETTERS.length]).join('');
  return `${prefix}-${localDay(date).slice(2).replace(/-/g, '')}-${random}`;
}

/** The QR code holds only a random identifier. Without an account it reveals nothing. */
export const qrPayload = (batchUuid: string): string => `catchtrace://trace/${batchUuid}`;

/** Reads a scanned QR code or a typed batch code. Returns null for anything that is not ours. */
export function parseCode(input: string): { uuid: string } | { code: string } | null {
  const text = input.trim();
  const link = text.toLowerCase().match(new RegExp(`^catchtrace://trace/(${UUID.source})$`));
  if (link) return { uuid: link[1] };
  const code = text.toUpperCase().match(/^MBO-\d{6}-[0-9A-Z]{5}$/);
  return code ? { code: code[0] } : null;
}
