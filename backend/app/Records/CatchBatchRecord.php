<?php

namespace App\Records;

use App\Enums\Role;
use App\Exceptions\DomainRuleException;
use App\Models\CatchBatch;
use App\Models\FishSpecies;
use App\Models\Location;
use App\Models\Operator;
use App\Models\Vessel;
use App\Services\MovementService;
use App\Support\Options;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class CatchBatchRecord extends RecordDefinition
{
    /** Facts about the catch that movements and stock depend on. */
    private const LOCKED_AFTER_MOVEMENT = ['caught_at', 'quantity_kg', 'origin_location_id', 'landing_location_id'];

    public function model(): string
    {
        return CatchBatch::class;
    }

    public function permissions(): array
    {
        return ['create' => [Role::Administrator, Role::Operator], 'update' => [Role::Administrator, Role::Operator], 'delete' => [Role::Administrator]];
    }

    public function rules(?Model $record): array
    {
        return [
            'batch_code' => ['sometimes', 'required', 'string', 'regex:/^MBO-\d{6}-[0-9A-Z]{5}$/', Rule::unique('catch_batches')->ignore($record)],
            'species_uuid' => ['required', 'uuid'],
            'operator_uuid' => ['required', 'uuid'],
            'vessel_uuid' => ['nullable', 'uuid'],
            'caught_at' => self::pastDate(),
            'quantity_kg' => ['required', 'numeric', 'gt:0', 'max:1000000', 'decimal:0,3'],
            'origin_location_uuid' => ['required', 'uuid'],
            'landing_location_uuid' => ['required', 'uuid'],
            'product_condition' => ['required', Rule::in(Options::PRODUCT_CONDITIONS)],
            'remarks' => ['nullable', 'string', 'max:2000'],
        ];
    }

    protected function check(array $data, ?Model $record): void
    {
        if (Location::find($data['origin_location_id'])?->type !== 'catch_area') {
            throw ValidationException::withMessages(['origin_location_uuid' => 'Choose a catch area.']);
        }
        if (Location::find($data['landing_location_id'])?->type !== 'landing_site') {
            throw ValidationException::withMessages(['landing_location_uuid' => 'Choose a landing site.']);
        }
        if (($data['vessel_id'] ?? null) !== null && Vessel::find($data['vessel_id'])?->operator_id !== $data['operator_id']) {
            throw ValidationException::withMessages(['vessel_uuid' => 'This vessel belongs to a different operator.']);
        }
    }

    protected function store(array $data, array $input): Model
    {
        $this->check($data, null);
        $twin = CatchBatch::where('operator_id', $data['operator_id'])->where('species_id', $data['species_id'])
            ->where('caught_at', $data['caught_at'])->where('quantity_kg', $data['quantity_kg'])->first();
        if ($twin !== null && ! filter_var($input['confirm_duplicate'] ?? false, FILTER_VALIDATE_BOOL)) {
            throw new DomainRuleException('possible_duplicate', "Batch {$twin->batch_code} has the same operator, species, catch time and quantity.", ['batch_uuid' => $twin->uuid, 'batch_code' => $twin->batch_code]);
        }
        $data['batch_code'] ??= 'MBO-'.$data['caught_at']->setTimezone('Asia/Manila')->format('ymd').'-'.strtoupper(Str::random(5));
        $batch = CatchBatch::create($data);
        app(MovementService::class)->register($batch, $input['movement_uuid'] ?? null);

        return $batch;
    }

    protected function change(Model $record, array $data, array $input): Model
    {
        $this->check($data, $record);
        $record->fill($data);
        $opening = $record->movements()->where('type', 'registration')->firstOrFail();
        if ($record->isDirty(self::LOCKED_AFTER_MOVEMENT)) {
            if ($record->movements()->where('type', '!=', 'registration')->exists() || $record->deliveryItems()->exists()) {
                throw new DomainRuleException('batch_locked', 'Catch time, quantity and locations cannot change after the batch has moved.');
            }
            $opening->update(['quantity_kg' => $record->quantity_kg, 'moved_at' => $record->caught_at, 'destination_location_id' => $record->origin_location_id]);
        }
        $record->save();
        $this->assess($record->id);

        return $record;
    }

    protected function remove(Model $record): void
    {
        if ($record->movements()->where('type', '!=', 'registration')->exists()) {
            throw new DomainRuleException('in_use', 'This batch has already moved. Its history must be kept.');
        }
        $record->movements()->get()->each->delete();
        $record->delete();
    }

    public function dependents(): array
    {
        return ['temperatureLogs' => 'temperature records', 'inspections' => 'inspections', 'handlingLogs' => 'handling records', 'deliveryItems' => 'deliveries'];
    }

    public function references(): array
    {
        return [
            'species_uuid' => ['species_id', 'species', FishSpecies::class],
            'operator_uuid' => ['operator_id', 'operator', Operator::class],
            'vessel_uuid' => ['vessel_id', 'vessel', Vessel::class],
            'origin_location_uuid' => ['origin_location_id', 'origin', Location::class],
            'landing_location_uuid' => ['landing_location_id', 'landing', Location::class],
        ];
    }

    public function dates(): array
    {
        return ['caught_at'];
    }

    public function fields(): array
    {
        return ['batch_code', 'caught_at', 'quantity_kg', 'product_condition', 'status', 'remarks'];
    }

    public function searchable(): array
    {
        return ['batch_code'];
    }
}
