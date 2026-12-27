<?php

namespace App\Services;

use App\Exceptions\DomainRuleException;
use App\Models\SyncConflict;
use App\Models\SyncLog;
use App\Models\SyncOperation;
use App\Models\User;
use App\Records\RecordDefinition;
use App\Records\RecordRegistry;
use App\Support\SyncSequence;
use App\Support\WriteGate;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Applies changes made offline and hands out changes made elsewhere.
 *
 * Each operation has its own UUID, stored in the same transaction as its effect. Sending it again,
 * for example after a lost response, returns the first answer and changes nothing.
 */
class SyncService
{
    public function __construct(private RecordRegistry $registry, private RiskQueue $risk) {}

    /** @param list<array> $operations @return list<array> */
    public function push(array $operations, User $user, string $deviceId): array
    {
        $results = [];
        foreach ($operations as $operation) {
            try {
                $results[] = $this->apply($operation, $user, $deviceId);
            } catch (Throwable $e) {
                // Unknown failure: nothing was stored, so the device keeps the change and retries.
                report($e);
                $results[] = ['op_id' => $operation['op_id'], 'status' => 'error', 'code' => 'server_error', 'message' => 'The server could not process this change. It will be tried again.'];
            }
        }
        $this->risk->flush();

        $count = array_count_values(array_column($results, 'status'));
        SyncLog::create([
            'user_id' => $user->id, 'device_id' => $deviceId, 'direction' => 'push', 'received' => count($operations),
            'applied' => $count['applied'] ?? 0, 'duplicates' => $count['duplicate'] ?? 0,
            'conflicts' => $count['conflict'] ?? 0, 'rejected' => ($count['rejected'] ?? 0) + ($count['error'] ?? 0),
        ]);

        return $results;
    }

    private function apply(array $op, User $user, string $deviceId): array
    {
        try {
            return WriteGate::run(function () use ($op, $user, $deviceId) {
                // Checked inside the lock, so two copies of one request cannot both get through.
                $seen = SyncOperation::where('op_id', $op['op_id'])->first();
                if ($seen !== null) {
                    return $seen->user_id === $user->id
                        ? [...$seen->result, 'status' => $seen->status === 'applied' ? 'duplicate' : $seen->status]
                        : ['op_id' => $op['op_id'], 'status' => 'rejected', 'code' => 'forbidden', 'message' => 'This change belongs to another account.'];
                }
                $definition = $this->registry->get($op['entity']);
                $definition->authorize($op['action'], $user);
                $record = $definition->query()->withTrashed()->where('uuid', $op['uuid'])->first();

                return $this->execute($definition, $record, $op, $user, $deviceId);
            });
        } catch (ValidationException $e) {
            $error = ['code' => 'validation_failed', 'message' => $e->validator->errors()->first(), 'errors' => $e->errors()];
        } catch (DomainRuleException $e) {
            $error = ['code' => $e->rule, 'message' => $e->getMessage(), 'details' => $e->details];
        } catch (AuthorizationException $e) {
            $error = ['code' => 'forbidden', 'message' => $e->getMessage()];
        }

        return $this->remember($op, $user, $deviceId, 'rejected', $error);
    }

    private function execute(RecordDefinition $definition, ?Model $record, array $op, User $user, string $deviceId): array
    {
        $payload = $op['payload'] ?? [];

        if ($op['action'] === 'create') {
            // The record exists although this op_id is new: the device lost track, the data is safe.
            $record ??= $definition->create([...$payload, 'uuid' => $op['uuid']], $deviceId);

            return $this->remember($op, $user, $deviceId, 'applied', $this->success($definition, $record));
        }
        if ($record === null) {
            throw new DomainRuleException('not_found', 'This record does not exist on the server.');
        }
        if ($op['action'] === 'delete' && $record->trashed()) {
            return $this->remember($op, $user, $deviceId, 'applied', $this->success($definition, $record));
        }

        $guarded = in_array($op['action'], ['update', 'delete'], true);
        if ($record->trashed() || ($guarded && (int) ($op['base_version'] ?? 0) !== (int) $record->version)) {
            return $this->conflict($definition, $record, $op, $user, $deviceId);
        }

        match ($op['action']) {
            'update' => $definition->update($record, $payload),
            'delete' => $definition->delete($record),
            default => $definition->perform($op['action'], $record, $payload),
        };

        return $this->remember($op, $user, $deviceId, 'applied', $this->success($definition, $record));
    }

    private function success(RecordDefinition $definition, Model $record): array
    {
        $fresh = $definition->query()->withTrashed()->findOrFail($record->getKey());

        return ['server_id' => $fresh->id, 'version' => (int) $fresh->version, 'record' => $definition->present($fresh)];
    }

    /** Keeps both versions. The server copy stays in force until someone decides. */
    private function conflict(RecordDefinition $definition, Model $record, array $op, User $user, string $deviceId): array
    {
        $snapshot = $definition->present($record);
        $conflict = SyncConflict::create([
            'uuid' => (string) Str::uuid(), 'op_id' => $op['op_id'], 'user_id' => $user->id, 'device_id' => $deviceId,
            'entity' => $op['entity'], 'action' => $op['action'], 'record_uuid' => $op['uuid'],
            'base_version' => $op['base_version'] ?? null, 'server_version' => $record->version,
            'client_payload' => $op['payload'] ?? [], 'server_snapshot' => $snapshot,
        ]);

        return $this->remember($op, $user, $deviceId, 'conflict', [
            'code' => $record->trashed() ? 'deleted_on_server' : 'version_conflict',
            'message' => $record->trashed() ? 'This record was deleted on the server.' : 'This record was changed by someone else after you last synchronized.',
            'conflict_uuid' => $conflict->uuid, 'record' => $snapshot,
        ]);
    }

    private function remember(array $op, User $user, string $deviceId, string $status, array $result): array
    {
        $result = ['op_id' => $op['op_id'], 'status' => $status, ...$result];
        SyncOperation::firstOrCreate(['op_id' => $op['op_id']], [
            'user_id' => $user->id, 'device_id' => $deviceId, 'entity' => $op['entity'], 'action' => $op['action'],
            'record_uuid' => $op['uuid'], 'status' => $status, 'result' => $result, 'client_created_at' => isset($op['created_at']) ? \Carbon\CarbonImmutable::parse($op['created_at'])->utc() : null,
        ]);

        return $result;
    }

    /** @param string $choice "server" keeps the current record, "client" applies the device's version on top of it */
    public function resolve(SyncConflict $conflict, string $choice): array
    {
        $definition = $this->registry->get($conflict->entity);

        $record = WriteGate::run(function () use ($conflict, $choice, $definition) {
            $conflict->refresh();
            if ($conflict->status !== 'open') {
                throw new DomainRuleException('already_resolved', 'This conflict was already resolved.', status: 409);
            }
            $record = $definition->query()->withTrashed()->where('uuid', $conflict->record_uuid)->firstOrFail();
            if ($choice === 'client') {
                if ($record->trashed()) {
                    throw new DomainRuleException('deleted_on_server', 'The record was deleted, so your version cannot be applied. Keep the server version instead.');
                }
                $definition->authorize($conflict->action, auth()->user());
                $conflict->action === 'delete' ? $definition->delete($record) : $definition->update($record, $conflict->client_payload);
            }
            $conflict->update(['status' => "kept_{$choice}", 'resolved_by' => auth()->id(), 'resolved_at' => now()]);
            AuditService::write('conflict_resolved', 'Resolved a conflict on '.AuditService::describe($record).', keeping the '.($choice === 'client' ? 'version sent by the device' : 'version on the server'), $conflict->entity, $conflict->record_uuid);

            return $definition->query()->withTrashed()->findOrFail($record->getKey());
        });
        $this->risk->flush();

        return $definition->present($record);
    }

    /** Everything changed after $cursor, oldest first. */
    public function pull(int $cursor, int $limit, User $user, string $deviceId): array
    {
        // One transaction means one consistent snapshot across all tables.
        [$rows, $upper] = DB::transaction(function () use ($cursor, $limit) {
            $upper = SyncSequence::current();
            $rows = [];
            foreach (User::where('sync_seq', '>', $cursor)->where('sync_seq', '<=', $upper)->orderBy('sync_seq')->limit($limit + 1)->get() as $account) {
                $rows[] = ['seq' => $account->sync_seq, 'entity' => 'accounts', 'record' => RecordRegistry::presentAccount($account)];
            }
            foreach ($this->registry->all() as $entity => $definition) {
                $changed = $definition->query()->withTrashed()->where('sync_seq', '>', $cursor)->where('sync_seq', '<=', $upper)->orderBy('sync_seq')->limit($limit + 1)->get();
                foreach ($changed as $record) {
                    $rows[] = ['seq' => $record->sync_seq, 'entity' => $entity, 'record' => $definition->present($record)];
                }
            }

            return [$rows, $upper];
        });
        usort($rows, fn ($a, $b) => $a['seq'] <=> $b['seq']);
        $more = count($rows) > $limit;
        $rows = array_slice($rows, 0, $limit);
        if ($rows !== []) {
            SyncLog::create(['user_id' => $user->id, 'device_id' => $deviceId, 'direction' => 'pull', 'sent' => count($rows)]);
        }

        return [
            'records' => array_map(fn ($r) => ['entity' => $r['entity'], 'record' => $r['record']], $rows),
            'cursor' => $more ? end($rows)['seq'] : max($cursor, $upper),
            'has_more' => $more,
            'server_time' => now()->utc()->format('Y-m-d\TH:i:s\Z'),
        ];
    }
}
