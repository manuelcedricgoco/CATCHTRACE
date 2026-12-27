<?php

namespace App\Http\Controllers\Api;

use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Http\Requests\SyncPushRequest;
use App\Models\SyncConflict;
use App\Models\SyncLog;
use App\Services\SyncService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SyncController extends Controller
{
    public function __construct(private SyncService $sync) {}

    public function push(SyncPushRequest $request): JsonResponse
    {
        return response()->json(['results' => $this->sync->push($request->validated('operations'), $request->user(), $request->validated('device_id'))]);
    }

    public function pull(Request $request): JsonResponse
    {
        $data = $request->validate(['cursor' => ['required', 'integer', 'min:0'], 'limit' => ['nullable', 'integer', 'between:1,1000'], 'device_id' => ['required', 'string', 'max:64']]);

        return response()->json($this->sync->pull((int) $data['cursor'], (int) ($data['limit'] ?? 500), $request->user(), $data['device_id']));
    }

    public function conflicts(Request $request): JsonResponse
    {
        $conflicts = $this->visibleConflicts($request)->with('user:id,name')->latest('id')->limit(100)->get();

        return response()->json(['data' => $conflicts->map(fn (SyncConflict $c) => [
            'uuid' => $c->uuid, 'entity' => $c->entity, 'action' => $c->action, 'record_uuid' => $c->record_uuid, 'status' => $c->status,
            'client_payload' => $c->client_payload, 'server_snapshot' => $c->server_snapshot, 'account' => $c->user->name,
            'created_at' => $c->created_at->format('Y-m-d\TH:i:s\Z'), 'resolved_at' => $c->resolved_at?->format('Y-m-d\TH:i:s\Z'),
        ])]);
    }

    public function resolve(Request $request, string $uuid): JsonResponse
    {
        $choice = $request->validate(['keep' => ['required', 'in:server,client']])['keep'];
        $conflict = $this->visibleConflicts($request)->where('uuid', $uuid)->firstOrFail();

        return response()->json(['record' => $this->sync->resolve($conflict, $choice)]);
    }

    public function logs(Request $request): JsonResponse
    {
        $logs = SyncLog::with('user:id,name')->when(! $request->user()->hasRole(Role::Administrator), fn ($q) => $q->where('user_id', $request->user()->id))->latest('id')->paginate(25);

        return response()->json(['data' => $logs->map(fn (SyncLog $l) => [...$l->only(['id', 'device_id', 'direction', 'received', 'applied', 'duplicates', 'conflicts', 'rejected', 'sent']), 'account' => $l->user->name, 'created_at' => $l->created_at->format('Y-m-d\TH:i:s\Z')]), 'meta' => ['current_page' => $logs->currentPage(), 'last_page' => $logs->lastPage(), 'total' => $logs->total()]]);
    }

    private function visibleConflicts(Request $request)
    {
        return SyncConflict::query()->when(! $request->user()->hasRole(Role::Administrator), fn ($q) => $q->where('user_id', $request->user()->id));
    }
}
