<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // One row per client operation. The unique op_id is what makes a repeated push harmless.
        Schema::create('sync_operations', function (Blueprint $table) {
            $table->id();
            $table->uuid('op_id')->unique();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->string('device_id', 64)->index();
            $table->string('entity', 40);
            $table->string('action', 30);
            $table->uuid('record_uuid')->index();
            $table->string('status', 20)->index();
            $table->json('result');
            $table->timestamp('client_created_at')->nullable();
            $table->timestamps();
        });

        Schema::create('sync_conflicts', function (Blueprint $table) {
            $table->id();
            $table->uuid()->unique();
            $table->uuid('op_id')->unique();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->string('device_id', 64);
            $table->string('entity', 40);
            $table->string('action', 30);
            $table->uuid('record_uuid')->index();
            $table->unsignedInteger('base_version')->nullable();
            $table->unsignedInteger('server_version');
            $table->json('client_payload');
            $table->json('server_snapshot');
            $table->string('status', 20)->default('open')->index();
            $table->foreignId('resolved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
        });

        Schema::create('sync_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->string('device_id', 64)->index();
            $table->string('direction', 10);
            $table->unsignedInteger('received')->default(0);
            $table->unsignedInteger('applied')->default(0);
            $table->unsignedInteger('duplicates')->default(0);
            $table->unsignedInteger('conflicts')->default(0);
            $table->unsignedInteger('rejected')->default(0);
            $table->unsignedInteger('sent')->default(0);
            $table->timestamp('created_at')->index();
        });

        Schema::create('audit_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('action', 40)->index();
            $table->string('entity', 40)->nullable();
            $table->uuid('record_uuid')->nullable()->index();
            $table->string('summary', 255);
            $table->json('old_values')->nullable();
            $table->json('new_values')->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->string('device_id', 64)->nullable();
            $table->timestamp('created_at')->index();
            $table->index(['entity', 'created_at']);
        });
    }

    public function down(): void
    {
        foreach (['audit_logs', 'sync_logs', 'sync_conflicts', 'sync_operations'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
