<?php

namespace App\Records;

use App\Models\CatchBatch;
use App\Models\Delivery;
use App\Models\DeliveryItem;
use App\Models\Location;
use Illuminate\Database\Eloquent\Model;

/** Read-only on its own. Lines change through their delivery. */
class DeliveryItemRecord extends RecordDefinition
{
    public function model(): string
    {
        return DeliveryItem::class;
    }

    public function rules(?Model $record): array
    {
        return [];
    }

    public function references(): array
    {
        return [
            'delivery_uuid' => ['delivery_id', 'delivery', Delivery::class],
            'batch_uuid' => ['batch_id', 'batch', CatchBatch::class],
            'source_location_uuid' => ['source_location_id', 'source', Location::class],
        ];
    }

    public function fields(): array
    {
        return ['quantity_kg', 'delivered_quantity_kg'];
    }
}
