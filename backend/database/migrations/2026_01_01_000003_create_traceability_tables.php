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
        Schema::create('catch_batches', function (Blueprint $table) {
            $table->id();
            SyncColumns::add($table);
            $table->string('batch_code', 30)->unique();
            $table->foreignId('species_id')->constrained('fish_species')->restrictOnDelete();
            $table->foreignId('operator_id')->constrained()->restrictOnDelete();
            $table->foreignId('vessel_id')->nullable()->constrained()->restrictOnDelete();
            $table->dateTime('caught_at')->index();
            $table->decimal('quantity_kg', 12, 3);
            $table->foreignId('origin_location_id')->constrained('locations')->restrictOnDelete();
            $table->foreignId('landing_location_id')->constrained('locations')->restrictOnDelete();
            $table->string('product_condition', 30);
            $table->string('status', 30)->default('registered')->index();
            $table->text('remarks')->nullable();
            // Finds a catch that was entered twice under different codes.
            $table->index(['operator_id', 'species_id', 'caught_at', 'quantity_kg'], 'catch_batches_duplicate_check');
        });
        DB::statement('ALTER TABLE catch_batches ADD CONSTRAINT catch_batches_quantity CHECK (quantity_kg > 0)');

        Schema::create('deliveries', function (Blueprint $table) {
            $table->id();
            SyncColumns::add($table);
            $table->string('delivery_code', 30)->unique();
            $table->string('recipient_name', 150)->index();
            $table->string('recipient_contact', 30)->nullable();
            $table->foreignId('destination_location_id')->constrained('locations')->restrictOnDelete();
            $table->string('vehicle', 80)->nullable();
            $table->string('status', 30)->default('scheduled')->index();
            $table->dateTime('scheduled_at')->index();
            $table->dateTime('dispatched_at')->nullable();
            $table->dateTime('delivered_at')->nullable();
            $table->string('received_by', 150)->nullable();
            $table->text('remarks')->nullable();
        });

        Schema::create('delivery_items', function (Blueprint $table) {
            $table->id();
            SyncColumns::add($table);
            $table->foreignId('delivery_id')->constrained()->cascadeOnDelete();
            $table->foreignId('batch_id')->constrained('catch_batches')->restrictOnDelete();
            $table->foreignId('source_location_id')->constrained('locations')->restrictOnDelete();
            $table->decimal('quantity_kg', 12, 3);
            $table->decimal('delivered_quantity_kg', 12, 3)->nullable();
        });
        DB::statement('ALTER TABLE delivery_items ADD CONSTRAINT delivery_items_quantity CHECK (quantity_kg > 0 AND (delivered_quantity_kg IS NULL OR (delivered_quantity_kg >= 0 AND delivered_quantity_kg <= quantity_kg)))');

        Schema::create('batch_movements', function (Blueprint $table) {
            $table->id();
            SyncColumns::add($table);
            $table->foreignId('batch_id')->constrained('catch_batches')->restrictOnDelete();
            $table->string('type', 30)->index();
            $table->foreignId('source_location_id')->nullable()->constrained('locations')->restrictOnDelete();
            $table->foreignId('destination_location_id')->constrained('locations')->restrictOnDelete();
            $table->foreignId('delivery_item_id')->nullable()->constrained()->restrictOnDelete();
            $table->decimal('quantity_kg', 12, 3);
            $table->dateTime('moved_at')->index();
            $table->boolean('capacity_override')->default(false);
            $table->string('override_reason', 255)->nullable();
            $table->text('remarks')->nullable();
            $table->index(['batch_id', 'moved_at']);
        });
        DB::statement('ALTER TABLE batch_movements ADD CONSTRAINT batch_movements_quantity CHECK (quantity_kg > 0)');

        // Stock is never stored. It is always the sum of movements, so it cannot drift.
        DB::statement(<<<'SQL'
            CREATE OR REPLACE VIEW batch_positions AS
            SELECT batch_id, location_id, state, SUM(delta) AS quantity_kg
            FROM (
                SELECT batch_id, destination_location_id AS location_id, 'on_hand' AS state, quantity_kg AS delta
                FROM batch_movements WHERE deleted_at IS NULL AND type IN ('registration', 'landing', 'storage', 'transfer', 'return')
                UNION ALL
                SELECT batch_id, source_location_id, 'on_hand', -quantity_kg
                FROM batch_movements WHERE deleted_at IS NULL AND type IN ('landing', 'storage', 'transfer', 'dispatch')
                UNION ALL
                SELECT batch_id, destination_location_id, 'in_transit', quantity_kg
                FROM batch_movements WHERE deleted_at IS NULL AND type = 'dispatch'
                UNION ALL
                SELECT batch_id, destination_location_id, 'in_transit', -quantity_kg
                FROM batch_movements WHERE deleted_at IS NULL AND type = 'delivery'
                UNION ALL
                SELECT batch_id, source_location_id, 'in_transit', -quantity_kg
                FROM batch_movements WHERE deleted_at IS NULL AND type = 'return'
                UNION ALL
                SELECT batch_id, destination_location_id, 'delivered', quantity_kg
                FROM batch_movements WHERE deleted_at IS NULL AND type = 'delivery'
            ) AS ledger
            GROUP BY batch_id, location_id, state
            HAVING SUM(delta) <> 0
        SQL);
    }

    public function down(): void
    {
        DB::statement('DROP VIEW IF EXISTS batch_positions');
        foreach (['batch_movements', 'delivery_items', 'deliveries', 'catch_batches'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
