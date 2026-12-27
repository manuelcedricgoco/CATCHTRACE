<?php

namespace App\Models;

use App\Models\Concerns\Syncable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DeliveryItem extends Model
{
    use Syncable;

    protected $table = 'delivery_items';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['quantity_kg' => 'float', 'delivered_quantity_kg' => 'float'];
    }

    public function delivery(): BelongsTo
    {
        return $this->belongsTo(Delivery::class);
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(CatchBatch::class, 'batch_id');
    }

    public function source(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'source_location_id');
    }
}
