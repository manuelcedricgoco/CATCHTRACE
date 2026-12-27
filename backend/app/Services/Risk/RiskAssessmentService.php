<?php

namespace App\Services\Risk;

use App\Models\CatchBatch;
use App\Models\RiskPrediction;
use App\Services\SettingsService;
use App\Support\WriteGate;
use Throwable;

class RiskAssessmentService
{
    public function __construct(
        private RiskFeatureBuilder $features,
        private RuleBasedRiskEngine $rules,
        private MachineLearningRiskEngine $model,
        private SettingsService $settings,
    ) {}

    /** @param bool $onlyIfChanged skips storing a result that says the same as the last one */
    public function assess(CatchBatch $batch, bool $onlyIfChanged = false): RiskPrediction
    {
        $features = $this->features->build($batch->loadMissing('species'));
        $result = $this->run($features);

        return WriteGate::run(function () use ($batch, $features, $result, $onlyIfChanged) {
            $last = $batch->predictions()->orderByDesc('predicted_at')->orderByDesc('id')->first();
            if ($onlyIfChanged && $last !== null && $last->risk_level === $result['risk_level'] && $last->engine === $result['engine'] && abs($last->score - $result['score']) < 1) {
                return $last;
            }

            return RiskPrediction::create([...$result, 'batch_id' => $batch->id, 'inputs' => $features, 'data_completeness' => $features['data_completeness'], 'predicted_at' => now()]);
        });
    }

    private function run(array $features): array
    {
        if ($this->settings->get('risk_engine') === 'machine_learning') {
            try {
                return $this->model->assess($features);
            } catch (Throwable $e) {
                report($e); // Falls back to rules. The stored result always names the engine that made it.
            }
        }

        return $this->rules->assess($features);
    }
}
