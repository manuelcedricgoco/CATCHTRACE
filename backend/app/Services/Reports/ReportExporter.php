<?php

namespace App\Services\Reports;

use App\Services\MovementService;
use App\Services\SettingsService;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\CarbonImmutable;
use Illuminate\Support\Str;
use OpenSpout\Common\Entity\Cell;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Common\Entity\Style\Color;
use OpenSpout\Common\Entity\Style\Style;
use OpenSpout\Writer\XLSX\Writer;

class ReportExporter
{
    /** Stored values that need better words than their own. Same wording as frontend/src/core/options.ts. */
    private const WORDING = [
        'individual' => 'Individual fisher', 'cooperative' => 'Cooperative or group', 'non_motorized' => 'Non-motorized',
        'product_core' => 'Inside the fish', 'transport_air' => 'Vehicle air', 'fresh_chilled' => 'Fresh, chilled', 're_icing' => 'Re-icing',
        'registration' => 'Registered', 'partially_delivered' => 'Partly delivered', 'within' => 'Within reference', 'rule_based' => 'Rule-based',
    ];

    public function __construct(private SettingsService $settings) {}

    public function pdf(array $report, string $preparedBy): string
    {
        return Pdf::loadView('reports.table', [
            'report' => $report,
            'preparedBy' => $preparedBy,
            'organization' => $this->settings->get('organization_name'),
            'address' => $this->settings->get('organization_address'),
            'format' => $this->display(...),
        ])->setPaper('a4', count($report['columns']) > 6 ? 'landscape' : 'portrait')->setOption('isFontSubsettingEnabled', true)->output();
    }

    public function xlsx(array $report, string $preparedBy): string
    {
        $path = tempnam(sys_get_temp_dir(), 'ctr');
        $writer = new Writer;
        $writer->openToFile($path);
        $sheet = $writer->getCurrentSheet();
        $sheet->setName(Str::limit($report['title'], 31, ''));
        foreach ($report['columns'] as $i => $column) {
            $sheet->setColumnWidth(match ($column['type']) { 'datetime' => 20, 'code' => 20, 'text', 'italic' => 26, default => 16 }, $i + 1);
        }

        $title = (new Style)->withFontBold(true)->withFontSize(14);
        $bold = (new Style)->withFontBold(true);
        $head = (new Style)->withFontBold(true)->withFontColor(Color::WHITE)->withBackgroundColor('0B2A4A');
        $writer->addRow(Row::fromValuesWithStyle([$report['title']], $title));
        $writer->addRow(Row::fromValues([$this->settings->get('organization_name').', '.$this->settings->get('organization_address')], detectFormulas: false));
        $writer->addRow(Row::fromValues(['Period', $report['period']['from'].' to '.$report['period']['to']], detectFormulas: false));
        foreach ($report['applied_filters'] as $label => $value) {
            $writer->addRow(Row::fromValues([$label, (string) $value], detectFormulas: false));
        }
        $writer->addRow(Row::fromValues(['Prepared by', $preparedBy], detectFormulas: false));
        $writer->addRow(Row::fromValues([], detectFormulas: false));
        foreach ($report['summary'] as [$label, $value]) {
            $writer->addRow(Row::fromValues([$label, $value], detectFormulas: false));
        }
        $writer->addRow(Row::fromValues([], detectFormulas: false));
        $writer->addRow(Row::fromValuesWithStyle(array_column($report['columns'], 'label'), $head));
        foreach ($report['rows'] as $row) {
            $writer->addRow(new Row(array_map(fn ($column) => Cell::fromValue($this->native($row[$column['key']] ?? null, $column['type']), detectFormulas: false), $report['columns'])));
        }
        if ($report['rows'] === []) {
            $writer->addRow(Row::fromValuesWithStyle(['No records match this period and these filters.'], $bold));
        }
        $writer->close();
        $content = file_get_contents($path);
        unlink($path);

        return $content;
    }

    /** Numbers stay numbers in Excel so they can be summed. */
    private function native(mixed $value, string $type): string|int|float|null
    {
        if ($value === null || $value === '') {
            return null;
        }
        $value = in_array($type, ['number', 'kg', 'percent', 'celsius', 'decimal'], true) ? (float) $value : $this->display($value, $type);

        // A leading = + - @ in typed text would run as a formula when the file is opened.
        return is_string($value) && preg_match('/^[=+\-@\t\r]/', $value) ? "'".$value : $value;
    }

    public function display(mixed $value, string $type): string
    {
        if ($value === null || $value === '') {
            return '-';
        }

        return match ($type) {
            'datetime' => CarbonImmutable::parse($value, 'UTC')->setTimezone('Asia/Manila')->format('M j, Y g:i A'),
            'date' => CarbonImmutable::parse($value)->format('M j, Y'),
            'kg' => MovementService::format((float) $value),
            'number' => number_format((float) $value),
            'percent' => rtrim(rtrim(number_format((float) $value, 1), '0'), '.').'%',
            'celsius', 'decimal' => number_format((float) $value, 1),
            'label', 'status' => self::WORDING[$value] ?? Str::ucfirst(str_replace('_', ' ', (string) $value)),
            default => (string) $value,
        };
    }
}
