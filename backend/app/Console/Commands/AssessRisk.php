<?php

namespace App\Console\Commands;

use App\Models\CatchBatch;
use App\Services\Risk\RiskAssessmentService;
use Illuminate\Console\Command;

class AssessRisk extends Command
{
    protected $signature = 'catchtrace:assess-risk';

    protected $description = 'Reassess the deterioration risk of every batch that is not fully delivered';

    public function handle(RiskAssessmentService $risk): int
    {
        $count = 0;
        CatchBatch::where('status', '!=', 'delivered')->with('species')->chunkById(100, function ($batches) use ($risk, &$count) {
            foreach ($batches as $batch) {
                $risk->assess($batch, onlyIfChanged: true);
                $count++;
            }
        });
        $this->info("Assessed {$count} batches.");

        return self::SUCCESS;
    }
}
