<?php

namespace App\Services\Risk;

use App\Models\CatchBatch;
use App\Models\Location;
use App\Models\TemperatureLog;
use App\Services\SettingsService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * Turns the recorded history of a batch into risk inputs.
 *
 * The rule engine, the Python model and the training export all use this class, so a model is
 * trained on exactly what it later receives. Nothing recorded after $asOf is ever used, which is
 * what keeps an inspection result from leaking into the features that should predict it.
 */
class RiskFeatureBuilder
{
    /** FDA Fish and Fishery Products Hazards and Controls Guidance, chapter 7. */
    public const HISTAMINE_LIMIT_C = 4.4;

    public const HISTAMINE_WARM_C = 21.1;

    public function __construct(private SettingsService $settings) {}

    public function build(CatchBatch $batch, ?CarbonImmutable $asOf = null, ?int $withoutInspectionId = null): array
    {
        $caughtAt = CarbonImmutable::parse($batch->caught_at);
        $movements = $batch->movements()->orderBy('moved_at')->orderBy('id')->get();
        $asOf ??= $batch->status === 'delivered' ? CarbonImmutable::parse($movements->last()->moved_at) : CarbonImmutable::now();
        $movements = $movements->filter(fn ($m) => $m->moved_at->lte($asOf))->values();

        $stays = $this->storageStays($movements, $asOf);
        $readings = $this->readings($batch, $stays, $asOf);
        $exposure = $this->exposure($readings, $caughtAt, $asOf);
        $handling = $batch->handlingLogs()->where('handled_at', '<=', $asOf)->get();
        $inspection = $batch->inspections()->where('inspected_at', '<=', $asOf)
            ->when($withoutInspectionId, fn ($q) => $q->whereKeyNot($withoutInspectionId))
            ->orderByDesc('inspected_at')->orderByDesc('id')->first();
        $hours = max(0, $caughtAt->diffInMinutes($asOf) / 60);
        $last = $readings->last();

        return [
            'species' => $batch->species->scientific_name,
            'histamine_forming' => $batch->species->histamine_forming,
            'product_condition' => $batch->product_condition,
            'shelf_life_days' => (float) ($batch->species->ice_shelf_life_days ?? $this->settings->get('default_ice_shelf_life_days')),
            'hours_since_catch' => round($hours, 2),
            'hours_in_storage' => round($stays->sum(fn ($s) => $s['from']->diffInMinutes($s['to']) / 60), 2),
            'hours_to_first_storage' => $stays->isEmpty() ? null : round($caughtAt->diffInMinutes($stays->min('from')) / 60, 2),
            'reading_count' => $readings->count(),
            'last_celsius' => $last?->celsius,
            'last_evaluation' => $last?->evaluation,
            'max_celsius' => $readings->max('celsius'),
            ...$exposure,
            'data_completeness' => $hours > 0 ? round(min(1, $exposure['monitored_hours'] / $hours), 4) : 0.0,
            'handling_count' => $handling->count(),
            'handling_attention_count' => $handling->where('condition', 'needs_attention')->count(),
            'last_inspection_grade' => $inspection?->grade,
            'as_of' => $asOf->utc()->format('Y-m-d\TH:i:s\Z'),
        ];
    }

    /** Periods during which part of the batch was in a storage facility. */
    private function storageStays(Collection $movements, CarbonImmutable $asOf): Collection
    {
        $storage = Location::withTrashed()->where('type', 'storage')->pluck('id')->flip();
        $balance = [];
        $since = [];
        $stays = collect();
        foreach ($movements as $m) {
            $changes = [];
            if (in_array($m->type, ['landing', 'storage', 'transfer', 'dispatch'], true)) {
                $changes[$m->source_location_id] = -$m->quantity_kg;
            }
            if (in_array($m->type, ['registration', 'landing', 'storage', 'transfer', 'return'], true)) {
                $changes[$m->destination_location_id] = $m->quantity_kg;
            }
            foreach ($changes as $locationId => $delta) {
                if (! $storage->has($locationId)) {
                    continue;
                }
                $before = $balance[$locationId] ?? 0.0;
                $after = $balance[$locationId] = round($before + $delta, 3);
                $at = CarbonImmutable::parse($m->moved_at);
                if ($before <= 0 && $after > 0) {
                    $since[$locationId] = $at;
                } elseif ($before > 0 && $after <= 0) {
                    $stays->push(['location_id' => $locationId, 'from' => $since[$locationId], 'to' => $at]);
                    unset($since[$locationId]);
                }
            }
        }
        foreach ($since as $locationId => $from) {
            $stays->push(['location_id' => $locationId, 'from' => $from, 'to' => $asOf]);
        }

        return $stays;
    }

    /** Readings of the batch itself, plus readings of a facility while the batch was inside. */
    private function readings(CatchBatch $batch, Collection $stays, CarbonImmutable $asOf): Collection
    {
        $own = $batch->temperatureLogs()->where('measured_at', '<=', $asOf)->get();
        foreach ($stays as $stay) {
            $own = $own->concat(TemperatureLog::whereNull('batch_id')
                ->whereHas('facility', fn ($q) => $q->withTrashed()->where('location_id', $stay['location_id']))
                ->whereBetween('measured_at', [$stay['from'], $stay['to']])->get());
        }

        return $own->unique('id')->sortBy('measured_at')->values();
    }

    /**
     * Adds up time at temperature. A reading stands for the product only until the next reading or
     * for the configured number of hours. Time outside that is reported as unmonitored, and no
     * temperature is invented for it.
     */
    private function exposure(Collection $readings, CarbonImmutable $caughtAt, CarbonImmutable $asOf): array
    {
        $validHours = (float) $this->settings->get('reading_valid_hours');
        $monitored = $iceHours = $aboveReference = $aboveHistamine = $weighted = 0.0;
        $warm = false;
        foreach ($readings as $i => $reading) {
            $start = CarbonImmutable::parse($reading->measured_at);
            $end = $readings->get($i + 1)?->measured_at ?? $asOf;
            $hours = max(0, min($validHours, $start->diffInMinutes($end) / 60));
            $monitored += $hours;
            $weighted += $hours * $reading->celsius;
            $iceHours += $hours * self::spoilageRate($reading->celsius);
            if ($reading->threshold_max !== null && $reading->celsius > $reading->threshold_max) {
                $aboveReference += $hours;
            }
            if ($reading->celsius > self::HISTAMINE_LIMIT_C) {
                $aboveHistamine += $hours;
                $warm = $warm || $reading->celsius > self::HISTAMINE_WARM_C;
            }
        }
        $total = max(0, $caughtAt->diffInMinutes($asOf) / 60);
        $unmonitored = max(0, $total - $monitored);

        return [
            'monitored_hours' => round($monitored, 2),
            'unmonitored_hours' => round($unmonitored, 2),
            'mean_celsius' => $monitored > 0 ? round($weighted / $monitored, 2) : null,
            // Unmonitored time counts as if on ice, the best case, so this is a minimum.
            'min_ice_days' => round(($iceHours + $unmonitored) / 24, 3),
            'hours_above_reference' => round($aboveReference, 2),
            'hours_above_histamine_limit' => round($aboveHistamine, 2),
            'exceeded_warm_limit' => $warm,
        ];
    }

    /**
     * How much faster tropical fish spoils at a temperature than at 0 °C.
     * ln(rate) = 0.12 x °C, valid 0-30 °C (Dalgaard and Huss 1994, FAO Technical Paper 348, eq. 6.d).
     */
    public static function spoilageRate(float $celsius): float
    {
        return exp(0.12 * max(0.0, min(30.0, $celsius)));
    }
}
