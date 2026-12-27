<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

/** Safe for production: species and temperature references only. Demo data is a separate seeder. */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $this->call(ReferenceSeeder::class);
    }
}
