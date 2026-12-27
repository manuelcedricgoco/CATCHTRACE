<?php

namespace App\Models\Concerns;

use App\Models\User;
use App\Services\AuditService;
use App\Support\SyncSequence;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Str;

/**
 * Gives a record its public UUID, edit version, sync position and audit trail.
 *
 * "version" changes only when a person edits the record, so a status change caused by a movement
 * does not make someone else's offline edit look like a conflict. "sync_seq" changes every time.
 */
trait Syncable
{
    use SoftDeletes;

    public static function bootSyncable(): void
    {
        static::creating(function (self $record) {
            $record->uuid ??= (string) Str::uuid();
            $record->version ??= 1;
            $record->created_by ??= auth()->id();
            $record->sync_seq = SyncSequence::next();
        });

        static::updating(function (self $record) {
            if (array_diff(array_keys($record->getDirty()), $record->derivedColumns()) !== []) {
                $record->version++;
            }
            $record->sync_seq = SyncSequence::next();
        });

        static::created(fn (self $record) => $record->audited() && AuditService::recordChange('created', $record));
        static::updated(fn (self $record) => $record->audited() && AuditService::recordChange('updated', $record));
        static::deleted(function (self $record) {
            // Soft deletes skip the "updating" event, so the tombstone is stamped here.
            $record->newQueryWithoutScopes()->whereKey($record->getKey())->toBase()->update([
                'sync_seq' => SyncSequence::next(),
                'version' => $record->version + 1,
            ]);
            if ($record->audited()) {
                AuditService::recordChange('deleted', $record);
            }
        });
    }

    /** Columns the system maintains. Changing only these is not a user edit. @return list<string> */
    protected function derivedColumns(): array
    {
        return ['status', 'updated_at', 'sync_seq'];
    }

    protected function audited(): bool
    {
        return true;
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function getRouteKeyName(): string
    {
        return 'uuid';
    }
}
