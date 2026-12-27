<?php

namespace App\Services;

use App\Models\AuditLog;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class AuditService
{
    private const HIDDEN = ['id', 'password', 'remember_token', 'sync_seq', 'updated_at', 'created_at', 'account_slot'];

    private const NAMES = [
        'fish_species' => 'species', 'catch_batches' => 'batch', 'storage_facilities' => 'storage facility', 'temperature_thresholds' => 'temperature reference',
        'batch_movements' => 'movement of', 'temperature_logs' => 'temperature reading of', 'handling_logs' => 'handling record of', 'inspections' => 'inspection of', 'delivery_items' => 'delivery line for',
    ];

    public static function recordChange(string $action, Model $record): void
    {
        $new = $action === 'updated' ? $record->getChanges() : $record->getAttributes();
        $new = array_diff_key($new, array_flip(self::HIDDEN));
        if ($action === 'updated' && $new === []) {
            return;
        }
        $old = $action === 'created' ? null : array_intersect_key($record->getRawOriginal(), $new);

        self::write(
            action: $action,
            entity: $record->getTable(),
            uuid: $record->uuid ?? null,
            summary: ucfirst($action).' '.self::describe($record),
            old: $old,
            new: $action === 'deleted' ? null : $new,
        );
    }

    /** What a person would call the record, such as "batch MBO-261227-N22K7". */
    public static function describe(Model $record): string
    {
        return (self::NAMES[$record->getTable()] ?? Str::of($record->getTable())->singular()->replace('_', ' ')).' '.self::nameOf($record);
    }

    public static function write(string $action, string $summary, ?string $entity = null, ?string $uuid = null, ?array $old = null, ?array $new = null, ?int $userId = null): void
    {
        AuditLog::create([
            'user_id' => $userId ?? auth()->id(),
            'action' => $action,
            'entity' => $entity,
            'record_uuid' => $uuid,
            'summary' => Str::limit($summary, 250),
            'old_values' => $old,
            'new_values' => $new,
            'ip_address' => request()?->ip(),
            'device_id' => Str::limit((string) request()?->header('X-Device-Id'), 64, '') ?: null,
        ]);
    }

    private static function nameOf(Model $record): string
    {
        foreach (['batch_code', 'delivery_code', 'code', 'common_name', 'name'] as $key) {
            if (filled($record->getAttribute($key))) {
                return (string) $record->getAttribute($key);
            }
        }

        // Readings, movements and inspections are known by the batch or facility they belong to.
        foreach (['batch_id' => ['catch_batches', 'batch_code'], 'facility_id' => ['storage_facilities', 'name']] as $key => [$table, $column]) {
            if ($id = $record->getAttribute($key)) {
                return (string) DB::table($table)->where('id', $id)->value($column);
            }
        }

        return Str::substr((string) $record->getAttribute('uuid'), 0, 8);
    }
}
