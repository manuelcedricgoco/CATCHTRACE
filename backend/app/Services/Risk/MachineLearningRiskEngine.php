<?php

namespace App\Services\Risk;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/** Asks the local Python service, which only serves a model that passed evaluation. */
class MachineLearningRiskEngine implements RiskEngine
{
    public function status(): array
    {
        try {
            return Http::timeout(2)->connectTimeout(1)->get(config('services.ml.url').'/status')->throw()->json();
        } catch (\Throwable) {
            return ['ready' => false, 'reason' => 'The prediction service is not running.'];
        }
    }

    public function assess(array $features): array
    {
        $result = Http::timeout(4)->connectTimeout(1)->post(config('services.ml.url').'/predict', ['features' => $features])->throw()->json();
        $p = $result['probabilities'] ?? null;
        if (! is_array($p) || ! isset($result['risk_level'], $result['model_version'], $p[$result['risk_level']])) {
            throw new RuntimeException('Unexpected answer from the prediction service.');
        }

        return [
            'engine' => 'machine_learning',
            'model_version' => $result['model_version'],
            'risk_level' => $result['risk_level'],
            'score' => round(50 * ($p['moderate'] ?? 0) + 100 * ($p['high'] ?? 0), 2),
            'probability' => round($p[$result['risk_level']], 4),
            'factors' => $result['factors'] ?? [],
        ];
    }
}
