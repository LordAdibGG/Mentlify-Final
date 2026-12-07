<?php

namespace Database\Seeders;

use App\Models\Availability;
use App\Models\MentorProfile;
use App\Models\Topic;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class CustomMentorTemplateSeeder extends Seeder
{
    public function run(): void
    {
        $oldDemoEmails = [
            'demo.david@umrah.ac.id',
            'demo.kelly@umrah.ac.id',
            'demo.rina@umrah.ac.id',
            'demo.budi@umrah.ac.id',
            'demo.sari@umrah.ac.id',
        ];

        $oldIds = User::whereIn('email', $oldDemoEmails)->pluck('id')->all();
        if (! empty($oldIds)) {
            $hasTx = DB::table('bookings')
                ->whereIn('mentor_id', $oldIds)
                ->orWhereIn('mentee_id', $oldIds)
                ->exists();

            if (! $hasTx) {
                DB::table('personal_access_tokens')
                    ->where('tokenable_type', User::class)
                    ->whereIn('tokenable_id', $oldIds)
                    ->delete();
                if (Schema::hasTable('question_bank')) {
                    DB::table('question_bank')->whereIn('mentor_id', $oldIds)->delete();
                }
                DB::table('mentor_topic')->whereIn('mentor_id', $oldIds)->delete();
                DB::table('mentee_topic')->whereIn('mentee_id', $oldIds)->delete();
                Availability::whereIn('mentor_id', $oldIds)->delete();
                DB::table('mentor_profiles')->whereIn('user_id', $oldIds)->delete();
                DB::table('mentee_profiles')->whereIn('user_id', $oldIds)->delete();
                User::whereIn('id', $oldIds)->delete();
            }
        }

        $mentors = [
            [
                'email' => 'tekad.matulatan@umrah.ac.id',
                'name' => 'Tekad Matulatan',
                'password' => 'Passw0rdA',
                'prodi' => 'Teknik Informatika',
                'mentor_type' => 'alumni',
                'avatar_id' => 4,
                'bio' => 'Alumni Teknik Informatika dengan fokus bimbingan pada Basis Data, Algoritma, Internet of Things, dan Analisis Data.',
                'rate_per_session' => 25,
                'topics' => ['Basis Data', 'Algoritma', 'Internet of Things', 'Analisis Data'],
                'slots' => [
                    [1, '19:00', '21:00'],
                    [3, '19:00', '21:00'],
                    [6, '09:00', '11:00'],
                ],
            ],
            [
                'email' => 'radzi.rathomi@umrah.ac.id',
                'name' => 'Radzi Rathomi',
                'password' => 'Passw0rdA',
                'prodi' => 'Teknik Informatika',
                'mentor_type' => 'alumni',
                'avatar_id' => 1,
                'bio' => 'Alumni Teknik Informatika yang fokus membimbing pengembangan Frontend, arsitektur Backend, dan desain UI/UX.',
                'rate_per_session' => 25,
                'topics' => ['Frontend', 'Backend', 'UI/UX'],
                'slots' => [
                    [2, '19:00', '21:00'],
                    [4, '19:00', '21:00'],
                    [6, '13:00', '15:00'],
                ],
            ],
            [
                'email' => 'anggun.erwindika@student.umrah.ac.id',
                'name' => 'Anggun Nova Erwindika',
                'password' => 'Passw0rdA',
                'prodi' => 'Kajian Film, Televisi, dan Media',
                'mentor_type' => 'mahasiswa',
                'avatar_id' => 8,
                'bio' => 'Mahasiswa Kajian Film, Televisi, dan Media yang membimbing topik Jurnalistik Televisi, Kajian Media Digital, dan Hukum Bisnis.',
                'rate_per_session' => 20,
                'topics' => ['Jurnalistik Televisi', 'Kajian Media Digital', 'Hukum Bisnis'],
                'slots' => [
                    [1, '15:00', '17:00'],
                    [4, '15:00', '17:00'],
                ],
            ],
            [
                'email' => 'sahat.turnip@student.umrah.ac.id',
                'name' => 'Sahat Marulitua N. Turnip',
                'password' => 'Passw0rdA',
                'prodi' => 'Kedokteran',
                'mentor_type' => 'mahasiswa',
                'avatar_id' => 6,
                'bio' => 'Mahasiswa Kedokteran UMRAH yang mendampingi belajar Anatomi Manusia, Fisiologi Kedokteran, Farmakologi Dasar, dan Biokimia Medis.',
                'rate_per_session' => 25,
                'topics' => ['Anatomi Manusia', 'Fisiologi Kedokteran', 'Farmakologi Dasar', 'Biokimia Medis'],
                'slots' => [
                    [2, '18:00', '20:00'],
                    [5, '18:00', '20:00'],
                ],
            ],
            [
                'email' => 'astrid.mandasari@student.umrah.ac.id',
                'name' => 'Astrid Mandasari',
                'password' => 'Passw0rdA',
                'prodi' => 'Administrasi Publik',
                'mentor_type' => 'mahasiswa',
                'avatar_id' => 9,
                'bio' => 'Mahasiswa Administrasi Publik yang membimbing Kebijakan Publik, Pelayanan Publik, Manajemen Sektor Publik, dan Reformasi Birokrasi.',
                'rate_per_session' => 15,
                'topics' => ['Kebijakan Publik', 'Pelayanan Publik', 'Manajemen Sektor Publik', 'Reformasi Birokrasi'],
                'slots' => [
                    [1, '13:00', '15:00'],
                    [3, '13:00', '15:00'],
                ],
            ],
            [
                'email' => 'anas.syawaludin@student.umrah.ac.id',
                'name' => 'Anas Syawaludin',
                'password' => 'Passw0rdA',
                'prodi' => 'Teknik Elektro',
                'mentor_type' => 'mahasiswa',
                'avatar_id' => 5,
                'bio' => 'Mahasiswa Teknik Elektro yang aktif membimbing Sistem Kendali, Mikrokontroler & IoT, Elektronika Daya, dan Telekomunikasi.',
                'rate_per_session' => 20,
                'topics' => ['Sistem Kendali', 'Mikrokontroler & IoT', 'Elektronika Daya', 'Telekomunikasi'],
                'slots' => [
                    [2, '15:00', '17:00'],
                    [5, '19:00', '21:00'],
                ],
            ],
            [
                'email' => 'adib.haryadi@student.umrah.ac.id',
                'name' => 'Muhammad Adib Haryadi',
                'password' => 'Passw0rdA',
                'prodi' => 'Pendidikan Matematika',
                'mentor_type' => 'mahasiswa',
                'avatar_id' => 7,
                'bio' => 'Mahasiswa Pendidikan Matematika yang membantu pemahaman Kalkulus, Statistik, Aljabar Linear, dan Matematika Diskrit.',
                'rate_per_session' => 15,
                'topics' => ['Kalkulus', 'Statistik', 'Aljabar Linear', 'Matematika Diskrit'],
                'slots' => [
                    [3, '16:00', '18:00'],
                    [6, '10:00', '12:00'],
                ],
            ],
            [
                'email' => 'muhammad.fathir@student.umrah.ac.id',
                'name' => 'Muhammad Fathir',
                'password' => 'Passw0rdA',
                'prodi' => 'Ilmu Kelautan',
                'mentor_type' => 'mahasiswa',
                'avatar_id' => 12,
                'bio' => 'Mahasiswa Ilmu Kelautan yang mendampingi topik Oseanografi Fisika, Ekologi Terumbu Karang, Biologi Laut, dan Konservasi Laut.',
                'rate_per_session' => 15,
                'topics' => ['Oseanografi Fisika', 'Ekologi Terumbu Karang', 'Biologi Laut', 'Konservasi Laut'],
                'slots' => [
                    [4, '16:00', '18:00'],
                    [7, '09:00', '11:00'],
                ],
            ],
            [
                'email' => 'abdul.khafidz@student.umrah.ac.id',
                'name' => 'Abdul Khafidz',
                'password' => 'Passw0rdA',
                'prodi' => 'Bisnis Digital',
                'mentor_type' => 'mahasiswa',
                'avatar_id' => 10,
                'bio' => 'Mahasiswa Bisnis Digital yang membimbing pengembangan E-Commerce, Pemasaran Digital, Analitik Bisnis, dan Model Bisnis Digital.',
                'rate_per_session' => 20,
                'topics' => ['E-Commerce', 'Pemasaran Digital', 'Analitik Bisnis', 'Model Bisnis Digital'],
                'slots' => [
                    [1, '16:00', '18:00'],
                    [5, '15:00', '17:00'],
                ],
            ],
            [
                'email' => 'nabila.azzahra@student.umrah.ac.id',
                'name' => 'Nabila Azzahra',
                'password' => 'Passw0rdA',
                'prodi' => 'Manajemen',
                'mentor_type' => 'mahasiswa',
                'avatar_id' => 11,
                'bio' => 'Mahasiswa Manajemen yang fokus pada Manajemen Keuangan, Manajemen Pemasaran, dan Manajemen SDM.',
                'rate_per_session' => 15,
                'topics' => ['Manajemen Keuangan', 'Manajemen Pemasaran', 'Manajemen SDM'],
                'slots' => [
                    [2, '13:00', '15:00'],
                    [4, '13:00', '15:00'],
                ],
            ],
            [
                'email' => 'rizky.ramadhan@student.umrah.ac.id',
                'name' => 'Rizky Ramadhan',
                'password' => 'Passw0rdA',
                'prodi' => 'Akuntansi',
                'mentor_type' => 'mahasiswa',
                'avatar_id' => 3,
                'bio' => 'Mahasiswa Akuntansi yang siap membantu mata kuliah Akuntansi Keuangan, Perpajakan, dan Analisis Laporan Keuangan.',
                'rate_per_session' => 15,
                'topics' => ['Akuntansi Keuangan', 'Perpajakan', 'Analisis Laporan Keuangan'],
                'slots' => [
                    [3, '18:00', '20:00'],
                    [6, '14:00', '16:00'],
                ],
            ],
            [
                'email' => 'putri.maharani@student.umrah.ac.id',
                'name' => 'Putri Maharani',
                'password' => 'Passw0rdA',
                'prodi' => 'Ilmu Hukum',
                'mentor_type' => 'mahasiswa',
                'avatar_id' => 9,
                'bio' => 'Mahasiswa Ilmu Hukum yang membimbing Hukum Perdata, Hukum Tata Negara, dan teknik Legal Drafting.',
                'rate_per_session' => 15,
                'topics' => ['Hukum Perdata', 'Hukum Tata Negara', 'Legal Drafting'],
                'slots' => [
                    [1, '10:00', '12:00'],
                    [5, '10:00', '12:00'],
                ],
            ],
            [
                'email' => 'daffa.pratama@student.umrah.ac.id',
                'name' => 'Daffa Pratama',
                'password' => 'Passw0rdA',
                'prodi' => 'Hubungan Internasional',
                'mentor_type' => 'mahasiswa',
                'avatar_id' => 2,
                'bio' => 'Mahasiswa Hubungan Internasional yang mendampingi kajian Diplomasi & Negosiasi, Politik Luar Negeri, dan Hukum Internasional.',
                'rate_per_session' => 20,
                'topics' => ['Diplomasi & Negosiasi', 'Politik Luar Negeri', 'Hukum Internasional'],
                'slots' => [
                    [2, '10:00', '12:00'],
                    [4, '10:00', '12:00'],
                ],
            ],
            [
                'email' => 'siti.nurhaliza@student.umrah.ac.id',
                'name' => 'Siti Nurhaliza',
                'password' => 'Passw0rdA',
                'prodi' => 'Pendidikan Bahasa Inggris',
                'mentor_type' => 'mahasiswa',
                'avatar_id' => 8,
                'bio' => 'Mahasiswa Pendidikan Bahasa Inggris yang membimbing Academic Writing, English Grammar, dan persiapan TOEFL / IELTS.',
                'rate_per_session' => 15,
                'topics' => ['Academic Writing', 'English Grammar', 'TOEFL / IELTS Preparation'],
                'slots' => [
                    [3, '19:00', '21:00'],
                    [6, '16:00', '18:00'],
                ],
            ],
            [
                'email' => 'fajar.nugroho@student.umrah.ac.id',
                'name' => 'Fajar Nugroho',
                'password' => 'Passw0rdA',
                'prodi' => 'Budidaya Perairan',
                'mentor_type' => 'mahasiswa',
                'avatar_id' => 12,
                'bio' => 'Mahasiswa Budidaya Perairan yang mendampingi materi Nutrisi & Pakan Ikan, Sistem Bioflok, dan Manajemen Kualitas Air.',
                'rate_per_session' => 15,
                'topics' => ['Nutrisi & Pakan Ikan', 'Sistem Bioflok', 'Manajemen Kualitas Air'],
                'slots' => [
                    [4, '18:00', '20:00'],
                    [7, '13:00', '15:00'],
                ],
            ],
        ];

        foreach ($mentors as $item) {
            $user = User::firstOrNew(['email' => $item['email']]);
            $user->name = $item['name'];
            $user->password = $item['password'];
            $user->campus = 'Universitas Maritim Raja Ali Haji';
            $user->prodi = $item['prodi'];
            $user->avatar_id = $item['avatar_id'];
            $user->role = 'mentor';
            $user->account_status = 'active';
            $user->email_verified_at = now();
            $user->save();

            $user->menteeProfile()->firstOrCreate([]);

            $profile = MentorProfile::firstOrNew(['user_id' => $user->id]);
            $profile->user_id = $user->id;
            $profile->mentor_type = $item['mentor_type'];
            $profile->bio = $item['bio'];
            $profile->rate_per_session = $item['rate_per_session'];
            $profile->verification_status = 'disetujui';
            $profile->rating_avg = 0.00;
            $profile->rating_count = 0;
            $profile->completed_sessions = 0;
            $profile->save();

            $topicIds = Topic::whereIn('name', $item['topics'])->pluck('id');
            $profile->topics()->sync($topicIds);

            Availability::where('mentor_id', $user->id)->delete();
            foreach ($item['slots'] as [$day, $start, $end]) {
                Availability::create([
                    'mentor_id' => $user->id,
                    'day_of_week' => $day,
                    'start_time' => $start,
                    'end_time' => $end,
                    'timezone' => 'WIB',
                ]);
            }
        }
    }
}
