<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

/**
 * Hands out the ever-increasing number that orders synchronized changes.
 *
 * The counter row stays locked until the surrounding transaction commits, so numbers become
 * visible strictly in order and a device that pulls "everything after N" cannot miss a change.
 */
final class SyncSequence
{
    public static function lock(string $name = 'records'): int
    {
        return (int) DB::table('sync_sequences')->where('name', $name)->lockForUpdate()->value('value');
    }

    public static function next(string $name = 'records'): int
    {
        $next = self::lock($name) + 1;
        DB::table('sync_sequences')->where('name', $name)->update(['value' => $next]);

        return $next;
    }

    public static function current(string $name = 'records'): int
    {
        return (int) DB::table('sync_sequences')->where('name', $name)->value('value');
    }
}
