<?php

namespace Tests\Support;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * RefreshDatabase that rebuilds the tables only when a migration changed.
 *
 * Each test still runs in a transaction that is rolled back, so tests stay isolated. Rebuilding
 * takes about 20 seconds per process, which would otherwise be most of the run.
 */
trait UsesTestDatabase
{
    use RefreshDatabase {
        migrateDatabases as rebuildDatabase;
    }

    protected function migrateDatabases(): void
    {
        $files = [...glob(database_path('migrations/*.php')), app_path('Support/SyncColumns.php')];
        $hash = md5(implode('', array_map(md5_file(...), $files)));
        if (Schema::hasTable('test_schema') && DB::table('test_schema')->value('hash') === $hash && DB::table('users')->doesntExist()) {
            return;
        }
        $this->rebuildDatabase();
        Schema::dropIfExists('test_schema');
        Schema::create('test_schema', fn ($table) => $table->char('hash', 32));
        DB::table('test_schema')->insert(['hash' => $hash]);
    }
}
