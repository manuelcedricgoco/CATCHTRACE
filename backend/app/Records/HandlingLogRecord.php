<?php

namespace App\Records;

use App\Enums\Role;
use App\Models\CatchBatch;
use App\Models\HandlingLog;
use App\Models\Location;
use App\Support\Options;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class HandlingLogRecord extends RecordDefinition
{
    public function model(): string
    {
        return HandlingLog::class;
    }

    public function permissions(): array
    {
        return ['create' => Role::cases(), 'delete' => [Role::Administrator]];
    }

    public function rules(?Model $record): array
    {
        return [
            'batch_uuid' => ['required', 'uuid'],
            'activity' => ['required', Rule::in(Options::HANDLING_ACTIVITIES)],
            'condition' => ['required', Rule::in(Options::HANDLING_CONDITIONS)],
            'handled_at' => self::pastDate(),
            'location_uuid' => ['nullable', 'uuid'],
            'remarks' => ['nullable', 'required_if:condition,needs_attention', 'string', 'max:2000'],
        ];
    }

    protected function messages(): array
    {
        return [...parent::messages(), 'remarks.required_if' => 'Describe what needs attention.'];
    }

    protected function store(array $data, array $input): Model
    {
        if ($data['handled_at']->lt(CatchBatch::findOrFail($data['batch_id'])->caught_at)) {
            throw ValidationException::withMessages(['handled_at' => 'The activity is earlier than the catch time.']);
        }
        $log = HandlingLog::create($data);
        $this->assess($log->batch_id);

        return $log;
    }

    public function references(): array
    {
        return ['batch_uuid' => ['batch_id', 'batch', CatchBatch::class], 'location_uuid' => ['location_id', 'location', Location::class]];
    }

    public function dates(): array
    {
        return ['handled_at'];
    }

    public function fields(): array
    {
        return ['activity', 'condition', 'handled_at', 'remarks'];
    }
}
