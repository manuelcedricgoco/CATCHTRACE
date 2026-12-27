<?php

use App\Http\Controllers\Api\AccountController;
use App\Http\Controllers\Api\AdministrationController;
use App\Http\Controllers\Api\AttachmentController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BatchController;
use App\Http\Controllers\Api\RecordController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\SyncController;
use App\Records\RecordRegistry;
use Illuminate\Support\Facades\Route;

Route::get('health', fn () => response()->json(['status' => 'ok']));
Route::get('auth/status', [AuthController::class, 'status']);
Route::middleware('throttle:login')->group(function () {
    Route::post('auth/setup', [AuthController::class, 'setup'])->name('auth.setup');
    Route::post('auth/login', [AuthController::class, 'login']);
});

Route::middleware(['auth:sanctum', 'active'])->group(function () {
    Route::get('auth/me', [AuthController::class, 'me']);
    Route::post('auth/logout', [AuthController::class, 'logout']);
    Route::put('auth/password', [AuthController::class, 'changePassword']);

    Route::get('accounts', [AccountController::class, 'index']);
    Route::post('accounts', [AccountController::class, 'store']);
    Route::patch('accounts/{account}', [AccountController::class, 'update']);
    Route::put('accounts/{account}/active', [AccountController::class, 'setActive']);

    Route::post('sync/push', [SyncController::class, 'push']);
    Route::get('sync/pull', [SyncController::class, 'pull']);
    Route::get('sync/logs', [SyncController::class, 'logs']);
    Route::get('sync/conflicts', [SyncController::class, 'conflicts']);
    Route::post('sync/conflicts/{uuid}/resolve', [SyncController::class, 'resolve'])->whereUuid('uuid');

    Route::post('attachments', [AttachmentController::class, 'store']);
    Route::get('attachments/{attachment}/file', [AttachmentController::class, 'show']);

    Route::get('catch_batches/{batch}/trace', [BatchController::class, 'trace']);
    Route::post('catch_batches/{batch}/risk', [BatchController::class, 'assess']);
    Route::get('risk/status', [AdministrationController::class, 'riskStatus']);

    Route::get('reports', [ReportController::class, 'index']);
    Route::get('reports/{report}', [ReportController::class, 'show']);
    Route::get('reports/{report}/export', [ReportController::class, 'export']);

    Route::get('settings', [AdministrationController::class, 'settings']);
    Route::put('settings', [AdministrationController::class, 'updateSettings']);
    Route::get('audit-logs', [AdministrationController::class, 'auditLogs']);

    Route::post('{entity}/{uuid}/{action}', [RecordController::class, 'perform'])->whereIn('entity', ['deliveries', 'inspections'])->whereIn('action', ['dispatch', 'deliver', 'cancel', 'verify'])->whereUuid('uuid');
    Route::controller(RecordController::class)->whereIn('entity', RecordRegistry::names())->whereUuid('uuid')->group(function () {
        Route::get('{entity}', 'index');
        Route::post('{entity}', 'store');
        Route::get('{entity}/{uuid}', 'show');
        Route::match(['put', 'patch'], '{entity}/{uuid}', 'update');
        Route::delete('{entity}/{uuid}', 'destroy');
    });
});
