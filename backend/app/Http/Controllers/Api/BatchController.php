<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\RecordResource;
use App\Models\CatchBatch;
use App\Models\Location;
use App\Records\RecordRegistry;
use App\Services\Risk\RiskAssessmentService;
use App\Services\StockService;
use Illuminate\Http\JsonResponse;

class BatchController extends Controller
{
    /** Everything known about a batch. Used when a scanned batch is not on the device yet. */
    public function trace(CatchBatch $batch, RecordRegistry $registry, StockService $stock): JsonResponse
    {
        $list = fn (string $entity, string $relation, string $order) => $registry->get($entity)->query()
            ->whereIn('id', $batch->{$relation}()->select('id'))->orderBy($order)->get()
            ->map(fn ($r) => $registry->get($entity)->present($r));
        $positions = $stock->positions($batch->id);
        $names = Location::withTrashed()->whereIn('id', $positions->pluck('location_id'))->get()->keyBy('id');

        return response()->json([
            'batch' => $registry->get('catch_batches')->present($batch),
            'positions' => $positions->map(fn ($p) => ['location_uuid' => $names[$p->location_id]->uuid, 'location_name' => $names[$p->location_id]->name, 'state' => $p->state, 'quantity_kg' => $p->quantity_kg])->values(),
            'movements' => $list('batch_movements', 'movements', 'moved_at'),
            'temperature_logs' => $list('temperature_logs', 'temperatureLogs', 'measured_at'),
            'handling_logs' => $list('handling_logs', 'handlingLogs', 'handled_at'),
            'inspections' => $list('inspections', 'inspections', 'inspected_at'),
            'risk_predictions' => $list('risk_predictions', 'predictions', 'predicted_at'),
        ]);
    }

    public function assess(CatchBatch $batch, RiskAssessmentService $risk): JsonResponse
    {
        return (new RecordResource($risk->assess($batch)))->response()->setStatusCode(201);
    }
}
