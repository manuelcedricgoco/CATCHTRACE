<?php

// Started several times at once by ConcurrentAccountTest. Prints "created" or the refusal code.
require __DIR__.'/../../vendor/autoload.php';
$app = require __DIR__.'/../../bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
Illuminate\Support\Facades\DB::connection()->getPdo();
while (microtime(true) < (float) $argv[2]) {
    usleep(500); // All processes start at the same instant.
}
try {
    $app->make(App\Services\AccountService::class)->create(['name' => 'Racer', 'email' => "racer{$argv[1]}@test.local", 'password' => 'correct-horse-42', 'role' => 'operator']);
    echo 'created';
} catch (App\Exceptions\DomainRuleException $e) {
    echo $e->rule;
}
