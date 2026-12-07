<?php

namespace Database\Seeders;

use App\Models\MentorProfile;
use App\Models\User;
use Illuminate\Database\Seeder;

class BackfillMenteeProfileSeeder extends Seeder
{
    public function run(): void
    {
        MentorProfile::where('verification_status', 'disetujui')
            ->pluck('user_id')
            ->each(fn ($id) => User::find($id)?->menteeProfile()->firstOrCreate([]));
    }
}
