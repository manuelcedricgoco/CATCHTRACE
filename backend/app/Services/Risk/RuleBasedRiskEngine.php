<?php

namespace App\Services\Risk;

use App\Services\SettingsService;

/**
 * Transparent scoring used until enough verified inspections exist to train a model.
 *
 * Every point comes from a rule below and is stored with the assessment. The time and temperature
 * limits are published figures. The point values are working weights that a fisheries expert should
 * review, and are described that way in the documentation.
 */
class RuleBasedRiskEngine implements RiskEngine
{
    public const VERSION = 'rules-1.0.0';

    public function __construct(private SettingsService $settings) {}

    public function assess(array $f): array
    {
        $factors = array_values(array_filter([
            $this->shelfLife($f), $this->histamine($f), $this->latestReading($f),
            $this->inspection($f), $this->handling($f), $this->monitoring($f),
        ]));
        $score = (float) min(100, array_sum(array_column($factors, 'points')));
        usort($factors, fn ($a, $b) => $b['points'] <=> $a['points']);

        return [
            'engine' => 'rule_based',
            'model_version' => self::VERSION,
            'risk_level' => match (true) {
                $score >= $this->settings->get('risk_high_from') => 'high',
                $score >= $this->settings->get('risk_moderate_from') => 'moderate',
                default => 'low',
            },
            'score' => $score,
            'probability' => null, // A rule score is not a probability.
            'factors' => $factors,
        ];
    }

    private function shelfLife(array $f): ?array
    {
        if ($f['product_condition'] !== 'fresh_chilled') {
            return null;
        }
        $used = $f['min_ice_days'] / $f['shelf_life_days'];
        $points = match (true) { $used >= 1 => 70, $used >= 0.75 => 45, $used >= 0.5 => 25, default => 0 };

        return $this->factor('shelf_life', 'Time and temperature since catch', sprintf('Equal to at least %.1f days on ice, against a reference shelf life of %s days.', $f['min_ice_days'], rtrim(rtrim(number_format($f['shelf_life_days'], 1), '0'), '.')), $points);
    }

    private function histamine(array $f): ?array
    {
        if (! $f['histamine_forming'] || $f['product_condition'] !== 'fresh_chilled' || $f['reading_count'] === 0) {
            return null;
        }
        $limit = $f['exceeded_warm_limit'] ? 4 : 8;
        $hours = $f['hours_above_histamine_limit'];
        $points = match (true) { $hours > $limit => 70, $hours >= $limit / 2 => 30, default => 0 };

        return $this->factor('histamine', 'Histamine exposure', sprintf('Recorded above 4.4 °C for %.1f hours. The reference limit for this species is %d hours.', $hours, $limit), $points);
    }

    private function latestReading(array $f): ?array
    {
        return match ($f['last_evaluation']) {
            'critical' => $this->factor('latest_reading', 'Latest temperature reading', "{$f['last_celsius']} °C, above the critical reference.", 30),
            'warning' => $this->factor('latest_reading', 'Latest temperature reading', "{$f['last_celsius']} °C, outside the reference range.", 15),
            'within' => $this->factor('latest_reading', 'Latest temperature reading', "{$f['last_celsius']} °C, within the reference range.", 0),
            default => null,
        };
    }

    private function inspection(array $f): ?array
    {
        $points = ['good' => 0, 'acceptable' => 10, 'poor' => 45, 'rejected' => 80][$f['last_inspection_grade']] ?? null;

        return $points === null ? null : $this->factor('inspection', 'Latest inspection', "Graded {$f['last_inspection_grade']}.", $points);
    }

    private function handling(array $f): ?array
    {
        $n = $f['handling_attention_count'];

        return $n === 0 ? null : $this->factor('handling', 'Handling', $n.' handling '.($n === 1 ? 'record needs' : 'records need').' attention.', min(20, 10 * $n));
    }

    /** Missing readings are a reason for caution, not a sign that all is well. */
    private function monitoring(array $f): ?array
    {
        if ($f['hours_since_catch'] < 6 || $f['data_completeness'] >= 0.5) {
            return null;
        }
        $none = $f['reading_count'] === 0;

        return $this->factor('monitoring_gap', 'Missing temperature data', $none
            ? sprintf('No temperature recorded in %.0f hours.', $f['hours_since_catch'])
            : sprintf('Readings cover %.0f%% of the time since catch.', $f['data_completeness'] * 100), $none ? 30 : 15);
    }

    private function factor(string $key, string $label, string $detail, int $points): array
    {
        return compact('key', 'label', 'detail', 'points');
    }
}
