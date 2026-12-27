<?php

namespace App\Http\Requests;

use App\Records\RecordRegistry;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class SyncPushRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'device_id' => ['required', 'string', 'max:64', 'regex:/^[A-Za-z0-9._-]+$/'],
            'operations' => ['required', 'array', 'min:1', 'max:50'],
            'operations.*.op_id' => ['required', 'uuid', 'distinct'],
            'operations.*.entity' => ['required', Rule::in(RecordRegistry::names())],
            'operations.*.action' => ['required', Rule::in(['create', 'update', 'delete', 'dispatch', 'deliver', 'cancel'])],
            'operations.*.uuid' => ['required', 'uuid'],
            'operations.*.base_version' => ['nullable', 'integer', 'min:1'],
            'operations.*.payload' => ['nullable', 'array'],
            'operations.*.created_at' => ['nullable', 'date'],
        ];
    }
}
