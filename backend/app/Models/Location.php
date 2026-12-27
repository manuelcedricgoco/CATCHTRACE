<?php

namespace App\Models;

use App\Models\Concerns\Syncable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Location extends Model
{
    use Syncable;

    protected $table = 'locations';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean', 'latitude' => 'float', 'longitude' => 'float', 'accuracy_m' => 'float'];
    }

    public function facility(): HasOne
    {
        return $this->hasOne(StorageFacility::class);
    }

    public function originBatches(): HasMany
    {
        return $this->hasMany(CatchBatch::class, 'origin_location_id');
    }

    public function landingBatches(): HasMany
    {
        return $this->hasMany(CatchBatch::class, 'landing_location_id');
    }

    public function deliveries(): HasMany
    {
        return $this->hasMany(Delivery::class, 'destination_location_id');
    }

    public function arrivals(): HasMany
    {
        return $this->hasMany(BatchMovement::class, 'destination_location_id');
    }
}
