<?php

namespace App\Records;

use App\Enums\Role;
use App\Models\CatchBatch;
use App\Models\StorageFacility;
use App\Models\TemperatureLog;
use App\Services\ThresholdService;
use App\Support\Options;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TemperatureLogRecord extends RecordDefinition
{
    public function model(): string
    {
        return TemperatureLog::class;
    }

    public function permissions(): array
    {
        return ['create' => Role::cases(), 'delete' => [Role::Administrator]];
    }

    public function rules(?Model $record): array
    {
        return [
            'batch_uuid' => ['nullable', 'required_without:facility_uuid', 'uuid'],
            'facility_uuid' => ['nullable', 'uuid'],
            'celsius' => ['required', 'numeric', 'between:-60,60', 'decimal:0,2'],
            'measurement_point' => ['required', Rule::in(Options::MEASUREMENT_POINTS)],
            'method' => ['required', Rule::in(Options::METHODS)],
            'instrument' => ['nullable', 'required_if:method,sensor', 'string', 'max:120'],
            'measured_at' => self::pastDate(),
            'remarks' => ['nullable', 'string', 'max:2000'],
        ];
    }

    protected function messages(): array
    {
        return [...parent::messages(), 'batch_uuid.required_without' => 'Choose a batch, a storage facility or both.', 'instrument.required_if' => 'Name the sensor this reading came from.'];
    }

    protected function store(array $data, array $input): Model
    {
        $thresholds = app(ThresholdService::class);
        $batch = isset($data['batch_id']) ? CatchBatch::findOrFail($data['batch_id']) : null;
        if ($batch !== null && $data['measured_at']->lt($batch->caught_at)) {
            throw ValidationException::withMessages(['measured_at' => 'The reading is earlier than the catch time.']);
        }
        $reference = $batch !== null ? $thresholds->forBatch($batch) : $thresholds->forFacility(StorageFacility::findOrFail($data['facility_id']));
        $log = TemperatureLog::create([...$data,
            'threshold_id' => $reference?->id,
            'threshold_min' => $reference?->min_celsius,
            'threshold_max' => $reference?->max_celsius,
            'threshold_critical' => $reference?->critical_celsius,
            'evaluation' => $thresholds->evaluate((float) $data['celsius'], $reference),
        ]);
        $this->assess($batch?->id);

        return $log;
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
        return ['measured_at'];
    }

    public function fields(): array
    {
        return ['celsius', 'measurement_point', 'method', 'instrument', 'measured_at', 'threshold_min', 'threshold_max', 'threshold_critical', 'evaluation', 'remarks'];
    }
}
