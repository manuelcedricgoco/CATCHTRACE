<?php

namespace App\Models;

use App\Models\Concerns\Syncable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Inspection extends Model
{
    use Syncable;

    protected $table = 'inspections';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['inspected_at' => 'datetime', 'verified_at' => 'datetime', 'latitude' => 'float', 'longitude' => 'float'];
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(CatchBatch::class, 'batch_id');
    }

    public function facility(): BelongsTo
    {
        return $this->belongsTo(StorageFacility::class, 'facility_id');
    }

    public function verifier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }
}
