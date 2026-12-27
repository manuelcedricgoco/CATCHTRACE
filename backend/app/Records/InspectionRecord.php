<?php

namespace App\Records;

use App\Enums\Role;
use App\Exceptions\DomainRuleException;
use App\Models\CatchBatch;
use App\Models\Inspection;
use App\Models\StorageFacility;
use App\Support\Options;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class InspectionRecord extends RecordDefinition
{
    public function model(): string
    {
        return Inspection::class;
    }

    public function permissions(): array
    {
        return ['create' => [Role::Administrator, Role::Inspector], 'delete' => [Role::Administrator], 'verify' => [Role::Administrator]];
    }

    public function rules(?Model $record): array
    {
        $sensory = ['nullable', Rule::in(Options::SENSORY)];

        return [
            'batch_uuid' => ['nullable', 'required_without:facility_uuid', 'uuid'],
            'facility_uuid' => ['nullable', 'uuid'],
            'inspected_at' => self::pastDate(),
            'grade' => ['required', Rule::in(Options::GRADES)],
            'odor' => $sensory,
            'eyes' => $sensory,
            'gills' => $sensory,
            'texture' => $sensory,
            'latitude' => ['nullable', 'required_with:longitude', 'numeric', 'between:-90,90'],
            'longitude' => ['nullable', 'required_with:latitude', 'numeric', 'between:-180,180'],
            'remarks' => ['nullable', 'required_if:grade,poor,rejected', 'string', 'max:2000'],
        ];
    }

    protected function messages(): array
    {
        return [...parent::messages(), 'batch_uuid.required_without' => 'Choose the batch or facility you inspected.', 'remarks.required_if' => 'Explain why the grade is poor or rejected.'];
    }

    protected function store(array $data, array $input): Model
    {
        $batch = isset($data['batch_id']) ? CatchBatch::findOrFail($data['batch_id']) : null;
        if ($batch !== null && $data['inspected_at']->lt($batch->caught_at)) {
            throw ValidationException::withMessages(['inspected_at' => 'The inspection is earlier than the catch time.']);
        }
        $inspection = Inspection::create($data);
        $this->assess($batch?->id);

        return $inspection;
    }

    /** Marks an inspection as a trusted label for model training. */
    protected function actionVerify(Inspection $inspection, array $input): Inspection
    {
        if ($inspection->batch_id === null) {
            throw new DomainRuleException('not_a_batch_inspection', 'Only batch inspections can be used for training.');
        }
        $verified = filter_var($input['verified'] ?? true, FILTER_VALIDATE_BOOL);
        $inspection->update(['verified_at' => $verified ? now() : null, 'verified_by' => $verified ? auth()->id() : null]);

        return $inspection;
    }

    protected function remove(Model $record): void
    {
        parent::remove($record);
        $this->assess($record->batch_id);
    }

    public function references(): array
    {
        return ['batch_uuid' => ['batch_id', 'batch', CatchBatch::class], 'facility_uuid' => ['facility_id', 'facility', StorageFacility::class]];
    }

    public function dates(): array
    {
        return ['inspected_at'];
    }

    public function fields(): array
    {
        return ['inspected_at', 'grade', 'odor', 'eyes', 'gills', 'texture', 'latitude', 'longitude', 'remarks', 'verified_at'];
    }
}
