<?php

namespace App\Services;

use App\Models\CatchBatch;
use App\Services\Risk\RiskAssessmentService;
use Throwable;

/** Collects batches touched during a request and assesses each one once, after the write commits. */
class RiskQueue
{
    /** @var array<int, true> */
    private array $batchIds = [];

    public function add(?int $batchId): void
    {
        if ($batchId !== null) {
            $this->batchIds[$batchId] = true;
        }
    }

    public function flush(): void
    {
        $ids = array_keys($this->batchIds);
        $this->batchIds = [];
        foreach (CatchBatch::whereIn('id', $ids)->get() as $batch) {
            try {
                app(RiskAssessmentService::class)->assess($batch);
            } catch (Throwable $e) {
                report($e); // A failed assessment must never undo or hide a saved record.
            }
        }
    }
}
