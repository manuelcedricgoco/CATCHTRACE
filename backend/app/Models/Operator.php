<?php

namespace App\Models;

use App\Models\Concerns\Syncable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Operator extends Model
{
    use Syncable;

    protected $table = 'operators';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }

    public function vessels(): HasMany
    {
        return $this->hasMany(Vessel::class);
    }

    public function batches(): HasMany
    {
        return $this->hasMany(CatchBatch::class);
    }
}
