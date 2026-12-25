<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    /**
     * Demo accounts and courses are for local development only: in production (or with
     * SEED_DEMO_DATA=false) nothing is seeded, so no account with a known password exists there.
     * Create the first admin with: php artisan classhub:create-admin
     */
    public function run(): void
    {
        if (config('classhub.seed_demo_data')) {
            $this->call(DemoSeeder::class);
        }
    }
}
