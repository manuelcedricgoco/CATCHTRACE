import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { Report } from '@/core/api';
import { newUuid, parseCode, qrPayload } from '@/core/codes';
import { labelHtml, reportHtml } from '@/core/html';
import { qrPath, qrPng } from '@/core/qr';
import { reportCell } from '@/features/reports/cells';

const read = (rgba: Uint8ClampedArray, side: number) => jsQR(rgba, side, side)?.data;

describe('the QR label', () => {
  it('downloads a picture that another decoder reads', () => {
    for (let i = 0; i < 5; i++) {
      const uuid = newUuid();
      const png = PNG.sync.read(Buffer.from(qrPng(qrPayload(uuid)))); // Also checks every checksum.
      expect(png.width).toBe(png.height);
      expect(png.width).toBeGreaterThan(500);
      expect(parseCode(read(new Uint8ClampedArray(png.data), png.width)!)).toEqual({ uuid });
    }
  });

  it('draws the same code on screen and on paper', () => {
    const payload = qrPayload(newUuid());
    const { path, size } = qrPath(payload, 4);
    const scale = 6;
    const side = size * scale;
    const rgba = new Uint8ClampedArray(side * side * 4).fill(255);
    for (const [, x, y, run] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      for (let py = +y * scale; py < (+y + 1) * scale; py++) for (let px = +x * scale; px < (+x + +run) * scale; px++) rgba.fill(0, (py * side + px) * 4, (py * side + px) * 4 + 3);
    }
    expect(read(rgba, side)).toBe(payload);
  });

  it('names no person and escapes what was typed', () => {
    const html = labelHtml({ code: 'MBO-261227-7K3QF', payload: qrPayload(newUuid()), species: '<img src=x onerror=alert(1)>', caughtAt: '2026-12-26T22:00:00Z', quantityKg: 250.5, condition: 'Fresh, chilled', landing: 'Mamburao & Co' }, 3);
    expect(html).not.toContain('<img');
    expect(html).toContain('Mamburao &amp; Co');
    expect(html).toContain('Dec 27, 2026');
    expect(html.match(/<section>/g)).toHaveLength(3);
  });
});

describe('the printed report', () => {
  const report: Report = {
    key: 'x', title: 'Distribution', description: '', period: { from: '2026-12-01', to: '2026-12-27' }, applied_filters: { Species: 'A "quoted" <b>' }, generated_at: '2026-12-27T01:00:00Z', summary: [['Deliveries', 2]],
    columns: [{ key: 'code', label: 'Delivery', type: 'code' }, { key: 'state', label: 'Status', type: 'status' }, { key: 'at', label: 'Sent', type: 'datetime' }, { key: 'kg', label: 'Weight', type: 'kg' }],
    rows: [{ code: 'DLV-1', state: 'partially_delivered', at: '2026-12-26 16:30:00', kg: 1250.5 }],
  };

  it('aligns only numbers to the right and words values like the screen', () => {
    const html = reportHtml(report, 'CATCHTRACE', reportCell);
    expect(html).toContain('<td>DLV-1</td><td>Partly delivered</td><td>Dec 27, 2026, 12:30 AM</td><td class="n">1,250.5 kg</td>');
    expect(html).toContain('A &quot;quoted&quot; &lt;b&gt;');
  });
});
