<?php

namespace App\Models;

use App\Models\Concerns\Syncable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TemperatureLog extends Model
{
    use Syncable;

    protected $table = 'temperature_logs';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['measured_at' => 'datetime', 'celsius' => 'float', 'threshold_min' => 'float', 'threshold_max' => 'float', 'threshold_critical' => 'float'];
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(CatchBatch::class, 'batch_id');
    }

    public function facility(): BelongsTo
    {
        return $this->belongsTo(StorageFacility::class, 'facility_id');
    }
}
