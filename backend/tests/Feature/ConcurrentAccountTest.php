<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;
use Tests\Support\UsesTestDatabase;
use Tests\TestCase;

class ConcurrentAccountTest extends TestCase
{
    use UsesTestDatabase;

    /** No transaction: the other processes must see committed rows. */
    protected array $connectionsToTransact = [];

    protected function tearDown(): void
    {
        DB::table('audit_logs')->delete();
        DB::table('users')->delete();
        parent::tearDown();
    }

    /** Real processes with their own connections, because one PHP process cannot race itself. */
    public function test_simultaneous_requests_never_create_a_fourth_account(): void
    {
        $this->account(Role::Administrator);
        $env = ['APP_ENV' => 'testing', 'DB_CONNECTION' => 'mysql', 'DB_DATABASE' => DB::connection()->getDatabaseName(), 'DB_PORT' => (string) config('database.connections.mysql.port'), 'BCRYPT_ROUNDS' => '4', 'CACHE_STORE' => 'array'];
        $start = (string) (microtime(true) + 4);
        $racers = array_map(fn ($i) => new Process([PHP_BINARY, base_path('tests/Support/create_account.php'), (string) $i, $start], base_path(), $env, timeout: 60), range(1, 6));
        array_walk($racers, fn (Process $p) => $p->start());
        $outcomes = array_map(function (Process $p) {
            $p->wait();

            return trim($p->getOutput());
        }, $racers);

        $counts = array_count_values($outcomes);
        $this->assertSame(['account_limit_reached' => 4, 'created' => 2], [...array_fill_keys(['account_limit_reached', 'created'], 0), ...$counts], implode(' | ', $outcomes));
        $this->assertSame(3, User::count());
    }
}
