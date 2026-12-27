<?php

namespace App\Support;

use Closure;
use Illuminate\Support\Facades\DB;

/**
 * Runs a business write in one transaction, one writer at a time.
 *
 * Quantity and capacity checks read several rows before writing. Taking the same lock first in
 * every write removes races and lock-order deadlocks. With at most three accounts the cost is nil.
 */
final class WriteGate
{
    public static function run(Closure $work): mixed
    {
        return DB::transaction(function () use ($work) {
            SyncSequence::lock();

            return $work();
        }, 3);
    }
}
