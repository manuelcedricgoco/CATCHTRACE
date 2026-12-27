<?php

namespace App\Models;

use App\Models\Concerns\Syncable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class FishSpecies extends Model
{
    use Syncable;

    protected $table = 'fish_species';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean', 'histamine_forming' => 'boolean', 'ice_shelf_life_days' => 'float'];
    }

    public function thresholds(): HasMany
    {
        return $this->hasMany(TemperatureThreshold::class, 'species_id');
    }

    public function batches(): HasMany
    {
        return $this->hasMany(CatchBatch::class, 'species_id');
    }
}
