<?php

namespace App\Console\Commands;

use App\Models\Inspection;
use App\Models\Setting;
use App\Services\Risk\RiskFeatureBuilder;
use App\Services\Risk\RuleBasedRiskEngine;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;

class ExportTrainingData extends Command
{
    protected $signature = 'catchtrace:export-training-data {path=../ml/data/training.csv}';

    protected $description = 'Write one labelled row per verified batch inspection for the Python training script';

    private const LABELS = ['good' => 'low', 'acceptable' => 'moderate', 'poor' => 'high', 'rejected' => 'high'];

    public function handle(RiskFeatureBuilder $builder, RuleBasedRiskEngine $rules): int
    {
        if (Setting::where('key', 'demo_data')->exists()) {
            $this->error('This database holds demonstration records. A model must never learn from invented data.');

            return self::FAILURE;
        }
        $path = base_path($this->argument('path'));
        is_dir(dirname($path)) || mkdir(dirname($path), recursive: true);
        $file = fopen($path, 'w');
        $rows = 0;
        foreach (Inspection::whereNotNull('verified_at')->whereNotNull('batch_id')->with('batch.species')->orderBy('id')->lazy() as $inspection) {
            if ($inspection->batch === null) {
                continue;
            }
            // Features stop at the moment of inspection and exclude the inspection itself.
            $features = $builder->build($inspection->batch, CarbonImmutable::parse($inspection->inspected_at), $inspection->id);
            // What the rules said at the time is never an input. The model has to beat it to be used.
            $row = ['batch_uuid' => $inspection->batch->uuid, ...$features, 'rules_level' => $rules->assess($features)['risk_level'], 'label' => self::LABELS[$inspection->grade]];
            if ($rows++ === 0) {
                fputcsv($file, array_keys($row), escape: '');
            }
            fputcsv($file, array_map(fn ($v) => is_bool($v) ? (int) $v : $v, $row), escape: '');
        }
        fclose($file);
        $this->info("Wrote {$rows} verified rows to {$path}.");

        return self::SUCCESS;
    }
}
