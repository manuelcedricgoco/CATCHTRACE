<?php

namespace App\Records;

use App\Enums\Role;
use App\Models\Operator;
use App\Models\Vessel;
use App\Support\Options;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;

class VesselRecord extends RecordDefinition
{
    public function model(): string
    {
        return Vessel::class;
    }

    public function permissions(): array
    {
        return ['create' => [Role::Administrator, Role::Operator], 'update' => [Role::Administrator, Role::Operator], 'delete' => [Role::Administrator]];
    }

    public function rules(?Model $record): array
    {
        return [
            'operator_uuid' => ['required', 'uuid'],
            'name' => ['required', 'string', 'max:150'],
            'registration_number' => ['nullable', 'string', 'max:60', Rule::unique('vessels')->ignore($record)],
            'vessel_type' => ['required', Rule::in(Options::VESSEL_TYPES)],
            'fishing_gear' => ['nullable', 'string', 'max:80'],
            'gross_tonnage' => ['nullable', 'numeric', 'between:0.01,99999'],
            'is_active' => ['sometimes', 'boolean'],
            'remarks' => ['nullable', 'string', 'max:2000'],
        ];
    }

    public function references(): array
    {
        return ['operator_uuid' => ['operator_id', 'operator', Operator::class]];
    }

    public function fields(): array
    {
        return ['name', 'registration_number', 'vessel_type', 'fishing_gear', 'gross_tonnage', 'is_active', 'remarks'];
    }

    public function searchable(): array
    {
        return ['name', 'registration_number'];
    }

    public function dependents(): array
    {
        return ['batches' => 'catch batches'];
    }
}
