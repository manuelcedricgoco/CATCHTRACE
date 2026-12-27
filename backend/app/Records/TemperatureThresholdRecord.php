<?php

namespace App\Records;

use App\Enums\Role;
use App\Models\FishSpecies;
use App\Models\TemperatureThreshold;
use App\Support\Options;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TemperatureThresholdRecord extends RecordDefinition
{
    public function model(): string
    {
        return TemperatureThreshold::class;
    }

    public function permissions(): array
    {
        return ['create' => [Role::Administrator], 'update' => [Role::Administrator], 'delete' => [Role::Administrator]];
    }

    public function rules(?Model $record): array
    {
        return [
            'species_uuid' => ['nullable', 'uuid'],
            'product_condition' => ['required', Rule::in(Options::PRODUCT_CONDITIONS)],
            'min_celsius' => ['nullable', 'numeric', 'between:-60,40', 'lt:max_celsius'],
            'max_celsius' => ['required', 'numeric', 'between:-60,40'],
            'critical_celsius' => ['nullable', 'numeric', 'between:-60,60', 'gte:max_celsius'],
            // A reference without a source is only an opinion, so the source is required.
            'source_reference' => ['required', 'string', 'max:255'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    protected function check(array $data, ?Model $record): void
    {
        $duplicate = TemperatureThreshold::where('product_condition', $data['product_condition'])
            ->where('species_id', $data['species_id'] ?? null)->where('is_active', true)
            ->when($record, fn ($q) => $q->whereKeyNot($record->getKey()))->exists();
        if ($duplicate && ($data['is_active'] ?? true)) {
            throw ValidationException::withMessages(['product_condition' => 'An active reference already exists for this species and product condition.']);
        }
    }

    public function references(): array
    {
        return ['species_uuid' => ['species_id', 'species', FishSpecies::class]];
    }

    public function fields(): array
    {
        return ['product_condition', 'min_celsius', 'max_celsius', 'critical_celsius', 'source_reference', 'is_active'];
    }
}
