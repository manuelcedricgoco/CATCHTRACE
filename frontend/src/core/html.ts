import { formatDateTime, formatKg } from './format';
import { qrPath } from './qr';
import type { Report } from './api';

export const escapeHtml = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const page = (title: string, style: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>*{box-sizing:border-box}body{margin:0;font-family:"Public Sans",Arial,sans-serif;color:#12263a}${style}</style></head><body>${body}</body></html>`;

/** A label for the fish box. It names no person, because anyone can read it. */
export function labelHtml(batch: { code: string; payload: string; species: string; caughtAt: string; quantityKg: number; condition: string; landing: string }, copies = 1): string {
  const { path, size } = qrPath(batch.payload);
  const label = `<section><svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path d="${path}"/></svg><div><h1>CATCHTRACE</h1><p class="code">${escapeHtml(batch.code)}</p><p class="big">${escapeHtml(batch.species)}</p><p>${escapeHtml(formatKg(batch.quantityKg))} at registration, ${escapeHtml(batch.condition.toLowerCase())}</p><p>Caught ${escapeHtml(formatDateTime(batch.caughtAt))}</p><p>Landed at ${escapeHtml(batch.landing)}</p></div></section>`;
  return page(`Label ${batch.code}`, '@page{margin:8mm}section{display:flex;gap:5mm;align-items:center;width:96mm;padding:4mm;border:.3mm solid #12263a;border-radius:2mm;margin:0 0 5mm;break-inside:avoid}svg{width:32mm;height:32mm;flex:none}h1{font-size:8pt;letter-spacing:.6pt;margin:0 0 1mm}p{margin:.6mm 0;font-size:8.5pt}.code{font:700 11pt "IBM Plex Mono",Consolas,monospace}.big{font-size:11pt;font-weight:700}', label.repeat(copies));
}

export function reportHtml(report: Report, organization: string, cell: (value: string | number | null, type: string) => string): string {
  const right = (type: string) => (['kg', 'celsius', 'percent', 'number'].includes(type) ? ' class="n"' : '');
  return page(
    report.title,
    '@page{size:A4 landscape;margin:12mm}header{border-bottom:.6mm solid #0b2a4a;padding-bottom:3mm;margin-bottom:4mm}h1{font-size:16pt;margin:0;color:#0b2a4a}p{margin:1mm 0;font-size:9pt;color:#526679}dl{display:flex;flex-wrap:wrap;gap:2mm 8mm;margin:0 0 4mm;font-size:9pt}dt{color:#526679}dd{margin:0;font-weight:700;font-size:11pt}table{width:100%;border-collapse:collapse;font-size:8.5pt}thead{display:table-header-group}th{text-align:left;background:#eef3f7;border-bottom:.3mm solid #0b2a4a}th,td{padding:1.4mm 2mm;border-bottom:.15mm solid #dce4eb;vertical-align:top}tr{break-inside:avoid}.n{text-align:right;font-variant-numeric:tabular-nums}',
    `<header><h1>${escapeHtml(report.title)}</h1><p>${escapeHtml(organization)}. ${escapeHtml(report.period.from)} to ${escapeHtml(report.period.to)}${Object.entries(report.applied_filters).map(([k, v]) => `. ${escapeHtml(k)}: ${escapeHtml(v)}`).join('')}</p><p>Generated ${escapeHtml(formatDateTime(report.generated_at))}</p></header><dl>${report.summary.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl><table><thead><tr>${report.columns.map((c) => `<th${right(c.type)}>${escapeHtml(c.label)}</th>`).join('')}</tr></thead><tbody>${report.rows.map((row) => `<tr>${report.columns.map((c) => `<td${right(c.type)}>${escapeHtml(cell(row[c.key], c.type))}</td>`).join('')}</tr>`).join('')}</tbody></table>`,
  );
}
