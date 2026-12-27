<?php

namespace App\Support;

use Illuminate\Database\Schema\Blueprint;

/** Columns shared by every record that a device can hold offline. */
final class SyncColumns
{
    public static function add(Blueprint $table): void
    {
        $table->uuid()->unique();
        $table->unsignedInteger('version')->default(1);
        $table->unsignedBigInteger('sync_seq')->index();
        $table->string('device_id', 64)->nullable();
        $table->foreignId('created_by')->nullable()->constrained('users')->restrictOnDelete();
        $table->timestamps();
        $table->softDeletes();
    }
}
