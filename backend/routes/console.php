<?php

use Illuminate\Support\Facades\Schedule;

// Risk rises with time even when nobody records anything.
Schedule::command('catchtrace:assess-risk')->hourly()->withoutOverlapping();
Schedule::command('sanctum:prune-expired --hours=24')->daily();
