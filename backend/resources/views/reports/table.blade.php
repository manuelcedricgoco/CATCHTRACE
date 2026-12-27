<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{{ $report['title'] }}</title>
<style>
    @page { margin: 26mm 14mm 18mm; }
    body { font-family: "DejaVu Sans", sans-serif; font-size: 8.5px; color: #14263a; }
    header { position: fixed; top: -18mm; left: 0; right: 0; border-bottom: 1.5px solid #0b2a4a; padding-bottom: 6px; }
    header .org { font-size: 13px; font-weight: bold; color: #0b2a4a; }
    header .addr { color: #51657a; }
    footer { position: fixed; bottom: -11mm; left: 0; right: 0; color: #51657a; font-size: 7.5px; }
    footer .page:after { content: "Page " counter(page); }
    footer .page { float: right; }
    h1 { font-size: 17px; margin: 0 0 3px; color: #0b2a4a; }
    .meta { color: #51657a; margin: 0 0 10px; }
    .summary { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    .summary td { border: 1px solid #d5dee7; padding: 6px 8px; }
    .summary .k { color: #51657a; font-size: 7.5px; }
    .summary .v { font-size: 12px; font-weight: bold; }
    table.data { width: 100%; border-collapse: collapse; }
    table.data th { background: #0b2a4a; color: #fff; text-align: left; padding: 5px 6px; font-size: 7.8px; }
    table.data td { border-bottom: 1px solid #e3e9ef; padding: 4.5px 6px; vertical-align: top; }
    table.data tr { page-break-inside: avoid; }
    .num { text-align: right !important; }
    .it { font-style: italic; }
    .empty { padding: 24px; text-align: center; color: #51657a; border: 1px solid #d5dee7; }
    .note { margin-top: 10px; color: #51657a; }
</style>
</head>
<body>
<header><div class="org">{{ $organization }}</div><div class="addr">{{ $address }}</div></header>
<footer><span class="page"></span>Generated {{ $format($report['generated_at'], 'datetime') }} (Philippine time) by {{ $preparedBy }}</footer>
<h1>{{ $report['title'] }} report</h1>
<p class="meta">{{ $format($report['period']['from'], 'date') }} to {{ $format($report['period']['to'], 'date') }}@foreach ($report['applied_filters'] as $label => $value) &nbsp;|&nbsp; {{ $label }}: {{ $value }}@endforeach</p>
<table class="summary"><tr>
@foreach ($report['summary'] as [$label, $value])
    <td><div class="k">{{ $label }}</div><div class="v">{{ $value }}</div></td>
@endforeach
</tr></table>
@php($numeric = ['number', 'kg', 'percent', 'celsius', 'decimal'])
@if ($report['rows'] === [])
    <div class="empty">No records match this period and these filters.</div>
@else
<table class="data">
<thead><tr>@foreach ($report['columns'] as $c)<th class="{{ in_array($c['type'], $numeric) ? 'num' : '' }}">{{ $c['label'] }}</th>@endforeach</tr></thead>
<tbody>
@foreach ($report['rows'] as $row)
<tr>@foreach ($report['columns'] as $c)<td class="{{ in_array($c['type'], $numeric) ? 'num' : '' }} {{ $c['type'] === 'italic' ? 'it' : '' }}">{{ $format($row[$c['key']] ?? null, $c['type']) }}</td>@endforeach</tr>
@endforeach
</tbody>
</table>
@endif
@if ($report['key'] === 'risk-monitoring')
<p class="note">Risk levels are decision support. They are not a food safety certification. Rule-based results come from fixed scoring rules, not from machine learning.</p>
@endif
@if ($report['key'] === 'temperature-monitoring')
<p class="note">"Recorded" is the measurement entered by a person or sensor. "Reference max" is the configured limit. "System result" compares the two.</p>
@endif
</body>
</html>
