<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\RecordResource;
use App\Records\RecordDefinition;
use App\Records\RecordRegistry;
use App\Services\RiskQueue;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/** REST access to every record type. Rules and permissions come from the record definition. */
class RecordController extends Controller
{
    public function __construct(private RecordRegistry $registry, private RiskQueue $risk) {}

    public function index(Request $request, string $entity): AnonymousResourceCollection
    {
        $definition = $this->registry->get($entity);
        $sortable = ['created_at', 'updated_at', ...$definition->fields()];
        $input = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'sort' => ['nullable', 'string', 'max:40'],
            'direction' => ['nullable', 'in:asc,desc'],
            'per_page' => ['nullable', 'integer', 'between:1,100'],
        ]);
        $query = $definition->query();
        if (filled($input['search'] ?? null) && $definition->searchable() !== []) {
            $query->whereAny($definition->searchable(), 'like', '%'.addcslashes($input['search'], '%_\\').'%');
        }
        foreach ($definition->references() as $field => [$column, , $model]) {
            $request->whenFilled($field, fn ($uuid) => $query->where($column, $model::where('uuid', $uuid)->value('id') ?? 0));
        }
        foreach (['status', 'type', 'is_active', 'evaluation', 'grade', 'risk_level'] as $filter) {
            if (in_array($filter, $definition->fields(), true)) {
                $request->whenFilled($filter, fn ($value) => $query->where($filter, $value));
            }
        }
        $sort = in_array($input['sort'] ?? '', $sortable, true) ? $input['sort'] : 'created_at';

        return RecordResource::collection($query->orderBy($sort, $input['direction'] ?? 'desc')->orderByDesc('id')->paginate($input['per_page'] ?? 25));
    }

    public function show(string $entity, string $uuid): RecordResource
    {
        return new RecordResource($this->find($this->registry->get($entity), $uuid));
    }

    public function store(Request $request, string $entity): JsonResponse
    {
        $definition = $this->registry->get($entity);
        $definition->authorize('create', $request->user());

        return $this->respond($definition, $definition->create($request->all(), $request->header('X-Device-Id')), 201);
    }

    public function update(Request $request, string $entity, string $uuid): JsonResponse
    {
        $definition = $this->registry->get($entity);
        $definition->authorize('update', $request->user());
        $record = $this->find($definition, $uuid);
        if ($request->filled('base_version') && $request->integer('base_version') !== (int) $record->version) {
            return response()->json(['message' => 'This record was changed by someone else.', 'code' => 'version_conflict', 'record' => $definition->present($record)], 409);
        }

        return $this->respond($definition, $definition->update($record, $request->all()));
    }

    public function destroy(Request $request, string $entity, string $uuid): JsonResponse
    {
        $definition = $this->registry->get($entity);
        $definition->authorize('delete', $request->user());
        $definition->delete($this->find($definition, $uuid));
        $this->risk->flush();

        return response()->json(null, 204);
    }

    public function perform(Request $request, string $entity, string $uuid, string $action): JsonResponse
    {
        $definition = $this->registry->get($entity);
        $definition->authorize($action, $request->user());

        return $this->respond($definition, $definition->perform($action, $this->find($definition, $uuid), $request->all()));
    }

    private function find(RecordDefinition $definition, string $uuid): Model
    {
        return $definition->query()->where('uuid', $uuid)->firstOrFail();
    }

    private function respond(RecordDefinition $definition, Model $record, int $status = 200): JsonResponse
    {
        $this->risk->flush();

        return (new RecordResource($definition->query()->findOrFail($record->getKey())))->response()->setStatusCode($status);
    }
}
