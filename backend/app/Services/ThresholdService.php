<?php

namespace App\Services;

use App\Models\CatchBatch;
use App\Models\StorageFacility;
use App\Models\TemperatureThreshold;

/** Picks the reference temperature that applies and compares a reading with it. */
class ThresholdService
{
    public function forBatch(CatchBatch $batch): ?TemperatureThreshold
    {
        return $this->find($batch->product_condition, $batch->species_id);
    }

    public function forFacility(StorageFacility $facility): ?TemperatureThreshold
    {
        return $this->find($facility->storage_type === 'freezer' ? 'frozen' : 'fresh_chilled', null);
    }

    public function evaluate(float $celsius, ?TemperatureThreshold $threshold): string
    {
        return match (true) {
            $threshold === null => 'no_reference',
            $threshold->critical_celsius !== null && $celsius > $threshold->critical_celsius => 'critical',
            $celsius > $threshold->max_celsius => 'warning',
            $threshold->min_celsius !== null && $celsius < $threshold->min_celsius => 'warning',
            default => 'within',
        };
    }

    /** A species-specific reference wins over the general one for the same product condition. */
    private function find(string $condition, ?int $speciesId): ?TemperatureThreshold
    {
        return TemperatureThreshold::query()
            ->where('product_condition', $condition)
            ->where('is_active', true)
            ->where(fn ($q) => $q->whereNull('species_id')->when($speciesId, fn ($q) => $q->orWhere('species_id', $speciesId)))
            ->orderByRaw('species_id IS NULL')
            ->first();
    }
}
