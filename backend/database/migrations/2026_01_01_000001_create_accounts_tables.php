<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Counters locked by every write. "records" orders all synchronized changes,
        // "accounts" serialises account creation.
        Schema::create('sync_sequences', function (Blueprint $table) {
            $table->string('name', 40)->primary();
            $table->unsignedBigInteger('value')->default(0);
        });
        DB::table('sync_sequences')->insert([
            ['name' => 'records', 'value' => 0],
            ['name' => 'accounts', 'value' => 0],
        ]);

        Schema::create('users', function (Blueprint $table) {
            $table->id();
            $table->uuid()->unique();
            $table->string('name', 120);
            $table->string('email', 190)->unique();
            $table->string('password');
            $table->string('role', 30)->index();
            // One row per slot. With the CHECK below the database itself refuses a fourth account.
            $table->unsignedTinyInteger('account_slot')->unique();
            $table->boolean('is_active')->default(true);
            $table->timestamp('last_login_at')->nullable();
            $table->unsignedBigInteger('sync_seq')->default(0)->index();
            $table->timestamps();
        });
        DB::statement('ALTER TABLE users ADD CONSTRAINT users_account_slot_limit CHECK (account_slot BETWEEN 1 AND 3)');

        Schema::create('settings', function (Blueprint $table) {
            $table->string('key', 80)->primary();
            $table->json('value');
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('settings');
        Schema::dropIfExists('users');
        Schema::dropIfExists('sync_sequences');
    }
};
