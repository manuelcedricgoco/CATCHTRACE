<?php

namespace App\Records;

use App\Enums\Role;
use App\Models\FishSpecies;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;

class FishSpeciesRecord extends RecordDefinition
{
    public function model(): string
    {
        return FishSpecies::class;
    }

    public function permissions(): array
    {
        return ['create' => [Role::Administrator], 'update' => [Role::Administrator], 'delete' => [Role::Administrator]];
    }

    public function rules(?Model $record): array
    {
        return [
            'common_name' => ['required', 'string', 'max:120', Rule::unique('fish_species')->ignore($record)],
            'local_name' => ['nullable', 'string', 'max:120'],
            // The scientific name identifies the species. The database compares it without regard to case.
            'scientific_name' => ['required', 'string', 'max:160', 'regex:/^[A-Z][a-z]+( [a-z.\-]+)+$/', Rule::unique('fish_species')->ignore($record)],
            'description' => ['nullable', 'string', 'max:2000'],
            'histamine_forming' => ['sometimes', 'boolean'],
            'ice_shelf_life_days' => ['nullable', 'numeric', 'between:1,60'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    protected function clean(array $input, ?Model $record): array
    {
        if (is_string($input['scientific_name'] ?? null)) {
            $input['scientific_name'] = ucfirst(strtolower(preg_replace('/\s+/', ' ', trim($input['scientific_name']))));
        }

        return parent::clean($input, $record);
    }

    protected function messages(): array
    {
        return [...parent::messages(), 'scientific_name.regex' => 'Write the scientific name as genus and species, for example Thunnus albacares.', 'unique' => 'This :attribute is already registered.'];
    }

    public function fields(): array
    {
        return ['common_name', 'local_name', 'scientific_name', 'description', 'histamine_forming', 'ice_shelf_life_days', 'is_active'];
    }

    public function searchable(): array
    {
        return ['common_name', 'local_name', 'scientific_name'];
    }

    public function dependents(): array
    {
        return ['batches' => 'catch batches', 'thresholds' => 'temperature references'];
    }
}
