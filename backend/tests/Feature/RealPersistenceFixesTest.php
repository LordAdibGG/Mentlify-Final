<?php

namespace Tests\Feature;

use App\Models\Availability;
use App\Models\MentorProfile;
use App\Models\Topic;
use App\Models\User;
use App\Models\VerificationSubmission;
use App\Services\NotificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RealPersistenceFixesTest extends TestCase
{
    use RefreshDatabase;

    private function makeUser(string $email, string $role): User
    {
        $u = new User();
        $u->name = ucfirst(explode('@', $email)[0]).' Tester';
        $u->email = $email;
        $u->password = 'Passw0rdA';
        $u->campus = 'UMRAH';
        $u->role = $role;
        $u->account_status = 'active';
        $u->email_verified_at = now();
        $u->save();
        $u->menteeProfile()->firstOrCreate([]);

        return $u;
    }

    private function makeMentor(string $email): User
    {
        $u = $this->makeUser($email, 'mentor');
        $p = new MentorProfile();
        $p->user_id = $u->id;
        $p->mentor_type = 'mahasiswa';
        $p->verification_status = 'disetujui';
        $p->rate_per_session = 20;
        $p->save();

        return $u;
    }

    public function test_mentor_edit_profil_mode_mentor_dan_mentee_serta_ubah_prodi_tersimpan_permanen(): void
    {
        $mentor = $this->makeMentor('dual.profil@umrah.ac.id');
        $topicA = Topic::firstOrCreate(['name' => 'Backend'], ['category' => 'Teknik Informatika']);
        $topicB = Topic::firstOrCreate(['name' => 'UI/UX'], ['category' => 'Teknik Informatika']);

        Sanctum::actingAs($mentor);

        // Edit profil mode mentor
        $this->putJson('/api/mentor/profile', [
            'name' => 'Adib Mentor Baru',
            'prodi' => 'Teknik Informatika',
            'avatar_id' => 4,
            'bio' => 'Bio khusus saat mengajar sebagai Mentor.',
            'rate_per_session' => 30,
        ])->assertOk();
        $this->putJson('/api/me/topics', ['topic_ids' => [$topicA->id], 'mode' => 'mentor'])->assertOk();

        // Pindah ke mode mentee, edit bio mentee & ganti prodi
        $this->putJson('/api/mentee/profile', [
            'name' => 'Adib Mentor Baru',
            'prodi' => 'Sistem Informasi',
            'bio' => 'Bio khusus saat belajar sebagai Mentee.',
        ])->assertOk();
        $this->putJson('/api/me/topics', ['topic_ids' => [$topicB->id], 'mode' => 'mentee'])->assertOk();

        // Buka lagi mode mentee -> bio mentee, topik mentee, dan prodi terbaru muncul konsisten
        $meMentee = $this->getJson('/api/me?mode=mentee')->assertOk()->json();
        $this->assertSame('Adib Mentor Baru', $meMentee['user']['name']);
        $this->assertSame('Sistem Informasi', $meMentee['user']['prodi']);
        $this->assertSame(4, $meMentee['user']['avatar_id']);
        $this->assertSame('Bio khusus saat belajar sebagai Mentee.', $meMentee['profile']['bio']);
        $this->assertSame([$topicB->id], array_column($meMentee['profile']['topics'], 'id'));

        // Buka lagi mode mentor -> bio mentor & topik mentor tidak tertimpa mode mentee
        $meMentor = $this->getJson('/api/me?mode=mentor')->assertOk()->json();
        $this->assertSame('Sistem Informasi', $meMentor['user']['prodi']);
        $this->assertSame('Bio khusus saat mengajar sebagai Mentor.', $meMentor['profile']['bio']);
        $this->assertSame(30, (int) $meMentor['profile']['rate_per_session']);
        $this->assertSame([$topicA->id], array_column($meMentor['profile']['topics'], 'id'));
    }

    public function test_preferensi_notifikasi_tersimpan_di_db_dan_dihormati_saat_kirim_email(): void
    {
        Notification::fake();

        $user = $this->makeUser('notif.pref@umrah.ac.id', 'mentee');
        Sanctum::actingAs($user);

        $defaults = $this->getJson('/api/me/notification-preferences')->assertOk()->json('preferences');
        $this->assertTrue($defaults['emailAktif']);
        $this->assertTrue($defaults['pushAktif']);

        $updated = [
            'emailAktif' => false,
            'pushAktif' => true,
            'email' => [
                'statusSesi' => false,
                'pengingatSesi' => false,
                'ringkasanMingguan' => false,
            ],
            'push' => [
                'pengingatSatuJam' => true,
                'pesanBaru' => false,
                'misiStreak' => true,
            ],
        ];

        $this->putJson('/api/me/notification-preferences', $updated)
            ->assertOk()
            ->assertJsonPath('preferences.emailAktif', false)
            ->assertJsonPath('preferences.push.pesanBaru', false);

        // Buka akun lagi -> preferensi tetap sama
        $reloaded = $this->getJson('/api/me/notification-preferences')->assertOk()->json('preferences');
        $this->assertFalse($reloaded['emailAktif']);
        $this->assertFalse($reloaded['push']['pesanBaru']);
        $this->assertTrue($reloaded['push']['misiStreak']);

        // Karena emailAktif=false, email transaksional tidak dikirim (notif in-app tetap masuk)
        app(NotificationService::class)->send((int) $user->id, 'booking_dikonfirmasi', 'Booking dikonfirmasi', 'Jadwal dikonfirmasi.');
        Notification::assertNothingSent();
        $this->assertDatabaseHas('app_notifications', ['user_id' => $user->id, 'type' => 'booking_dikonfirmasi']);
    }

    public function test_bookmark_mentor_tersimpan_permanen_di_database(): void
    {
        $mentor = $this->makeMentor('mentor.bm@umrah.ac.id');
        $mentee = $this->makeUser('mentee.bm@umrah.ac.id', 'mentee');

        Sanctum::actingAs($mentee);
        $this->getJson('/api/me/saved-mentors')->assertOk()->assertJsonPath('mentor_ids', []);

        $this->postJson('/api/mentors/'.$mentor->id.'/bookmark')
            ->assertOk()
            ->assertJsonPath('saved', true)
            ->assertJsonPath('mentor_ids', [$mentor->id]);

        $this->getJson('/api/me/saved-mentors')
            ->assertOk()
            ->assertJsonPath('mentor_ids', [$mentor->id]);

        // Toggle hapus
        $this->postJson('/api/mentors/'.$mentor->id.'/bookmark')
            ->assertOk()
            ->assertJsonPath('saved', false)
            ->assertJsonPath('mentor_ids', []);
    }

    public function test_toggle_slot_ketersediaan_mentor_nonaktif_tetap_tersimpan_dan_hilang_dari_pencarian(): void
    {
        $mentor = $this->makeMentor('mentor.slot@umrah.ac.id');
        $mentee = $this->makeUser('mentee.slot@umrah.ac.id', 'mentee');

        Sanctum::actingAs($mentor);
        $slotId = $this->postJson('/api/mentor/availabilities', [
            'day_of_week' => 3,
            'start_time' => '14:00',
            'end_time' => '15:00',
            'is_recurring' => true,
            'timezone' => 'WIB',
        ])->assertCreated()->json('availability.id');

        Sanctum::actingAs($mentee);
        $slotsBefore = $this->getJson('/api/mentors/'.$mentor->id)->assertOk()->json('mentor.next_slots');
        $this->assertNotEmpty($slotsBefore);

        // Mentor nonaktifkan slot tanpa menghapusnya
        Sanctum::actingAs($mentor);
        $this->patchJson("/api/mentor/availabilities/{$slotId}")
            ->assertOk()
            ->assertJsonPath('availability.is_active', false);

        // Saat buka ulang halaman ketersediaan, slot masih ada dengan is_active=false
        $mine = $this->getJson('/api/mentor/availabilities')->assertOk()->json();
        $this->assertCount(1, $mine);
        $this->assertFalse($mine[0]['is_active']);

        // Di sisi pencarian Mentee, slot nonaktif tidak ditawarkan
        Sanctum::actingAs($mentee);
        $this->assertSame([], $this->getJson('/api/mentors/'.$mentor->id)->assertOk()->json('mentor.next_slots'));
        $this->assertSame([], $this->getJson('/api/mentors/'.$mentor->id)->assertOk()->json('mentor.slots'));

        // Aktifkan kembali -> muncul lagi di pencarian
        Sanctum::actingAs($mentor);
        $this->patchJson("/api/mentor/availabilities/{$slotId}")
            ->assertOk()
            ->assertJsonPath('availability.is_active', true);

        Sanctum::actingAs($mentee);
        $this->assertNotEmpty($this->getJson('/api/mentors/'.$mentor->id)->assertOk()->json('mentor.next_slots'));
    }

    public function test_verifikasi_mentor_portofolio_cv_dan_transkrip_terenkripsi_via_signed_url(): void
    {
        Storage::fake();

        $calon = $this->makeUser('calon.porto@student.umrah.ac.id', 'mentee');
        $verifikator = $this->makeUser('verif.porto@umrah.ac.id', 'admin_verifikator');
        $orangLain = $this->makeUser('intip.porto@student.umrah.ac.id', 'mentee');

        $ktmBytes = '%PDF-1.4 KTM-RAHASIA-2401020099';
        $cvBytes = '%PDF-1.4 CV-RAHASIA-MENTOR';
        $transcriptBytes = '%PDF-1.4 TRANSKRIP-RAHASIA-385';

        Sanctum::actingAs($calon);

        $submitRes = $this->post('/api/mentor/verification', [
            'mentor_type' => 'mahasiswa',
            'document_type' => 'ktm',
            'document' => UploadedFile::fake()->createWithContent('ktm.pdf', $ktmBytes),
            'cv' => UploadedFile::fake()->createWithContent('cv.pdf', $cvBytes),
            'transcript' => UploadedFile::fake()->createWithContent('transkrip.pdf', $transcriptBytes),
            'nomor_induk' => '2401020099',
            'jurusan' => 'Teknik Informatika',
            'detail_akademik' => 'AKTIF · SEMESTER 6',
            'ipk' => '3.85',
            'organisasi' => ['HMJ Teknik Informatika', 'Asisten Lab Basis Data'],
            'keahlian' => ['React JS', 'Laravel', 'SQL'],
            'motivasi' => 'Saya ingin membantu mahasiswa baru memahami pemrograman web dan basis data.',
        ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('submission.has_cv', true)
            ->assertJsonPath('submission.has_transcript', true)
            ->assertJsonPath('submission.nomor_induk', '2401020099')
            ->assertJsonPath('submission.jurusan', 'Teknik Informatika')
            ->assertJsonPath('submission.detail_akademik', 'AKTIF · SEMESTER 6')
            ->assertJsonPath('submission.ipk', 3.85)
            ->assertJsonPath('submission.organisasi', ['HMJ Teknik Informatika', 'Asisten Lab Basis Data'])
            ->assertJsonPath('submission.keahlian', ['React JS', 'Laravel', 'SQL']);

        $submissionId = (int) $submitRes->json('submission.id');

        // Prodi pengguna yang masih kosong ikut terisi otomatis dari jurusan
        $this->assertSame('Teknik Informatika', $calon->fresh()->prodi);

        // Semua berkas tersimpan terenkripsi di disk (bukan plaintext)
        $sub = VerificationSubmission::findOrFail($submissionId);
        $this->assertNotNull($sub->cv_path);
        $this->assertNotNull($sub->transcript_path);
        $this->assertStringNotContainsString('KTM-RAHASIA', (string) Storage::get($sub->document_path));
        $this->assertStringNotContainsString('CV-RAHASIA', (string) Storage::get($sub->cv_path));
        $this->assertStringNotContainsString('TRANSKRIP-RAHASIA', (string) Storage::get($sub->transcript_path));

        // GET /api/mentor/verification mengembalikan portofolio & flag berkas
        $this->getJson('/api/mentor/verification')
            ->assertOk()
            ->assertJsonPath('latest_submission.has_cv', true)
            ->assertJsonPath('latest_submission.has_transcript', true)
            ->assertJsonPath('latest_submission.nomor_induk', '2401020099')
            ->assertJsonPath('latest_submission.ipk', 3.85)
            ->assertJsonPath('latest_submission.keahlian', ['React JS', 'Laravel', 'SQL']);

        // Orang lain (mentee) tidak boleh meminta Signed URL CV maupun Transkrip
        Sanctum::actingAs($orangLain);
        $this->postJson('/api/files/signed-url', ['type' => 'verification_cv', 'id' => $submissionId])
            ->assertForbidden();
        $this->postJson('/api/files/signed-url', ['type' => 'verification_transcript', 'id' => $submissionId])
            ->assertForbidden();

        // Admin Verifikator melihat portofolio lengkap di antrean tanpa membocorkan path internal
        Sanctum::actingAs($verifikator);
        $listRes = $this->getJson('/api/admin/verifications?status=menunggu')->assertOk()->json('data');
        $row = collect($listRes)->firstWhere('id', $submissionId);
        $this->assertNotNull($row);
        $this->assertTrue($row['has_cv']);
        $this->assertTrue($row['has_transcript']);
        $this->assertSame('2401020099', $row['nomor_induk']);
        $this->assertSame('Teknik Informatika', $row['jurusan']);
        $this->assertEquals(3.85, $row['ipk']);
        $this->assertSame(['HMJ Teknik Informatika', 'Asisten Lab Basis Data'], $row['organisasi']);
        $this->assertSame(['React JS', 'Laravel', 'SQL'], $row['keahlian']);
        $this->assertArrayNotHasKey('cv_path', $row);
        $this->assertArrayNotHasKey('transcript_path', $row);

        // Signed URL untuk KTM, CV, dan Transkrip semuanya berhasil didekripsi & tercatat di AuditLog
        foreach ([
            'verification' => $ktmBytes,
            'verification_cv' => $cvBytes,
            'verification_transcript' => $transcriptBytes,
        ] as $type => $expectedBytes) {
            $signedUrl = $this->postJson('/api/files/signed-url', ['type' => $type, 'id' => $submissionId])
                ->assertOk()
                ->json('url');

            $dl = $this->get($signedUrl)->assertOk();
            $this->assertSame($expectedBytes, $dl->getContent());
            $this->assertStringStartsWith('application/pdf', (string) $dl->headers->get('Content-Type'));
        }

        // Endpoint langsung ?file=cv dan ?file=transcript juga bekerja
        $this->assertSame(
            $cvBytes,
            $this->get("/api/admin/verifications/{$submissionId}/document?file=cv")->assertOk()->getContent()
        );
        $this->assertSame(
            $transcriptBytes,
            $this->get("/api/admin/verifications/{$submissionId}/document?file=transcript")->assertOk()->getContent()
        );

        $signedAuditCount = DB::table('audit_logs')
            ->where('action', 'berkas.unduh_signed')
            ->where('target_type', 'verification_submission')
            ->where('target_id', $submissionId)
            ->count();
        $this->assertSame(3, $signedAuditCount);
    }
}
