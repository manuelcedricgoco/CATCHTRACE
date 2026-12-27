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
        Schema::create('operators', function (Blueprint $table) {
            $table->id();
            SyncColumns::add($table);
            $table->string('name', 150)->index();
            $table->string('operator_type', 30);
            $table->string('registration_number', 60)->nullable()->unique();
            $table->string('contact_number', 30)->nullable();
            $table->string('address', 255)->nullable();
            $table->boolean('is_active')->default(true)->index();
            $table->text('remarks')->nullable();
        });

        Schema::create('vessels', function (Blueprint $table) {
            $table->id();
            SyncColumns::add($table);
            $table->foreignId('operator_id')->constrained()->restrictOnDelete();
            $table->string('name', 150)->index();
            $table->string('registration_number', 60)->nullable()->unique();
            $table->string('vessel_type', 30);
            $table->string('fishing_gear', 80)->nullable();
            $table->decimal('gross_tonnage', 8, 2)->nullable();
            $table->boolean('is_active')->default(true)->index();
            $table->text('remarks')->nullable();
        });

        Schema::create('fish_species', function (Blueprint $table) {
            $table->id();
            SyncColumns::add($table);
            $table->string('common_name', 120)->index();
            $table->string('local_name', 120)->nullable();
            $table->string('scientific_name', 160)->unique();
            $table->text('description')->nullable();
            $table->boolean('histamine_forming')->default(false);
            $table->decimal('ice_shelf_life_days', 5, 1)->nullable();
            $table->boolean('is_active')->default(true)->index();
        });

        Schema::create('temperature_thresholds', function (Blueprint $table) {
            $table->id();
            SyncColumns::add($table);
            $table->foreignId('species_id')->nullable()->constrained('fish_species')->restrictOnDelete();
            $table->string('product_condition', 30);
            $table->decimal('min_celsius', 5, 2)->nullable();
            $table->decimal('max_celsius', 5, 2);
            $table->decimal('critical_celsius', 5, 2)->nullable();
            $table->string('source_reference', 255);
            $table->boolean('is_active')->default(true);
            $table->index(['product_condition', 'species_id']);
        });

        Schema::create('locations', function (Blueprint $table) {
            $table->id();
            SyncColumns::add($table);
            $table->string('name', 150)->index();
            $table->string('type', 30)->index();
            $table->decimal('latitude', 10, 7);
            $table->decimal('longitude', 10, 7);
            $table->decimal('accuracy_m', 8, 2)->nullable();
            $table->string('address', 255)->nullable();
            $table->boolean('is_active')->default(true)->index();
            $table->text('remarks')->nullable();
        });
        DB::statement('ALTER TABLE locations ADD CONSTRAINT locations_coordinates CHECK (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)');

        Schema::create('storage_facilities', function (Blueprint $table) {
            $table->id();
            SyncColumns::add($table);
            $table->string('code', 30)->unique();
            $table->string('name', 150)->index();
            // One facility per storage location, so stock at a location is stock in a facility.
            $table->foreignId('location_id')->unique()->constrained()->restrictOnDelete();
            $table->string('storage_type', 30);
            $table->decimal('capacity_kg', 12, 3);
            $table->boolean('is_active')->default(true)->index();
            $table->text('remarks')->nullable();
        });
        DB::statement('ALTER TABLE storage_facilities ADD CONSTRAINT storage_facilities_capacity CHECK (capacity_kg > 0)');
    }

    public function down(): void
    {
        foreach (['storage_facilities', 'locations', 'temperature_thresholds', 'fish_species', 'vessels', 'operators'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
