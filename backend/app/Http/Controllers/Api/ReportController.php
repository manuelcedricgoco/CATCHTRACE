<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ReportRequest;
use App\Services\AuditService;
use App\Services\Reports\ReportBuilder;
use App\Services\Reports\ReportCatalog;
use App\Services\Reports\ReportExporter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class ReportController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return response()->json(['data' => collect(ReportCatalog::for($request->user()))->map(fn ($r, $key) => ['key' => $key, 'title' => $r['title'], 'description' => $r['description'], 'filters' => $r['filters']])->values()]);
    }

    public function show(ReportRequest $request, string $report, ReportBuilder $builder): JsonResponse
    {
        return response()->json($builder->build($report, $request->validated()));
    }

    public function export(ReportRequest $request, string $report, ReportBuilder $builder, ReportExporter $exporter): Response
    {
        $format = $request->validated('format', 'pdf');
        $data = $builder->build($report, $request->validated());
        $content = $exporter->{$format}($data, $request->user()->name);
        AuditService::write('report_exported', "Exported the {$data['title']} report as ".strtoupper($format));

        return response($content, 200, [
            'Content-Type' => $format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => "attachment; filename=\"catchtrace-{$report}-{$data['period']['from']}-to-{$data['period']['to']}.{$format}\"",
        ]);
    }
}
