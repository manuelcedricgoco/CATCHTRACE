<?php

namespace App\Models;

use App\Models\Concerns\Syncable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RiskPrediction extends Model
{
    use Syncable;

    protected $table = 'risk_predictions';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['factors' => 'array', 'inputs' => 'array', 'predicted_at' => 'datetime', 'score' => 'float', 'probability' => 'float', 'data_completeness' => 'float'];
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(CatchBatch::class, 'batch_id');
    }

    /** Assessments are system output and keep their own history. */
    protected function audited(): bool
    {
        return false;
    }
}
