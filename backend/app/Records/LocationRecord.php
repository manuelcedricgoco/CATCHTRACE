<?php

namespace App\Records;

use App\Enums\Role;
use App\Exceptions\DomainRuleException;
use App\Models\Location;
use App\Support\Options;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class LocationRecord extends RecordDefinition
{
    public function model(): string
    {
        return Location::class;
    }

    public function permissions(): array
    {
        return ['create' => Role::cases(), 'update' => [Role::Administrator, Role::Operator], 'delete' => [Role::Administrator]];
    }

    public function rules(?Model $record): array
    {
        return [
            'name' => ['required', 'string', 'max:150'],
            'type' => ['required', Rule::in(Options::LOCATION_TYPES)],
            'latitude' => ['required', 'numeric', 'between:-90,90'],
            'longitude' => ['required', 'numeric', 'between:-180,180'],
            'accuracy_m' => ['nullable', 'numeric', 'between:0,99999'],
            'address' => ['nullable', 'string', 'max:255'],
            'is_active' => ['sometimes', 'boolean'],
            'remarks' => ['nullable', 'string', 'max:2000'],
        ];
    }

    protected function check(array $data, ?Model $record): void
    {
        $same = Location::where('name', $data['name'])->where('type', $data['type'])->when($record, fn ($q) => $q->whereKeyNot($record->getKey()))->exists();
        if ($same) {
            throw ValidationException::withMessages(['name' => 'A location of this type already has this name.']);
        }
        if ((float) $data['latitude'] === 0.0 && (float) $data['longitude'] === 0.0) {
            throw ValidationException::withMessages(['latitude' => 'Coordinates 0, 0 usually mean the GPS had no fix. Capture the location again.']);
        }
        if ($record !== null && $record->type !== $data['type'] && collect(array_keys($this->dependents()))->contains(fn ($r) => $record->{$r}()->exists())) {
            throw new DomainRuleException('in_use', 'The type cannot change because this location already has records.');
        }
    }

    public function fields(): array
    {
        return ['name', 'type', 'latitude', 'longitude', 'accuracy_m', 'address', 'is_active', 'remarks'];
    }

    public function searchable(): array
    {
        return ['name', 'address'];
    }

    public function dependents(): array
    {
        return ['facility' => 'a storage facility', 'originBatches' => 'catch batches', 'landingBatches' => 'catch batches', 'deliveries' => 'deliveries', 'arrivals' => 'batch movements'];
    }
}
