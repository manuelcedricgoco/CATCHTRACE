<?php

namespace App\Models;

use App\Models\Concerns\Syncable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CatchBatch extends Model
{
    use Syncable;

    protected $table = 'catch_batches';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['caught_at' => 'datetime', 'quantity_kg' => 'float'];
    }

    public function species(): BelongsTo
    {
        return $this->belongsTo(FishSpecies::class, 'species_id');
    }

    public function operator(): BelongsTo
    {
        return $this->belongsTo(Operator::class);
    }

    public function vessel(): BelongsTo
    {
        return $this->belongsTo(Vessel::class);
    }

    public function origin(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'origin_location_id');
    }

    public function landing(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'landing_location_id');
    }

    public function movements(): HasMany
    {
        return $this->hasMany(BatchMovement::class, 'batch_id');
    }

    public function temperatureLogs(): HasMany
    {
        return $this->hasMany(TemperatureLog::class, 'batch_id');
    }

    public function handlingLogs(): HasMany
    {
        return $this->hasMany(HandlingLog::class, 'batch_id');
    }

    public function inspections(): HasMany
    {
        return $this->hasMany(Inspection::class, 'batch_id');
    }

    public function deliveryItems(): HasMany
    {
        return $this->hasMany(DeliveryItem::class, 'batch_id');
    }

    public function predictions(): HasMany
    {
        return $this->hasMany(RiskPrediction::class, 'batch_id');
    }
}
