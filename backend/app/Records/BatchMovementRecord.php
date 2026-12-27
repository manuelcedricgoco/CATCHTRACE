<?php

namespace App\Records;

use App\Enums\MovementType;
use App\Enums\Role;
use App\Models\BatchMovement;
use App\Models\CatchBatch;
use App\Models\DeliveryItem;
use App\Models\Location;
use App\Services\MovementService;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;

/** Movements are a ledger: they can be added, never edited or deleted. */
class BatchMovementRecord extends RecordDefinition
{
    public function model(): string
    {
        return BatchMovement::class;
    }

    public function permissions(): array
    {
        return ['create' => [Role::Administrator, Role::Operator]];
    }

    public function rules(?Model $record): array
    {
        return [
            'batch_uuid' => ['required', 'uuid'],
            'type' => ['required', Rule::in(MovementType::manual())],
            'source_location_uuid' => ['required', 'uuid'],
            'destination_location_uuid' => ['required', 'uuid'],
            'quantity_kg' => ['required', 'numeric', 'gt:0', 'max:1000000', 'decimal:0,3'],
            'moved_at' => self::pastDate(),
            'capacity_override' => ['sometimes', 'boolean'],
            'override_reason' => ['nullable', 'required_if_accepted:capacity_override', 'string', 'max:255'],
            'remarks' => ['nullable', 'string', 'max:2000'],
        ];
    }

    protected function messages(): array
    {
        return [...parent::messages(), 'type.in' => 'Record dispatch and delivery through a delivery record.'];
    }

    protected function store(array $data, array $input): Model
    {
        return app(MovementService::class)->record(CatchBatch::findOrFail($data['batch_id']), $data);
    }

    public function references(): array
    {
        return [
            'batch_uuid' => ['batch_id', 'batch', CatchBatch::class],
            'source_location_uuid' => ['source_location_id', 'source', Location::class],
            'destination_location_uuid' => ['destination_location_id', 'destination', Location::class],
            'delivery_item_uuid' => ['delivery_item_id', 'deliveryItem', DeliveryItem::class],
        ];
    }

    public function dates(): array
    {
        return ['moved_at'];
    }

    public function fields(): array
    {
        return ['type', 'quantity_kg', 'moved_at', 'capacity_override', 'override_reason', 'remarks'];
    }
}
