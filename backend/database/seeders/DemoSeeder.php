<?php

namespace Database\Seeders;

use App\Models\Availability;
use App\Models\MentorProfile;
use App\Models\Topic;
use App\Models\User;
use Illuminate\Database\Seeder;

class DemoSeeder extends Seeder
{
    public function run(): void
    {

        $mentors = [
            ['demo.david@umrah.ac.id', 'David Bowie', 20, 5.00, 42, 40, 0, ['UI/UX', 'Basis Data'], [[1, '14:00', '15:00'], [4, '19:00', '20:00']]],
            ['demo.kelly@umrah.ac.id', 'Kelly Victor', 15, 4.90, 30, 25, 1, ['UI/UX', 'Frontend'], [[2, '09:00', '11:00'], [5, '14:00', '16:00']]],
            ['demo.rina@umrah.ac.id', 'Rina Maharani', 25, 4.80, 12, 10, 0, ['Analisis Data', 'Statistik'], [[3, '10:00', '12:00']]],
            ['demo.budi@umrah.ac.id', 'Budi Santoso', 30, 4.60, 5, 4, 3, ['Metodologi Penelitian', 'Penulisan Akademik'], [[6, '09:00', '12:00']]],
            ['demo.sari@umrah.ac.id', 'Sari Wulandari', 15, 0.00, 0, 0, 0, ['Backend', 'Frontend'], [[1, '16:00', '18:00'], [3, '16:00', '18:00']]],
        ];

        foreach ($mentors as [$email, $name, $rate, $rating, $count, $done, $cancel, $topics, $slots]) {
            $user = User::firstOrNew(['email' => $email]);
            $user->name = $name;
            $user->password = 'Passw0rdA';
            $user->campus = 'UMRAH';
            $user->role = 'mentor';
            $user->account_status = 'active';
            $user->email_verified_at = now();
            $user->save();

            $user->menteeProfile()->firstOrCreate([]);

            $profile = MentorProfile::firstOrNew(['user_id' => $user->id]);
            $profile->user_id = $user->id;
            $profile->mentor_type = 'mahasiswa';
            $profile->bio = 'Mentor demo: '.implode(', ', $topics).'.';
            $profile->rate_per_session = $rate;
            $profile->verification_status = 'disetujui';
            $profile->rating_avg = $rating;
            $profile->rating_count = $count;
            $profile->completed_sessions = $done;
            $profile->cancellations_30d = $cancel;
            $profile->save();

            $profile->topics()->sync(Topic::whereIn('name', $topics)->pluck('id'));

            Availability::where('mentor_id', $user->id)->delete();

            foreach ($slots as [$day, $start, $end]) {
                Availability::create([
                    'mentor_id' => $user->id,
                    'day_of_week' => $day,
                    'start_time' => $start,
                    'end_time' => $end,
                    'timezone' => 'WIB',
                ]);
            }
        }

        $mentee = User::firstOrNew(['email' => 'tes@umrah.ac.id']);
        $mentee->name = $mentee->name ?: 'Tes Mentee';
        $mentee->password = 'Passw0rdA';
        $mentee->campus = 'UMRAH';
        $mentee->role = 'mentee';
        $mentee->account_status = 'active';
        $mentee->email_verified_at = $mentee->email_verified_at ?: now();
        $mentee->save();

        $menteeProfile = $mentee->menteeProfile()->firstOrCreate([]);
        $menteeProfile->topics()->sync(Topic::whereIn('name', ['UI/UX', 'Frontend'])->pluck('id'));
    }
}
