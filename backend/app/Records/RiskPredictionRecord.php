<?php

namespace App\Records;

use App\Models\CatchBatch;
use App\Models\RiskPrediction;
use Illuminate\Database\Eloquent\Model;

/** Read-only. Assessments are produced by the risk engine. */
class RiskPredictionRecord extends RecordDefinition
{
    public function model(): string
    {
        return RiskPrediction::class;
    }

    public function rules(?Model $record): array
    {
        return [];
    }

    public function references(): array
    {
        return ['batch_uuid' => ['batch_id', 'batch', CatchBatch::class]];
    }

    public function fields(): array
    {
        return ['engine', 'model_version', 'risk_level', 'score', 'probability', 'data_completeness', 'factors', 'inputs', 'predicted_at'];
    }
}
