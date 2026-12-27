<?php

namespace App\Models;

use App\Models\Concerns\Syncable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BatchMovement extends Model
{
    use Syncable;

    protected $table = 'batch_movements';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['moved_at' => 'datetime', 'quantity_kg' => 'float', 'capacity_override' => 'boolean'];
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(CatchBatch::class, 'batch_id');
    }

    public function source(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'source_location_id');
    }

    public function destination(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'destination_location_id');
    }

    public function deliveryItem(): BelongsTo
    {
        return $this->belongsTo(DeliveryItem::class);
    }
}
