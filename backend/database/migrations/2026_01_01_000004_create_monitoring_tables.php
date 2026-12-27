<?php

use App\Support\SyncColumns;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('temperature_logs', function (Blueprint $table) {
            $table->id();
            SyncColumns::add($table);
            $table->foreignId('batch_id')->nullable()->constrained('catch_batches')->restrictOnDelete();
            $table->foreignId('facility_id')->nullable()->constrained('storage_facilities')->restrictOnDelete();
            $table->decimal('celsius', 5, 2);
            $table->string('measurement_point', 30);
            $table->string('method', 20);
            $table->string('instrument', 120)->nullable();
            $table->dateTime('measured_at')->index();
            // The reference that applied at the time, kept so history does not change with later edits.
            $table->foreignId('threshold_id')->nullable()->constrained('temperature_thresholds')->nullOnDelete();
            $table->decimal('threshold_min', 5, 2)->nullable();
            $table->decimal('threshold_max', 5, 2)->nullable();
            $table->decimal('threshold_critical', 5, 2)->nullable();
            $table->string('evaluation', 20)->index();
            $table->text('remarks')->nullable();
            $table->index(['batch_id', 'measured_at']);
            $table->index(['facility_id', 'measured_at']);
        });
        DB::statement('ALTER TABLE temperature_logs ADD CONSTRAINT temperature_logs_subject CHECK (batch_id IS NOT NULL OR facility_id IS NOT NULL)');

        Schema::create('handling_logs', function (Blueprint $table) {
            $table->id();
            SyncColumns::add($table);
            $table->foreignId('batch_id')->constrained('catch_batches')->restrictOnDelete();
            $table->string('activity', 40);
            $table->string('condition', 30);
            $table->dateTime('handled_at')->index();
            $table->foreignId('location_id')->nullable()->constrained()->restrictOnDelete();
            $table->text('remarks')->nullable();
        });

        Schema::create('inspections', function (Blueprint $table) {
            $table->id();
            SyncColumns::add($table);
            $table->foreignId('batch_id')->nullable()->constrained('catch_batches')->restrictOnDelete();
            $table->foreignId('facility_id')->nullable()->constrained('storage_facilities')->restrictOnDelete();
            $table->dateTime('inspected_at')->index();
            $table->string('grade', 20)->index();
            $table->string('odor', 20)->nullable();
            $table->string('eyes', 20)->nullable();
            $table->string('gills', 20)->nullable();
            $table->string('texture', 20)->nullable();
            $table->decimal('latitude', 10, 7)->nullable();
            $table->decimal('longitude', 10, 7)->nullable();
            $table->text('remarks')->nullable();
            // Only verified inspections may be used as training labels.
            $table->foreignId('verified_by')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('verified_at')->nullable();
            $table->index(['batch_id', 'inspected_at']);
        });
        DB::statement('ALTER TABLE inspections ADD CONSTRAINT inspections_subject CHECK (batch_id IS NOT NULL OR facility_id IS NOT NULL)');

        Schema::create('attachments', function (Blueprint $table) {
            $table->id();
            SyncColumns::add($table);
            $table->string('subject_type', 30);
            $table->unsignedBigInteger('subject_id');
            $table->string('path', 255);
            $table->string('mime_type', 60);
            $table->unsignedInteger('size_bytes');
            $table->char('sha256', 64);
            $table->dateTime('captured_at');
            $table->index(['subject_type', 'subject_id']);
        });

        Schema::create('risk_predictions', function (Blueprint $table) {
            $table->id();
            SyncColumns::add($table);
            $table->foreignId('batch_id')->constrained('catch_batches')->cascadeOnDelete();
            $table->string('engine', 30);
            $table->string('model_version', 60);
            $table->string('risk_level', 20)->index();
            $table->decimal('score', 5, 2);
            $table->decimal('probability', 5, 4)->nullable();
            $table->decimal('data_completeness', 5, 4);
            $table->json('factors');
            $table->json('inputs');
            $table->dateTime('predicted_at')->index();
            $table->index(['batch_id', 'predicted_at']);
        });
    }

    public function down(): void
    {
        foreach (['risk_predictions', 'attachments', 'inspections', 'handling_logs', 'temperature_logs'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
