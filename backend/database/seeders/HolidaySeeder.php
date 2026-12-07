<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class HolidaySeeder extends Seeder
{
    public function run(): void
    {
        $fixed = [
            ['01-01', 'Tahun Baru Masehi'],
            ['05-01', 'Hari Buruh Internasional'],
            ['06-01', 'Hari Lahir Pancasila'],
            ['08-17', 'Hari Kemerdekaan RI'],
            ['12-25', 'Hari Raya Natal'],
        ];

        foreach ([2026, 2027] as $year) {
            foreach ($fixed as [$md, $name]) {
                DB::table('holidays')->updateOrInsert(
                    ['date' => "$year-$md"],
                    ['name' => $name, 'created_at' => now(), 'updated_at' => now()]
                );
            }
        }
    }
}
