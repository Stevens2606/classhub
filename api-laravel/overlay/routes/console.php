<?php

use Illuminate\Support\Facades\Schedule;

// Pending orders expire 24 hours after they were placed. In Docker the api container runs
// "php artisan schedule:work" next to the web server (see docker-entrypoint.sh).
Schedule::command('orders:expire')->everyFiveMinutes()->withoutOverlapping();
