<?php

namespace Tests\Feature;

use App\Models\Availability;
use App\Models\Booking;
use App\Models\MentorProfile;
use App\Models\PromoLot;
use App\Models\Topic;
use App\Models\User;
use App\Notifications\TransactionalNotification;
use App\Services\AuditLogger;
use App\Services\OtpService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class Tahap3Dan4Test extends TestCase
{
    use RefreshDatabase;

    private function makeUser(string $email, string $role = 'mentee'): User
    {
        $u = new User();
        $u->name = ucfirst(explode('@', $email)[0]);
        $u->email = $email;
        $u->password = 'Passw0rdA';
        $u->campus = 'UMRAH';
        $u->role = $role;
        $u->account_status = 'active';
        $u->email_verified_at = now();
        $u->save();

        if ($role === 'mentee' || $role === 'mentor') {
            $u->menteeProfile()->firstOrCreate([]);
        }

        return $u;
    }

    private function makeMentor(string $email = 'mentor-t3@umrah.ac.id', int $rate = 20): User
    {
        $u = $this->makeUser($email, 'mentor');
        $p = new MentorProfile();
        $p->user_id = $u->id;
        $p->mentor_type = 'mahasiswa';
        $p->verification_status = 'disetujui';
        $p->rate_per_session = $rate;
        $p->save();

        $topic = Topic::firstOrCreate(['name' => 'Frontend'], ['category' => 'Frontend']);
        $p->topics()->sync([$topic->id]);

        foreach (range(1, 7) as $d) {
            Availability::create([
                'mentor_id' => $u->id,
                'day_of_week' => $d,
                'start_time' => '00:00:00',
                'end_time' => '24:00:00',
                'timezone' => 'WIB',
            ]);
        }

        return $u;
    }

    public function test_registrasi_alumni_non_ac_id_dan_mahasiswa_tetap_wajib_kampus(): void
    {
        Notification::fake();

        $this->postJson('/api/register', [
            'name' => 'Alumni Hebat',
            'email' => 'alumni.pribadi@gmail.com',
            'password' => 'Passw0rdA',
            'password_confirmation' => 'Passw0rdA',
            'campus' => 'UMRAH',
            'prodi' => 'Teknik Informatika',
            'role' => 'mentor',
            'mentor_type' => 'alumni',
        ])->assertCreated()->assertJsonPath('user.role', 'mentor');

        $alumni = User::where('email', 'alumni.pribadi@gmail.com')->firstOrFail();
        $this->assertSame('alumni', $alumni->mentorProfile->mentor_type);

        $this->postJson('/api/register', [
            'name' => 'Mentee Luar',
            'email' => 'luar@gmail.com',
            'password' => 'Passw0rdA',
            'password_confirmation' => 'Passw0rdA',
            'campus' => 'UMRAH',
            'role' => 'mentee',
        ])->assertStatus(422);

        $this->postJson('/api/register', [
            'name' => 'Mentor Mhs Luar',
            'email' => 'mhs@gmail.com',
            'password' => 'Passw0rdA',
            'password_confirmation' => 'Passw0rdA',
            'campus' => 'UMRAH',
            'role' => 'mentor',
            'mentor_type' => 'mahasiswa',
        ])->assertStatus(422);
    }

    public function test_email_notifikasi_transaksional_dan_scheduler_jobs(): void
    {
        Notification::fake();

        $mentor = $this->makeMentor('m-mail@umrah.ac.id', 20);
        $mentee = $this->makeUser('e-mail@umrah.ac.id', 'mentee');
        $mp = $mentee->menteeProfile;
        $mp->main_balance = 100;
        $mp->promo_balance = 15;
        $mp->save();

        PromoLot::create([
            'user_id' => $mentee->id,
            'source' => 'bonus_promo',
            'amount' => 15,
            'remaining' => 15,
            'expires_at' => now()->subMinute(),
        ]);

        Sanctum::actingAs($mentee);
        $slot = $this->getJson('/api/mentors/'.$mentor->id)->assertOk()->json('mentor.next_slots.0');
        $bookingId = $this->postJson('/api/bookings', ['mentor_id' => $mentor->id, 'start_at' => $slot])
            ->assertCreated()->json('booking.id');

        Notification::assertSentTo($mentor, TransactionalNotification::class);

        Sanctum::actingAs($mentor);
        $this->postJson("/api/bookings/$bookingId/confirm", ['meeting_url' => 'https://meet.google.com/abc-defg-hij'])
            ->assertOk();

        Notification::assertSentTo($mentee, TransactionalNotification::class);

        DB::table('topups')->insert([
            'user_id' => $mentee->id,
            'order_no' => 'ORD-TEST-001',
            'package_id' => 'P10',
            'amount_idr' => 10000,
            'coins_main' => 10,
            'coins_bonus' => 0,
            'status' => 'pending',
            'expires_at' => now()->subMinute(),
            'created_at' => now()->subDay(),
            'updated_at' => now()->subDay(),
        ]);

        $this->assertSame(0, Artisan::call('wallet:expire-promo-lots'));
        $this->assertSame(0, Artisan::call('topups:expire-pending'));
        $this->assertSame(0, Artisan::call('bookings:remind-upcoming'));

        $this->assertSame(0, (int) DB::table('mentee_profiles')->where('user_id', $mentee->id)->value('promo_balance'));
        $this->assertSame('expired', DB::table('topups')->where('order_no', 'ORD-TEST-001')->value('status'));
        $this->assertGreaterThanOrEqual(3, DB::table('job_executions')->count());
    }

    public function test_hapus_paket_topup_crud_super_admin(): void
    {
        $super = $this->makeUser('sa-pkg@umrah.ac.id', 'super_admin');
        Sanctum::actingAs($super);

        $this->getJson('/api/admin/packages')->assertOk()->assertJsonCount(5, 'packages');
        $this->postJson('/api/admin/packages', [
            'code' => 'P300',
            'harga' => 300000,
            'utama' => 300,
            'bonus' => 60,
        ])->assertCreated();

        $this->deleteJson('/api/admin/packages/P300')->assertOk();
        $this->assertDatabaseMissing('topup_packages', ['code' => 'P300']);
    }

    public function test_obrolan_sesi_lampiran_lencana_dan_chatbot_tiket(): void
    {
        Storage::fake('local');

        $mentor = $this->makeMentor('m-opt@umrah.ac.id', 20);
        $mentee = $this->makeUser('e-opt@umrah.ac.id', 'mentee');
        $sengketaAdmin = $this->makeUser('as-opt@umrah.ac.id', 'admin_sengketa');

        $mp = $mentee->menteeProfile;
        $mp->main_balance = 100;
        $mp->save();

        Sanctum::actingAs($mentee);
        $slot = $this->getJson('/api/mentors/'.$mentor->id)->assertOk()->json('mentor.next_slots.0');
        $bookingId = $this->postJson('/api/bookings', ['mentor_id' => $mentor->id, 'start_at' => $slot])
            ->assertCreated()->json('booking.id');

        Sanctum::actingAs($mentor);
        $this->postJson("/api/bookings/$bookingId/confirm", ['meeting_url' => 'https://meet.google.com/tes-chat-123'])
            ->assertOk();

        Sanctum::actingAs($sengketaAdmin);
        $this->getJson("/api/admin/bookings/$bookingId/messages")->assertStatus(403);

        Sanctum::actingAs($mentee);
        $this->getJson('/api/chat/conversations')->assertOk()->assertJsonCount(1, 'conversations');

        $pdf = UploadedFile::fake()->create('materi.pdf', 200, 'application/pdf');
        $this->post("/api/bookings/$bookingId/messages", [
            'body' => 'Halo kak, ini soal latihan.',
            'attachment' => $pdf,
        ])->assertCreated()->assertJsonPath('message.has_attachment', true);

        Sanctum::actingAs($mentor);
        $msgs = $this->getJson("/api/bookings/$bookingId/messages")->assertOk();
        $msgs->assertJsonCount(1, 'messages')->assertJsonPath('can_send', true);

        $b = Booking::findOrFail($bookingId);
        $otp = app(OtpService::class)->decrypt($b->otp_encrypted);
        $this->travelTo($b->start_at->copy()->subMinutes(10));
        $this->postJson("/api/bookings/$bookingId/checkin")->assertOk();
        $this->travelTo($b->start_at->copy()->addMinutes(10));

        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/$bookingId/verify-otp", ['otp' => $otp])->assertOk()->assertJsonPath('booking.status', 'selesai');
        $this->getJson("/api/bookings/$bookingId")->assertOk()->assertJsonPath('booking.status', 'selesai');

        Sanctum::actingAs($mentor);
        $this->getJson('/api/gamification/missions')->assertOk()->assertJsonFragment(['code' => 'mentor_aktif']);

        Sanctum::actingAs($mentee);
        $this->postJson('/api/assistant/ask', ['question' => 'berapa saldo saya sekarang?'])
            ->assertOk()->assertJsonPath('topic', 'privasi');

        $ticketId = $this->postJson('/api/support-tickets', [
            'subject' => 'Butuh bantuan cek sesi',
            'transcript' => 'Pengguna: saya butuh bantuan cek sesi yang sudah selesai.',
        ])->assertCreated()->json('ticket.id');

        Sanctum::actingAs($sengketaAdmin);
        $this->getJson('/api/admin/support-tickets')->assertOk()->assertJsonCount(1, 'data');
        $this->postJson("/api/admin/support-tickets/$ticketId/reply", [
            'reply' => 'Halo, tim kami sudah memeriksa status sesimu.',
            'status' => 'selesai',
        ])->assertOk()->assertJsonPath('ticket.status', 'selesai');

        $this->assertTrue(app(AuditLogger::class)->verify()['valid']);
    }

    public function test_perbaikan_keamanan_header_cors_date_block_rentang_jam_dan_enkripsi_payout(): void
    {
        // 1. Security Headers & CORS whitelist check
        $hdr = $this->getJson('/api/topics')->assertOk();
        $hdr->assertHeader('X-Frame-Options', 'DENY');
        $hdr->assertHeader('X-Content-Type-Options', 'nosniff');
        $hdr->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

        $corsEvil = $this->options('/api/topics', [], [
            'Origin' => 'https://evil-attacker.example.com',
            'Access-Control-Request-Method' => 'GET',
        ]);
        $this->assertNotSame('*', $corsEvil->headers->get('Access-Control-Allow-Origin'));
        $this->assertNull($corsEvil->headers->get('Access-Control-Allow-Origin'));

        // 2. DateBlock rentang jam & peringatan booking aktif (non-blocking MATCH-02)
        $mentor = $this->makeMentor('m-fix@umrah.ac.id', 20);
        $mentee = $this->makeUser('e-fix@umrah.ac.id', 'mentee');
        $mp = $mentee->menteeProfile;
        $mp->main_balance = 100;
        $mp->save();

        Sanctum::actingAs($mentee);
        $slot = $this->getJson('/api/mentors/'.$mentor->id)->assertOk()->json('mentor.next_slots.0');
        $bookingId = $this->postJson('/api/bookings', ['mentor_id' => $mentor->id, 'start_at' => $slot])
            ->assertCreated()->json('booking.id');
        $local = \Carbon\Carbon::parse($slot)->setTimezone('Asia/Jakarta');
        $dateStr = $local->toDateString();
        $startHour = $local->format('H:00');
        $endHour = sprintf('%02d:00', ((int) $local->format('H')) + 1);

        Sanctum::actingAs($mentor);
        $blockRes = $this->postJson('/api/mentor/date-blocks', [
            'date' => $dateStr,
            'start_time' => $startHour,
            'end_time' => $endHour,
            'reason' => 'Sidang akademik',
        ])->assertCreated();
        $blockRes->assertJsonPath('affected_active_bookings', 1);
        $this->assertNotNull($blockRes->json('warning'));
        $this->assertSame('menunggu', DB::table('bookings')->where('id', $bookingId)->value('status'));

        // 3. Payout AES-256 encryption + 4-digit masking + Finance Admin detail AuditLog
        DB::table('mentor_profiles')->where('user_id', $mentor->id)->update(['redeemable_balance' => 150]);
        $payoutRes = $this->postJson('/api/mentor/payouts', [
            'coins' => 100,
            'bank_name' => 'Bank BCA',
            'account_name' => $mentor->name,
            'account_number' => '1234567890',
        ])->assertCreated();

        $payoutId = (int) $payoutRes->json('payout.id');
        $this->assertSame('•••• 7890', $payoutRes->json('payout.account_number'));
        $this->assertSame('7890', $payoutRes->json('payout.account_number_last4'));
        $storedCipher = (string) DB::table('payouts')->where('id', $payoutId)->value('account_number');
        $this->assertNotSame('1234567890', $storedCipher);

        $super = User::create([
            'name' => 'System Administrator',
            'email' => 'sysadmin-enc@umrah.ac.id',
            'password' => 'AdminPassw0rd',
            'role' => 'super_admin',
            'account_status' => 'active',
            'email_verified_at' => now(),
        ]);
        Sanctum::actingAs($super);
        $this->getJson("/api/admin/payouts/$payoutId")
            ->assertOk()
            ->assertJsonPath('payout.account_number', '•••• 7890')
            ->assertJsonPath('payout.account_decrypted', false);

        $finance = User::create([
            'name' => 'Finance Admin',
            'email' => 'finance-enc@umrah.ac.id',
            'password' => 'AdminPassw0rd',
            'role' => 'admin_keuangan',
            'account_status' => 'active',
            'email_verified_at' => now(),
        ]);
        Sanctum::actingAs($finance);
        $this->getJson("/api/admin/payouts/$payoutId")
            ->assertOk()
            ->assertJsonPath('payout.account_number', '1234567890')
            ->assertJsonPath('payout.account_decrypted', true);

        $this->assertDatabaseHas('audit_logs', [
            'action' => 'payout.lihat_rekening',
            'target_type' => 'payout',
            'target_id' => $payoutId,
            'actor_id' => $finance->id,
        ]);
        $this->assertTrue(app(AuditLogger::class)->verify()['valid']);
    }

    public function test_akun_suspended_mode_baca_saja_dan_blokir_mutasi(): void
    {
        $super = User::create([
            'name' => 'System Administrator',
            'email' => 'sysadmin-sus@umrah.ac.id',
            'password' => 'AdminPassw0rd',
            'role' => 'super_admin',
            'account_status' => 'active',
            'email_verified_at' => now(),
        ]);

        $mentee = $this->makeUser('suspended-mentee@umrah.ac.id', 'mentee');

        Sanctum::actingAs($super);
        $this->postJson('/api/admin/users/'.$mentee->id.'/status', [
            'status' => 'suspended',
            'reason' => 'Pelanggaran kebijakan sesi.',
        ])->assertOk()->assertJsonPath('user.account_status', 'suspended');

        $this->app['auth']->forgetGuards();

        $login = $this->postJson('/api/login', [
            'email' => 'suspended-mentee@umrah.ac.id',
            'password' => 'Passw0rdA',
        ])->assertOk()->assertJsonPath('read_only', true);

        $token = (string) $login->json('token');
        $headers = ['Authorization' => 'Bearer '.$token];

        $this->getJson('/api/me', $headers)->assertOk()->assertJsonPath('read_only', true);
        $this->getJson('/api/wallet', $headers)->assertOk();

        $this->putJson('/api/mentee/profile', ['bio' => 'Ubah profil'], $headers)
            ->assertStatus(403)
            ->assertJsonPath('code', 'akun_ditangguhkan');

        $this->postJson('/api/wallet/topups', ['package_id' => 1], $headers)
            ->assertStatus(403)
            ->assertJsonPath('code', 'akun_ditangguhkan');

        $this->postJson('/api/logout', [], $headers)->assertOk();
    }

    public function test_rekening_mentor_terenkripsi_verifikasi_otomatis_dan_dokumen_ktm_terenkripsi(): void
    {
        Storage::fake('local');

        $mentor = $this->makeMentor('mentor-bank@umrah.ac.id', 20);
        DB::table('mentor_profiles')->where('user_id', $mentor->id)->update(['redeemable_balance' => 300]);

        Sanctum::actingAs($mentor);
        $this->getJson('/api/mentor/bank-accounts')
            ->assertOk()
            ->assertJsonPath('bank_account', null)
            ->assertJsonPath('has_active_payout', false);

        $this->putJson('/api/mentor/bank-accounts', [
            'account_type' => 'bank',
            'bank_name' => 'BCA',
            'account_name' => 'Mentor Bank',
            'account_number' => '112233445566',
        ])->assertOk()
            ->assertJsonPath('bank_account.account_number_last4', '5566')
            ->assertJsonPath('bank_account.account_number_masked', '•••• 5566')
            ->assertJsonPath('bank_account.is_verified', false);

        $savedRow = DB::table('mentor_bank_accounts')->where('mentor_id', $mentor->id)->first();
        $this->assertNotNull($savedRow);
        $this->assertNotSame('112233445566', $savedRow->account_number);
        $this->assertSame('112233445566', Crypt::decryptString($savedRow->account_number));

        $payoutRes = $this->postJson('/api/mentor/payouts', ['coins' => 100])->assertCreated();
        $payoutId = (int) $payoutRes->json('payout.id');

        $this->putJson('/api/mentor/bank-accounts', [
            'account_type' => 'ewallet',
            'bank_name' => 'GoPay',
            'account_name' => 'Mentor Bank',
            'account_number' => '081234567890',
        ])->assertStatus(409)->assertJsonPath('code', 'payout_berjalan');

        $finance = User::create([
            'name' => 'Finance Admin',
            'email' => 'finance-verify@umrah.ac.id',
            'password' => 'AdminPassw0rd',
            'role' => 'admin_keuangan',
            'account_status' => 'active',
            'email_verified_at' => now(),
        ]);

        Sanctum::actingAs($finance);
        $this->postJson('/api/admin/payouts/'.$payoutId.'/pay', ['transfer_ref' => 'TRF-BCA-001'])
            ->assertOk()
            ->assertJsonPath('payout.status', 'dibayar');

        Sanctum::actingAs($mentor);
        $this->getJson('/api/mentor/bank-accounts')
            ->assertOk()
            ->assertJsonPath('bank_account.is_verified', true)
            ->assertJsonPath('has_active_payout', false);

        $this->putJson('/api/mentor/bank-accounts', [
            'account_type' => 'ewallet',
            'bank_name' => 'GoPay',
            'account_name' => 'Mentor Bank',
            'account_number' => '081234567890',
        ])->assertOk()->assertJsonPath('bank_account.is_verified', false);

        $candidate = $this->makeUser('calon-enc@umrah.ac.id', 'mentor');
        MentorProfile::create([
            'user_id' => $candidate->id,
            'mentor_type' => 'mahasiswa',
            'verification_status' => 'menunggu',
            'submission_count' => 0,
        ]);

        $pdfBytes = "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF";
        Sanctum::actingAs($candidate);
        $uploadRes = $this->post('/api/mentor/verification', [
            'mentor_type' => 'mahasiswa',
            'document_type' => 'ktm',
            'document' => UploadedFile::fake()->createWithContent('ktm.pdf', $pdfBytes),
        ], ['Accept' => 'application/json'])->assertCreated();

        $subId = (int) $uploadRes->json('submission.id');
        $subRow = DB::table('verification_submissions')->where('id', $subId)->first();
        $this->assertNotNull($subRow);
        $rawStored = Storage::get($subRow->document_path);
        $this->assertStringNotContainsString('%PDF-1.4', $rawStored);
        $this->assertSame($pdfBytes, Crypt::decrypt($rawStored));

        $verifier = User::create([
            'name' => 'Mentor Verifier',
            'email' => 'verifier-enc@umrah.ac.id',
            'password' => 'AdminPassw0rd',
            'role' => 'admin_verifikator',
            'account_status' => 'active',
            'email_verified_at' => now(),
        ]);

        Sanctum::actingAs($verifier);
        $docRes = $this->get('/api/admin/verifications/'.$subId.'/document')->assertOk();
        $this->assertStringContainsString('application/pdf', (string) $docRes->headers->get('Content-Type'));
        $this->assertSame($pdfBytes, $docRes->getContent());
    }
}
