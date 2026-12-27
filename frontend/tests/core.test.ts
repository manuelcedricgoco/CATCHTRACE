import { describe, expect, it } from 'vitest';
import { newCode, newUuid, parseCode, qrPayload } from '@/core/codes';
import { formatDateTime, formatNumber, fromLocal, localDay, toLocal } from '@/core/format';
import { evaluate } from '@/core/monitoring';
import { can } from '@/core/permissions';

describe('QR codes', () => {
  it('reads back the batch it was made for', () => {
    const uuid = newUuid();
    expect(parseCode(qrPayload(uuid))).toEqual({ uuid });
    expect(parseCode(` ${qrPayload(uuid).toUpperCase()} `)).toEqual({ uuid });
  });

  it('accepts a typed batch code', () => {
    const code = newCode('MBO', '2026-12-26T20:00:00Z');
    expect(code).toMatch(/^MBO-261227-[0-9A-Z]{5}$/); // Already 27 December in the Philippines.
    expect(parseCode(code.toLowerCase())).toEqual({ code });
  });

  it('refuses anything else', () => {
    for (const bad of ['', 'hello', 'https://example.com', 'catchtrace://trace/1', `catchtrace://trace/${newUuid()}x`, `https://evil.test/?u=catchtrace://trace/${newUuid()}`, 'MBO-12-ABC']) expect(parseCode(bad), bad).toBeNull();
  });

  it('contains nothing but a random identifier', () => {
    expect(qrPayload(newUuid())).toMatch(/^catchtrace:\/\/trace\/[0-9a-f-]{36}$/);
  });
});

describe('Philippine time', () => {
  it('converts both ways and across midnight', () => {
    expect(toLocal('2026-12-31T16:30:00Z')).toEqual({ year: 2027, month: 1, day: 1, hour: 0, minute: 30 });
    expect(fromLocal({ year: 2027, month: 1, day: 1, hour: 0, minute: 30 })).toBe('2026-12-31T16:30:00Z');
    expect(formatDateTime('2026-12-31T16:30:00Z')).toBe('Jan 1, 2027, 12:30 AM');
    expect(localDay('2026-12-27T15:59:00Z')).toBe('2026-12-27');
  });

  it('formats numbers', () => {
    expect([formatNumber(1234567.5), formatNumber(0.1 + 0.2), formatNumber(-18, 2), formatNumber(100)]).toEqual(['1,234,567.5', '0.3', '-18', '100']);
  });
});

describe('Temperature result', () => {
  it('compares with the configured reference only', () => {
    const t = { min_celsius: -1, max_celsius: 4, critical_celsius: 4.4 };
    expect([4, 4.2, 4.5, -2].map((c) => evaluate(c, t))).toEqual(['within', 'warning', 'critical', 'warning']);
    expect(evaluate(30, null)).toBe('no_reference');
  });
});

it('limits what each role is offered', () => {
  expect([can('field_inspector', 'batches.write'), can('operator', 'inspections.create'), can('operator', 'accounts.manage'), can(undefined, 'temperatures.create')]).toEqual([false, false, false, false]);
  expect([can('field_inspector', 'inspections.create'), can('operator', 'batches.write'), can('administrator', 'capacity.override')]).toEqual([true, true, true]);
});
