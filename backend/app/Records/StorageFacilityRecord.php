<?php

namespace App\Records;

use App\Enums\Role;
use App\Exceptions\DomainRuleException;
use App\Models\Location;
use App\Models\StorageFacility;
use App\Services\StockService;
use App\Support\Options;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Administrators only: whoever sets the capacity controls the over-capacity authorization. */
class StorageFacilityRecord extends RecordDefinition
{
    public function model(): string
    {
        return StorageFacility::class;
    }

    public function permissions(): array
    {
        return ['create' => [Role::Administrator], 'update' => [Role::Administrator], 'delete' => [Role::Administrator]];
    }

    public function rules(?Model $record): array
    {
        return [
            'code' => ['required', 'string', 'max:30', Rule::unique('storage_facilities')->ignore($record)],
            'name' => ['required', 'string', 'max:150'],
            'location_uuid' => ['required', 'uuid'],
            'storage_type' => ['required', Rule::in(Options::STORAGE_TYPES)],
            'capacity_kg' => ['required', 'numeric', 'gt:0', 'max:99999999'],
            'is_active' => ['sometimes', 'boolean'],
            'remarks' => ['nullable', 'string', 'max:2000'],
        ];
    }

    protected function check(array $data, ?Model $record): void
    {
        $location = Location::findOrFail($data['location_id']);
        if ($location->type !== 'storage') {
            throw ValidationException::withMessages(['location_uuid' => 'Choose a location registered as storage.']);
        }
        if (StorageFacility::withTrashed()->where('location_id', $location->id)->when($record, fn ($q) => $q->whereKeyNot($record->getKey()))->exists()) {
            throw ValidationException::withMessages(['location_uuid' => 'Another facility already uses this location.']);
        }
        if ($record === null) {
            return;
        }
        $load = app(StockService::class)->load($record->location_id);
        if ($load > 0 && $record->location_id !== $location->id) {
            throw new DomainRuleException('facility_not_empty', 'Move the stored batches out before changing the location.');
        }
        if ($load > 0 && ! ($data['is_active'] ?? true)) {
            throw new DomainRuleException('facility_not_empty', "This facility still holds {$load} kg. Move it out before deactivating.");
        }
        if ($data['capacity_kg'] < $load && $data['capacity_kg'] < $record->capacity_kg) {
            throw new DomainRuleException('capacity_below_load', "The facility already holds {$load} kg, more than this capacity.");
        }
    }

    public function references(): array
    {
        return ['location_uuid' => ['location_id', 'location', Location::class]];
    }

    public function fields(): array
    {
        return ['code', 'name', 'storage_type', 'capacity_kg', 'is_active', 'remarks'];
    }

    public function searchable(): array
    {
        return ['code', 'name'];
    }

    protected function remove(Model $record): void
    {
        if ($record->location->arrivals()->exists()) {
            throw new DomainRuleException('in_use', 'This facility has storage history, so it cannot be deleted. Set it to inactive instead.');
        }
        parent::remove($record);
    }

    public function dependents(): array
    {
        return ['temperatureLogs' => 'temperature records', 'inspections' => 'inspections'];
    }
}
