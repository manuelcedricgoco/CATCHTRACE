<?php

namespace App\Console\Commands;

use App\Services\AuditService;
use App\Services\SettingsService;
use Illuminate\Console\Command;
use Laravel\Sanctum\PersonalAccessToken;

class AfterRestore extends Command
{
    protected $signature = 'catchtrace:after-restore';

    protected $description = 'Run once after restoring a database backup, so every device signs in again and reloads its records';

    public function handle(SettingsService $settings): int
    {
        // Devices may be ahead of the restored data. A new identity makes them start over instead of missing changes.
        $settings->renewInstallationId();
        $devices = PersonalAccessToken::query()->delete();
        AuditService::write('database_restored', 'Marked the database as restored from a backup. Every device signs in again');
        $this->info("Done. {$devices} signed-in devices must sign in again and will reload their records.");

        return self::SUCCESS;
    }
}
