<?php

namespace Tests\Feature;

use App\Models\Availability;
use App\Models\Booking;
use App\Models\BookingCoinAllocation;
use App\Models\MentorProfile;
use App\Models\PromoLot;
use App\Models\Topic;
use App\Models\User;
use App\Models\VerificationSubmission;
use App\Services\AccountService;
use App\Services\EscrowService;
use App\Support\EncryptedDocument;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OpsiAPortFeaturesTest extends TestCase
{
    use RefreshDatabase;

    private function makeUser(string $email, string $role, bool $withWallet = true): User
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

        if ($withWallet) {
            $u->menteeProfile()->firstOrCreate([]);
        }

        return $u;
    }

    private function makeMentor(string $email, int $rate = 25): User
    {
        $u = $this->makeUser($email, 'mentor');
        $p = new MentorProfile();
        $p->user_id = $u->id;
        $p->mentor_type = 'mahasiswa';
        $p->verification_status = 'disetujui';
        $p->rate_per_session = $rate;
        $p->save();

        $topic = Topic::firstOrCreate(['name' => 'Algoritma'], ['category' => 'Backend']);
        $p->topics()->sync([$topic->id]);

        foreach (range(1, 7) as $day) {
            Availability::create([
                'mentor_id' => $u->id,
                'day_of_week' => $day,
                'start_time' => '00:00:00',
                'end_time' => '24:00:00',
                'timezone' => 'WIB',
            ]);
        }

        return $u;
    }

    private function pickSlotFarEnough(User $mentor, int $minHoursAhead = 48): string
    {
        $viewer = $this->makeUser('viewer.'.uniqid().'@umrah.ac.id', 'mentee');
        Sanctum::actingAs($viewer);
        $slots = $this->getJson('/api/mentors/'.$mentor->id)->assertOk()->json('mentor.next_slots');
        $threshold = now()->addHours($minHoursAhead)->timestamp;

        foreach ($slots as $slot) {
            if (strtotime($slot) >= $threshold) {
                return $slot;
            }
        }

        return $slots[array_key_last($slots)];
    }

    public function test_chatbot_menyimpan_riwayat_dan_terisolasi_per_user(): void
    {
        $userA = $this->makeUser('bot.a@umrah.ac.id', 'mentee');
        $userB = $this->makeUser('bot.b@umrah.ac.id', 'mentee');

        Sanctum::actingAs($userA);
        $this->postJson('/api/assistant/ask', ['question' => 'Bagaimana cara top-up koin promo?'])
            ->assertOk()
            ->assertJsonPath('topic', 'topup')
            ->assertJsonStructure(['topic', 'answer', 'can_escalate', 'user_message_id', 'bot_message_id']);

        $this->postJson('/api/assistant/ask', ['question' => 'Cek saldo saya dong'])
            ->assertOk()
            ->assertJsonPath('topic', 'privasi');

        $historyA = $this->getJson('/api/assistant/history')
            ->assertOk()
            ->json('messages');

        $this->assertCount(4, $historyA);
        $this->assertSame('user', $historyA[0]['sender']);
        $this->assertSame('bot', $historyA[1]['sender']);
        $this->assertSame('topup', $historyA[1]['topic']);
        $this->assertSame('user', $historyA[2]['sender']);
        $this->assertSame('privasi', $historyA[3]['topic']);

        Sanctum::actingAs($userB);
        $historyB = $this->getJson('/api/assistant/history')->assertOk()->json('messages');
        $this->assertSame([], $historyB);
    }

    public function test_eskalasi_tiket_otomatis_mengambil_transkrip_dari_riwayat_chatbot_db(): void
    {
        $user = $this->makeUser('tiket.auto@umrah.ac.id', 'mentee');
        Sanctum::actingAs($user);

        $this->postJson('/api/assistant/ask', ['question' => 'Bagaimana aturan pembatalan booking?'])->assertOk();

        $ticket = $this->postJson('/api/support-tickets', [
            'subject' => 'Butuh pemeriksaan manual pembatalan',
        ])->assertCreated()->json('ticket');

        $this->assertStringContainsString('Pengguna: Bagaimana aturan pembatalan booking?', $ticket['transcript']);
        $this->assertStringContainsString('Asisten:', $ticket['transcript']);

        $emptyUser = $this->makeUser('tiket.kosong@umrah.ac.id', 'mentee');
        Sanctum::actingAs($emptyUser);
        $this->postJson('/api/support-tickets', [
            'subject' => 'Tanpa transkrip sama sekali',
        ])->assertStatus(422);
    }

    public function test_escrow_mencatat_alokasi_lot_koin_dan_refund_presisi_ke_lot_asal(): void
    {
        $mentor = $this->makeMentor('mentor.alloc@umrah.ac.id', 25);
        $mentee = $this->makeUser('mentee.alloc@umrah.ac.id', 'mentee');

        $lot1 = PromoLot::create([
            'user_id' => $mentee->id,
            'source' => 'topup_bonus',
            'amount' => 10,
            'remaining' => 10,
            'expires_at' => now()->addDays(10),
        ]);
        $lot2 = PromoLot::create([
            'user_id' => $mentee->id,
            'source' => 'misi',
            'amount' => 8,
            'remaining' => 8,
            'expires_at' => now()->addDays(30),
        ]);

        $profile = $mentee->menteeProfile;
        $profile->main_balance = 50;
        $profile->promo_balance = 18;
        $profile->save();

        $slot = $this->pickSlotFarEnough($mentor, 48);

        Sanctum::actingAs($mentee);
        $bookingId = $this->postJson('/api/bookings', [
            'mentor_id' => $mentor->id,
            'start_at' => $slot,
        ])->assertCreated()->json('booking.id');

        $allocs = BookingCoinAllocation::where('booking_id', $bookingId)->orderBy('id')->get();
        $this->assertCount(3, $allocs);

        $this->assertSame('promo', $allocs[0]->coin_type);
        $this->assertSame($lot1->id, (int) $allocs[0]->promo_lot_id);
        $this->assertSame(10, $allocs[0]->allocated_amount);
        $this->assertSame(0, $allocs[0]->refunded_amount);

        $this->assertSame('promo', $allocs[1]->coin_type);
        $this->assertSame($lot2->id, (int) $allocs[1]->promo_lot_id);
        $this->assertSame(8, $allocs[1]->allocated_amount);

        $this->assertSame('utama', $allocs[2]->coin_type);
        $this->assertNull($allocs[2]->promo_lot_id);
        $this->assertSame(7, $allocs[2]->allocated_amount);

        $this->assertSame(0, $lot1->fresh()->remaining);
        $this->assertSame(0, $lot2->fresh()->remaining);
        $this->assertSame(43, $profile->fresh()->main_balance);

        // Pembatalan >= 24 jam -> refund 100% ke lot asal masing-masing
        $this->postJson("/api/bookings/{$bookingId}/cancel", [
            'reason' => 'Ada jadwal kuliah mendadak dari dosen pembimbing.',
        ])->assertOk();

        $this->assertSame(10, $lot1->fresh()->remaining);
        $this->assertSame(8, $lot2->fresh()->remaining);
        $this->assertSame(50, $profile->fresh()->main_balance);
        $this->assertSame(18, $profile->fresh()->promo_balance);

        $allocsAfter = BookingCoinAllocation::where('booking_id', $bookingId)->orderBy('id')->get();
        $this->assertSame(10, $allocsAfter[0]->refunded_amount);
        $this->assertSame(8, $allocsAfter[1]->refunded_amount);
        $this->assertSame(7, $allocsAfter[2]->refunded_amount);
    }

    public function test_refund_lot_promo_kedaluwarsa_dan_refund_parsial_50_persen(): void
    {
        $mentor = $this->makeMentor('mentor.grace@umrah.ac.id', 20);
        $mentee = $this->makeUser('mentee.grace@umrah.ac.id', 'mentee');

        $expiredLot = PromoLot::create([
            'user_id' => $mentee->id,
            'source' => 'topup_bonus',
            'amount' => 15,
            'remaining' => 15,
            'expires_at' => now()->addDays(5),
        ]);
        $profile = $mentee->menteeProfile;
        $profile->main_balance = 50;
        $profile->promo_balance = 15;
        $profile->save();

        $slot = $this->pickSlotFarEnough($mentor, 48);
        Sanctum::actingAs($mentee);
        $bookingId = $this->postJson('/api/bookings', [
            'mentor_id' => $mentor->id,
            'start_at' => $slot,
        ])->assertCreated()->json('booking.id');

        // Lot asal kedaluwarsa sebelum refund
        $expiredLot->expires_at = now()->subHour();
        $expiredLot->save();

        $booking = Booking::findOrFail($bookingId);
        $res = app(EscrowService::class)->refund($booking, 100);
        $this->assertSame(['main' => 5, 'promo' => 15], $res);

        $this->assertSame(0, $expiredLot->fresh()->remaining);
        $graceLot = PromoLot::where('user_id', $mentee->id)->where('source', 'refund')->first();
        $this->assertNotNull($graceLot);
        $this->assertSame(15, (int) $graceLot->remaining);

        $promoAlloc = BookingCoinAllocation::where('booking_id', $bookingId)->where('coin_type', 'promo')->first();
        $mainAlloc = BookingCoinAllocation::where('booking_id', $bookingId)->where('coin_type', 'utama')->first();
        $this->assertSame(15, $promoAlloc->refunded_amount);
        $this->assertSame(5, $mainAlloc->refunded_amount);

        // Uji refund 50%: koin utama dikembalikan terlebih dahulu
        $mentee2 = $this->makeUser('mentee.half@umrah.ac.id', 'mentee');
        PromoLot::create([
            'user_id' => $mentee2->id,
            'source' => 'misi',
            'amount' => 10,
            'remaining' => 10,
            'expires_at' => now()->addDays(20),
        ]);
        $p2 = $mentee2->menteeProfile;
        $p2->main_balance = 10;
        $p2->promo_balance = 10;
        $p2->save();

        $slot2 = $this->pickSlotFarEnough($mentor, 72);
        Sanctum::actingAs($mentee2);
        $bookingId2 = $this->postJson('/api/bookings', [
            'mentor_id' => $mentor->id,
            'start_at' => $slot2,
        ])->assertCreated()->json('booking.id');

        $half = app(EscrowService::class)->refund(Booking::findOrFail($bookingId2), 50);
        $this->assertSame(['main' => 10, 'promo' => 0], $half);

        $this->assertSame(10, BookingCoinAllocation::where('booking_id', $bookingId2)->where('coin_type', 'utama')->value('refunded_amount'));
        $this->assertSame(0, BookingCoinAllocation::where('booking_id', $bookingId2)->where('coin_type', 'promo')->value('refunded_amount'));
    }

    public function test_refresh_token_rotasi_dan_reuse_detection(): void
    {
        $user = $this->makeUser('refresh.user@umrah.ac.id', 'mentee');

        $login = $this->postJson('/api/login', [
            'email' => $user->email,
            'password' => 'Passw0rdA',
        ])->assertOk()->json();

        $this->assertNotEmpty($login['token']);
        $this->assertNotEmpty($login['refresh_token']);
        $this->assertSame(3600, $login['expires_in']);

        $rt1 = $login['refresh_token'];

        $rotated = $this->postJson('/api/refresh', [
            'refresh_token' => $rt1,
        ])->assertOk()->json();

        $this->assertNotEmpty($rotated['token']);
        $this->assertNotEmpty($rotated['refresh_token']);
        $this->assertNotSame($rt1, $rotated['refresh_token']);

        $this->withHeader('Authorization', 'Bearer '.$rotated['token'])
            ->getJson('/api/me')
            ->assertOk()
            ->assertJsonPath('user.email', $user->email);

        // Reuse detection: memakai ulang rt1 mencabut seluruh family & Sanctum token
        $this->postJson('/api/refresh', [
            'refresh_token' => $rt1,
        ])->assertStatus(401)->assertJsonPath('code', 'refresh_token_reuse');

        $this->postJson('/api/refresh', [
            'refresh_token' => $rotated['refresh_token'],
        ])->assertStatus(401);

        $this->assertSame(0, DB::table('personal_access_tokens')->where('tokenable_id', $user->id)->count());
    }

    public function test_refresh_token_dicabut_saat_logout_expired_dan_suspend(): void
    {
        $user = $this->makeUser('refresh.revoke@umrah.ac.id', 'mentee');

        $login = $this->postJson('/api/login', [
            'email' => $user->email,
            'password' => 'Passw0rdA',
        ])->assertOk()->json();

        $this->withHeader('Authorization', 'Bearer '.$login['token'])
            ->postJson('/api/logout', ['refresh_token' => $login['refresh_token']])
            ->assertOk();

        $this->postJson('/api/refresh', [
            'refresh_token' => $login['refresh_token'],
        ])->assertStatus(401);

        // Uji expired token
        $login2 = $this->postJson('/api/login', [
            'email' => $user->email,
            'password' => 'Passw0rdA',
        ])->assertOk()->json();

        DB::table('refresh_tokens')
            ->where('token_hash', hash('sha256', $login2['refresh_token']))
            ->update(['expires_at' => now()->subMinute()]);

        $this->postJson('/api/refresh', [
            'refresh_token' => $login2['refresh_token'],
        ])->assertStatus(401)->assertJsonPath('code', 'refresh_token_expired');

        // Uji suspend mencabut refresh token
        $login3 = $this->postJson('/api/login', [
            'email' => $user->email,
            'password' => 'Passw0rdA',
        ])->assertOk()->json();

        $admin = $this->makeUser('super.revoke@umrah.ac.id', 'super_admin', false);
        app(AccountService::class)->setStatus($admin, (int) $user->id, 'suspended', 'Pelanggaran berulang pada sesi.');

        $this->postJson('/api/refresh', [
            'refresh_token' => $login3['refresh_token'],
        ])->assertStatus(401);
    }

    public function test_signed_url_dokumen_verifikasi_terenkripsi_audit_tamper_dan_idor(): void
    {
        Storage::fake('local');

        $mentor = $this->makeMentor('mentor.doc@umrah.ac.id', 20);
        $mentee = $this->makeUser('mentee.doc@umrah.ac.id', 'mentee');
        $verifier = $this->makeUser('verif.doc@umrah.ac.id', 'admin_verifikator', false);
        $super = $this->makeUser('super.doc@umrah.ac.id', 'super_admin', false);

        $pdfBytes = "%PDF-1.4\nMentlify Verifikasi Test\n%%EOF";
        $uploaded = UploadedFile::fake()->createWithContent('ktm.pdf', $pdfBytes);
        $encPath = EncryptedDocument::storeUploaded($uploaded, 'verifications/'.$mentor->id);

        $submission = VerificationSubmission::create([
            'mentor_id' => $mentor->id,
            'document_type' => 'ktm',
            'document_path' => $encPath,
            'status' => 'menunggu',
        ]);

        // Mentee tidak berhak meminta signed URL dokumen verifikasi
        Sanctum::actingAs($mentee);
        $this->postJson('/api/files/signed-url', [
            'type' => 'verification',
            'id' => $submission->id,
        ])->assertStatus(403);

        // Verifikator menerbitkan signed URL dan mengunduh berkas terdekripsi
        Sanctum::actingAs($verifier);
        $signed = $this->postJson('/api/files/signed-url', [
            'type' => 'verification',
            'id' => $submission->id,
        ])->assertOk()->json();

        $this->assertStringStartsWith('/api/files/download?', $signed['url']);
        $this->assertNotEmpty($signed['expires_at']);

        $download = $this->get($signed['url'])->assertOk();
        $this->assertSame($pdfBytes, $download->getContent());
        $this->assertStringContainsString('no-store', (string) $download->headers->get('Cache-Control'));
        $this->assertSame('nosniff', $download->headers->get('X-Content-Type-Options'));

        $this->assertTrue(
            DB::table('audit_logs')
                ->where('actor_id', $verifier->id)
                ->where('action', 'berkas.unduh_signed')
                ->where('target_type', 'verification_submission')
                ->where('target_id', $submission->id)
                ->exists()
        );

        // Signature yang dimodifikasi ditolak
        $this->get($signed['url'].'tamper')->assertStatus(403)->assertJsonPath('code', 'signed_url_invalid');

        // Signed URL milik verifikator tidak boleh dipakai akun lain (anti-IDOR forwarding)
        Sanctum::actingAs($super);
        $this->get($signed['url'])->assertStatus(403)->assertJsonPath('code', 'signed_url_user_mismatch');

        // Signed URL kedaluwarsa ditolak
        Sanctum::actingAs($verifier);
        $this->travel(6)->minutes();
        $this->get($signed['url'])->assertStatus(403)->assertJsonPath('code', 'signed_url_invalid');
    }

    public function test_signed_url_lampiran_chat_dan_sengketa_sesuai_hak_akses(): void
    {
        Storage::fake('local');

        $mentor = $this->makeMentor('mentor.att@umrah.ac.id', 20);
        $mentee = $this->makeUser('mentee.att@umrah.ac.id', 'mentee');
        $outsider = $this->makeUser('outsider.att@umrah.ac.id', 'mentee');
        $disputeAdmin = $this->makeUser('sengketa.att@umrah.ac.id', 'admin_sengketa', false);

        $mp = $mentee->menteeProfile;
        $mp->main_balance = 100;
        $mp->save();

        $slot = $this->pickSlotFarEnough($mentor, 48);
        Sanctum::actingAs($mentee);
        $bookingId = $this->postJson('/api/bookings', [
            'mentor_id' => $mentor->id,
            'start_at' => $slot,
        ])->assertCreated()->json('booking.id');

        Sanctum::actingAs($mentor);
        $this->postJson("/api/bookings/{$bookingId}/confirm", [
            'meeting_url' => 'https://meet.google.com/abc-defg-hij',
        ])->assertOk();

        // Mentee kirim lampiran chat
        Sanctum::actingAs($mentee);
        $chatContent = "%PDF-1.4\nMateri Sesi\n%%EOF";
        $chatMsgId = $this->post("/api/bookings/{$bookingId}/messages", [
            'body' => 'Ini materi bimbingan.',
            'attachment' => UploadedFile::fake()->createWithContent('materi.pdf', $chatContent),
        ])->assertCreated()->json('message.id');

        // Mentee & Mentor dapat mengakses via signed URL
        $signedMentee = $this->postJson('/api/files/signed-url', [
            'type' => 'chat_message',
            'id' => $chatMsgId,
        ])->assertOk()->json('url');
        $this->get($signedMentee)->assertOk();

        Sanctum::actingAs($outsider);
        $this->postJson('/api/files/signed-url', [
            'type' => 'chat_message',
            'id' => $chatMsgId,
        ])->assertStatus(403);

        // Admin sengketa ditolak sebelum booking masuk sengketa
        Sanctum::actingAs($disputeAdmin);
        $this->postJson('/api/files/signed-url', [
            'type' => 'chat_message',
            'id' => $chatMsgId,
        ])->assertStatus(403);

        // Buat record sengketa + catatan berlampiran
        $disputeId = DB::table('disputes')->insertGetId([
            'booking_id' => $bookingId,
            'opened_by' => $mentee->id,
            'reason' => 'mentor_no_show',
            'description' => 'Mentor belum hadir pada jadwal sesi.',
            'status' => 'terbuka',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $notePath = 'disputes/'.$disputeId.'/bukti.pdf';
        Storage::put($notePath, "%PDF-1.4\nBukti Sengketa\n%%EOF");
        $noteId = DB::table('dispute_notes')->insertGetId([
            'dispute_id' => $disputeId,
            'user_id' => $mentee->id,
            'author_role' => 'mentee',
            'kind' => 'bukti',
            'body' => 'Terlampir tangkapan layar ruang tunggu.',
            'attachment_path' => $notePath,
            'attachment_name' => 'bukti.pdf',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // Setelah ada sengketa, admin sengketa bisa akses lampiran chat & lampiran sengketa via signed URL
        Sanctum::actingAs($disputeAdmin);
        $signedChatAdmin = $this->postJson('/api/files/signed-url', [
            'type' => 'chat_message',
            'id' => $chatMsgId,
        ])->assertOk()->json('url');
        $this->get($signedChatAdmin)->assertOk();

        $signedNoteAdmin = $this->postJson('/api/files/signed-url', [
            'type' => 'dispute_note',
            'id' => $noteId,
        ])->assertOk()->json('url');
        $this->get($signedNoteAdmin)->assertOk();

        Sanctum::actingAs($outsider);
        $this->postJson('/api/files/signed-url', [
            'type' => 'dispute_note',
            'id' => $noteId,
        ])->assertStatus(403);
    }

    public function test_signed_url_account_review_hanya_saat_terbuka(): void
    {
        Storage::fake('local');

        $mentor = $this->makeMentor('mentor.ar@umrah.ac.id', 20);
        $disputeAdmin = $this->makeUser('sengketa.ar@umrah.ac.id', 'admin_sengketa', false);

        $pdfBytes = "%PDF-1.4\nDokumen Review Akun\n%%EOF";
        $encPath = EncryptedDocument::storeUploaded(
            UploadedFile::fake()->createWithContent('ktm-ar.pdf', $pdfBytes),
            'verifications/'.$mentor->id
        );

        VerificationSubmission::create([
            'mentor_id' => $mentor->id,
            'document_type' => 'ktm',
            'document_path' => $encPath,
            'status' => 'disetujui',
        ]);

        $arId = DB::table('account_reviews')->insertGetId([
            'user_id' => $mentor->id,
            'trigger_type' => 'pelanggaran_mentor',
            'status' => 'terbuka',
            'summary' => 'Akumulasi pelanggaran mentor perlu ditinjau.',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($disputeAdmin);
        $url = $this->postJson('/api/files/signed-url', [
            'type' => 'account_review',
            'id' => $arId,
        ])->assertOk()->json('url');

        $this->get($url)->assertOk()->assertSee('Dokumen Review Akun', false);

        // Setelah peninjauan selesai, tautan lama maupun baru ditolak 403
        DB::table('account_reviews')->where('id', $arId)->update(['status' => 'selesai']);
        $this->get($url)->assertStatus(403)->assertJsonPath('code', 'peninjauan_ditutup');
        $this->postJson('/api/files/signed-url', [
            'type' => 'account_review',
            'id' => $arId,
        ])->assertStatus(403)->assertJsonPath('code', 'peninjauan_ditutup');
    }
}
