<?php

namespace App\Records;

use App\Enums\Role;
use App\Models\Operator;
use App\Support\Options;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;

class OperatorRecord extends RecordDefinition
{
    public function model(): string
    {
        return Operator::class;
    }

    public function permissions(): array
    {
        return ['create' => [Role::Administrator, Role::Operator], 'update' => [Role::Administrator, Role::Operator], 'delete' => [Role::Administrator]];
    }

    public function rules(?Model $record): array
    {
        return [
            'name' => ['required', 'string', 'max:150'],
            'operator_type' => ['required', Rule::in(Options::OPERATOR_TYPES)],
            'registration_number' => ['nullable', 'string', 'max:60', Rule::unique('operators')->ignore($record)],
            'contact_number' => ['nullable', 'string', 'max:30', 'regex:/^[0-9+()\-\s]{7,30}$/'],
            'address' => ['nullable', 'string', 'max:255'],
            'is_active' => ['sometimes', 'boolean'],
            'remarks' => ['nullable', 'string', 'max:2000'],
        ];
    }

    public function fields(): array
    {
        return ['name', 'operator_type', 'registration_number', 'contact_number', 'address', 'is_active', 'remarks'];
    }

    public function searchable(): array
    {
        return ['name', 'registration_number', 'address'];
    }

    public function dependents(): array
    {
        return ['vessels' => 'registered vessels', 'batches' => 'catch batches'];
    }

    /** Field inspectors see who caught the fish, not how to contact them. */
    public function present(Model $record): array
    {
        $out = parent::present($record);

        return auth()->user()?->hasRole(Role::Inspector) ? [...$out, 'contact_number' => null, 'address' => null] : $out;
    }
}
