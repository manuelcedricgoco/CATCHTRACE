<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Services\Risk\MachineLearningRiskEngine;
use App\Services\Risk\RuleBasedRiskEngine;
use App\Services\SettingsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class AdministrationController extends Controller
{
    public function __construct(private SettingsService $settings) {}

    public function settings(): JsonResponse
    {
        Gate::authorize('administer');

        return response()->json($this->settings->all());
    }

    public function updateSettings(Request $request, MachineLearningRiskEngine $model): JsonResponse
    {
        Gate::authorize('administer');
        if ($request->input('risk_engine') === 'machine_learning' && ! ($model->status()['ready'] ?? false)) {
            throw ValidationException::withMessages(['risk_engine' => $model->status()['reason'] ?? 'No evaluated model is available.']);
        }

        return response()->json($this->settings->update($request->all()));
    }

    /** Which engine is in use, and whether a trained model could be. */
    public function riskStatus(MachineLearningRiskEngine $model): JsonResponse
    {
        return response()->json([
            'active_engine' => $this->settings->get('risk_engine'),
            'rules_version' => RuleBasedRiskEngine::VERSION,
            'model' => $model->status(),
        ]);
    }

    public function auditLogs(Request $request): JsonResponse
    {
        Gate::authorize('administer');
        $input = $request->validate(['search' => ['nullable', 'string', 'max:100'], 'action' => ['nullable', 'string', 'max:40'], 'per_page' => ['nullable', 'integer', 'between:1,100']]);
        $logs = AuditLog::with('user:id,name')
            ->when($input['search'] ?? null, fn ($q, $s) => $q->where('summary', 'like', '%'.addcslashes($s, '%_\\').'%'))
            ->when($input['action'] ?? null, fn ($q, $a) => $q->where('action', $a))
            ->latest('id')->paginate($input['per_page'] ?? 25);

        return response()->json([
            'data' => $logs->map(fn (AuditLog $l) => [...$l->only(['id', 'action', 'entity', 'record_uuid', 'summary', 'old_values', 'new_values', 'device_id']), 'account' => $l->user?->name, 'created_at' => $l->created_at->format('Y-m-d\TH:i:s\Z')]),
            'meta' => ['current_page' => $logs->currentPage(), 'last_page' => $logs->lastPage(), 'total' => $logs->total()],
        ]);
    }
}
