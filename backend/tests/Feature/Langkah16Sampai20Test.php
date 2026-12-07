<?php

namespace Tests\Feature;

use App\Models\Availability;
use App\Models\MentorProfile;
use App\Models\PromoLot;
use App\Models\Topic;
use App\Models\User;
use App\Notifications\PasswordResetNotification;
use App\Services\AuditLogger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class Langkah16Sampai20Test extends TestCase
{
    use RefreshDatabase;

    private function user(string $email, string $role, bool $wallet = true): User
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

        if ($wallet) {
            $u->menteeProfile()->firstOrCreate([]);
        }

        return $u;
    }

    private function mentor(string $email, int $rate = 20): User
    {
        $u = $this->user($email, 'mentor');
        $p = new MentorProfile();
        $p->user_id = $u->id;
        $p->mentor_type = 'mahasiswa';
        $p->verification_status = 'disetujui';
        $p->rate_per_session = $rate;
        $p->save();

        $topic = Topic::firstOrCreate(['name' => 'Frontend'], ['category' => 'Frontend']);
        $p->topics()->sync([$topic->id]);

        foreach (range(1, 7) as $d) {
            Availability::create(['mentor_id' => $u->id, 'day_of_week' => $d, 'start_time' => '00:00:00', 'end_time' => '24:00:00', 'timezone' => 'WIB']);
        }

        return $u;
    }

    private function admin(string $role): User
    {

        return User::where('email', $role.'@mentlify.test')->first() ?? $this->user($role.'@mentlify.test', $role, false);
    }

    private function scenario(string $tag, int $price = 20): array
    {
        $mentor = $this->mentor("m$tag@umrah.ac.id", $price);
        $mentee = $this->user("e$tag@umrah.ac.id", 'mentee');
        $mp = $mentee->menteeProfile;
        $mp->main_balance = 100;
        $mp->save();

        Sanctum::actingAs($this->user("lihat$tag@umrah.ac.id", 'mentee'));
        $slot = $this->getJson('/api/mentors/'.$mentor->id)->assertOk()->json('mentor.next_slots')[0];

        Sanctum::actingAs($mentee);
        $id = $this->postJson('/api/bookings', ['mentor_id' => $mentor->id, 'start_at' => $slot])->assertCreated()->json('booking.id');

        Sanctum::actingAs($mentor);
        $this->postJson("/api/bookings/$id/confirm", ['meeting_url' => 'https://meet.google.com/abc-defg-hij'])->assertOk();

        return [$mentor, $mentee, $id];
    }

    private function finish(int $bookingId): void
    {
        DB::table('bookings')->where('id', $bookingId)->update(['status' => 'selesai', 'completed_at' => now(), 'active_slot' => null]);
    }

    private function mentorRow(User $m): object
    {
        return DB::table('mentor_profiles')->where('user_id', $m->id)->first();
    }

    public function test_mentee_memberi_ulasan_dan_rating_mentor_dihitung(): void
    {
        [$mentor, $mentee, $id] = $this->scenario('r1');
        $this->finish($id);

        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/$id/review", ['rating' => 5, 'comment' => 'Penjelasannya jelas sekali.'])
            ->assertCreated()->assertJsonPath('review.rating', 5);

        $m = $this->mentorRow($mentor);
        $this->assertSame(1, (int) $m->rating_count);
        $this->assertSame(5.0, (float) $m->rating_avg);

        Sanctum::actingAs($this->user('lain@umrah.ac.id', 'mentee'));
        $res = $this->getJson('/api/mentors/'.$mentor->id.'/reviews')->assertOk();
        $res->assertJsonPath('summary.rating_count', 1)->assertJsonPath('summary.is_new', true);
        $this->assertSame('Er1 T.', $res->json('data.0.mentee'));

        Sanctum::actingAs($mentor);
        $this->getJson('/api/mentor/reviews')->assertOk()->assertJsonCount(1, 'data');

        $this->assertSame(1, DB::table('app_notifications')->where('user_id', $mentor->id)->where('type', 'ulasan_baru')->count());
    }

    public function test_ulasan_ditolak_kalau_belum_selesai_dobel_atau_bukan_pemilik(): void
    {
        [$mentor, $mentee, $id] = $this->scenario('r2');

        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/$id/review", ['rating' => 4])->assertStatus(409)->assertJsonPath('code', 'belum_selesai');

        $this->finish($id);
        $this->postJson("/api/bookings/$id/review", ['rating' => 6])->assertStatus(422);
        $this->postJson("/api/bookings/$id/review", ['rating' => 4])->assertCreated();
        $this->postJson("/api/bookings/$id/review", ['rating' => 3])->assertStatus(409)->assertJsonPath('code', 'sudah_diulas');

        Sanctum::actingAs($this->user('orang@umrah.ac.id', 'mentee'));
        $this->postJson("/api/bookings/$id/review", ['rating' => 3])->assertStatus(404);

        $this->assertSame(1, (int) $this->mentorRow($mentor)->rating_count);
    }

    public function test_moderasi_ulasan_menyembunyikan_dan_mengembalikan_rating(): void
    {
        [$mentor, $mentee, $id] = $this->scenario('r3');
        $this->finish($id);

        Sanctum::actingAs($mentee);
        $rid = $this->postJson("/api/bookings/$id/review", ['rating' => 1, 'comment' => 'Kasar dan tidak pantas.'])->assertCreated()->json('review.id');

        $sengketa = $this->admin('admin_sengketa');
        Sanctum::actingAs($sengketa);
        $this->postJson("/api/admin/reviews/$rid/hide", [])->assertStatus(422);
        $this->postJson("/api/admin/reviews/$rid/hide", ['note' => 'Mengandung kata kasar.'])->assertOk();

        $m = $this->mentorRow($mentor);
        $this->assertSame(0, (int) $m->rating_count);
        $this->assertSame(0.0, (float) $m->rating_avg);
        $this->postJson("/api/admin/reviews/$rid/hide", ['note' => 'Sekali lagi.'])->assertStatus(409);
        $this->getJson('/api/admin/reviews?status=disembunyikan')->assertOk()->assertJsonCount(1, 'data');
        $this->assertDatabaseHas('audit_logs', ['action' => 'ulasan.sembunyikan', 'target_id' => $rid, 'actor_id' => $sengketa->id]);

        Sanctum::actingAs($mentee);
        $this->getJson('/api/mentors/'.$mentor->id.'/reviews')->assertOk()->assertJsonCount(0, 'data');

        Sanctum::actingAs($sengketa);
        $this->postJson("/api/admin/reviews/$rid/restore", [])->assertOk();
        $this->assertSame(1, (int) $this->mentorRow($mentor)->rating_count);

        foreach ([$mentor, $mentee, $this->admin('admin_verifikator'), $this->admin('admin_keuangan')] as $other) {
            Sanctum::actingAs($other);
            $this->postJson("/api/admin/reviews/$rid/hide", ['note' => 'Coba-coba saja.'])->assertStatus(403);
        }

        $this->assertTrue(app(AuditLogger::class)->verify()['valid']);
    }

    private function mentorWithEarnings(string $email, int $redeemable, int $nonRedeemable = 0): User
    {
        $m = $this->mentor($email);
        DB::table('mentor_profiles')->where('user_id', $m->id)->update(['redeemable_balance' => $redeemable, 'non_redeemable_balance' => $nonRedeemable]);

        return $m;
    }

    private const REK = ['bank_name' => 'BRI', 'account_name' => 'Tester Mentor', 'account_number' => '1234567890'];

    public function test_payout_biaya_5_persen_dan_koin_ditahan(): void
    {
        $keuangan = $this->admin('admin_keuangan');
        $m = $this->mentorWithEarnings('pm1@umrah.ac.id', 150);

        Sanctum::actingAs($m);
        $this->postJson('/api/mentor/payouts', ['coins' => 100] + self::REK)->assertCreated()
            ->assertJsonPath('payout.amount_idr', 100000)
            ->assertJsonPath('payout.fee_idr', 5000)
            ->assertJsonPath('payout.net_idr', 95000)
            ->assertJsonPath('payout.status', 'menunggu');

        $row = $this->mentorRow($m);
        $this->assertSame(50, (int) $row->redeemable_balance);
        $this->assertSame(100, (int) $row->held_payout_balance);

        $this->getJson('/api/mentor/payouts')->assertOk()->assertJsonPath('rules.min_coins', 100)->assertJsonPath('balance.held_payout', 100);

        $this->assertSame(1, DB::table('app_notifications')->where('user_id', $keuangan->id)->where('type', 'payout_baru')->count());
    }

    public function test_payout_aturan_minimum_saldo_dan_koin_promo(): void
    {
        $m = $this->mentorWithEarnings('pm2@umrah.ac.id', 120, 500);

        Sanctum::actingAs($m);
        $this->postJson('/api/mentor/payouts', ['coins' => 99] + self::REK)->assertStatus(422)->assertJsonPath('code', 'di_bawah_minimum');
        $this->postJson('/api/mentor/payouts', ['coins' => 121] + self::REK)->assertStatus(422)->assertJsonPath('code', 'saldo_kurang');
        $this->postJson('/api/mentor/payouts', ['coins' => 100, 'bank_name' => 'BRI', 'account_name' => 'X Y', 'account_number' => 'abc'])->assertStatus(422);

        Sanctum::actingAs($this->user('mentee-p@umrah.ac.id', 'mentee'));
        $this->postJson('/api/mentor/payouts', ['coins' => 100] + self::REK)->assertStatus(403);

        $this->assertSame(0, DB::table('payouts')->count());
    }

    public function test_admin_keuangan_membayar_dan_menolak_payout(): void
    {
        $keuangan = $this->admin('admin_keuangan');
        $m = $this->mentorWithEarnings('pm3@umrah.ac.id', 300);

        Sanctum::actingAs($m);
        $p1 = $this->postJson('/api/mentor/payouts', ['coins' => 100] + self::REK)->json('payout.id');
        $p2 = $this->postJson('/api/mentor/payouts', ['coins' => 100] + self::REK)->json('payout.id');

        foreach ([$this->admin('super_admin'), $this->admin('admin_sengketa'), $this->admin('admin_verifikator')] as $other) {
            Sanctum::actingAs($other);
            $this->postJson("/api/admin/payouts/$p1/pay", ['transfer_ref' => 'TRX-1'])->assertStatus(403);
        }
        Sanctum::actingAs($this->admin('admin_sengketa'));
        $this->getJson('/api/admin/payouts')->assertStatus(403);
        Sanctum::actingAs($m);
        $this->getJson('/api/admin/payouts')->assertStatus(403);

        Sanctum::actingAs($this->admin('super_admin'));
        $this->getJson('/api/admin/payouts')->assertOk()->assertJsonCount(2, 'data');

        Sanctum::actingAs($keuangan);
        $this->postJson("/api/admin/payouts/$p1/pay", [])->assertStatus(422);
        $this->postJson("/api/admin/payouts/$p1/pay", ['transfer_ref' => 'TRX-1'])->assertOk()->assertJsonPath('payout.status', 'dibayar');
        $this->postJson("/api/admin/payouts/$p1/pay", ['transfer_ref' => 'TRX-2'])->assertStatus(409);

        $row = $this->mentorRow($m);
        $this->assertSame(100, (int) $row->held_payout_balance);
        $this->assertSame(100, (int) $row->redeemable_balance);

        $this->postJson("/api/admin/payouts/$p2/reject", [])->assertStatus(422);
        $this->postJson("/api/admin/payouts/$p2/reject", ['note' => 'Nomor rekening tidak cocok.'])->assertOk()->assertJsonPath('payout.status', 'ditolak');

        $row = $this->mentorRow($m);
        $this->assertSame(0, (int) $row->held_payout_balance);
        $this->assertSame(200, (int) $row->redeemable_balance);

        $this->assertDatabaseHas('audit_logs', ['action' => 'payout.dibayar', 'target_id' => $p1, 'actor_id' => $keuangan->id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'payout.ditolak', 'target_id' => $p2, 'actor_id' => $keuangan->id]);
        $this->assertTrue(app(AuditLogger::class)->verify()['valid']);

        $this->assertSame(1, DB::table('app_notifications')->where('user_id', $m->id)->where('type', 'payout_dibayar')->count());
        $this->assertSame(1, DB::table('app_notifications')->where('user_id', $m->id)->where('type', 'payout_ditolak')->count());

        $s = $this->getJson('/api/admin/payouts/summary')->assertOk()->json();
        $this->assertSame(1, $s['payouts_paid']['count']);
        $this->assertSame(95000, $s['payouts_paid']['net_idr']);
        $this->assertSame(5000, $s['payout_fee']['fee_idr']);
        $this->assertSame(0, $s['payouts_pending']['count']);
    }

    public function test_ringkasan_keuangan_menghitung_koin_batal_yang_tidak_dikembalikan(): void
    {
        [$mentor, $mentee, $id] = $this->scenario('f1', 20);

        DB::table('bookings')->where('id', $id)->update([
            'status' => 'dibatalkan_mentee', 'escrow_main' => 20, 'escrow_promo' => 0, 'refunded_main' => 0, 'refunded_promo' => 0,
        ]);

        Sanctum::actingAs($this->admin('admin_keuangan'));
        $s = $this->getJson('/api/admin/payouts/summary')->assertOk()->json();
        $this->assertSame(20, $s['cancellation_forfeit']['main_coins']);
        $this->assertSame(20000, $s['cancellation_forfeit']['main_idr']);
    }

    public function test_notifikasi_daftar_tandai_dibaca_dan_isolasi(): void
    {
        [$mentor, $mentee, $id] = $this->scenario('n1');

        Sanctum::actingAs($mentor);
        $res = $this->getJson('/api/notifications')->assertOk();
        $this->assertSame(1, $res->json('unread_count'));
        $this->assertSame('booking_baru', $res->json('data.0.type'));
        $nid = $res->json('data.0.id');

        Sanctum::actingAs($mentee);
        $this->assertSame('booking_dikonfirmasi', $this->getJson('/api/notifications')->json('data.0.type'));

        $this->postJson("/api/notifications/$nid/read")->assertStatus(404);

        Sanctum::actingAs($mentor);
        $this->postJson("/api/notifications/$nid/read")->assertOk()->assertJsonPath('notification.read', true);
        $this->assertSame(0, $this->getJson('/api/notifications?unread=1')->json('unread_count'));

        Sanctum::actingAs($mentee);
        $this->postJson('/api/notifications/read-all')->assertOk();
        $this->assertSame(0, $this->getJson('/api/notifications')->json('unread_count'));
    }

    public function test_pembatalan_dan_sengketa_mengirim_notifikasi(): void
    {
        $sengketa = $this->admin('admin_sengketa');
        [$mentor, $mentee, $id] = $this->scenario('n2');

        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/$id/cancel", [])->assertOk();
        $this->assertSame(1, DB::table('app_notifications')->where('user_id', $mentor->id)->where('type', 'booking_dibatalkan')->count());

        [$mentor2, $mentee2, $id2] = $this->scenario('n3');
        $b = \App\Models\Booking::find($id2);
        $did = app(\App\Services\DisputeService::class)->open($b, 'mentor_tidak_hadir', $mentee2->id, 'Tidak muncul.');

        foreach ([$mentee2, $mentor2, $sengketa] as $u) {
            $this->assertSame(1, DB::table('app_notifications')->where('user_id', $u->id)->whereIn('type', ['sengketa_dibuka', 'sengketa_baru'])->count(), 'user '.$u->id);
        }
        $this->assertGreaterThan(0, $did);
    }

    public function test_lupa_dan_atur_ulang_kata_sandi(): void
    {
        Notification::fake();
        $u = $this->user('lupa@umrah.ac.id', 'mentee');
        $u->createToken('lama');

        $a = $this->postJson('/api/password/forgot', ['email' => 'lupa@umrah.ac.id'])->assertOk()->json('message');
        $b = $this->postJson('/api/password/forgot', ['email' => 'tidakada@umrah.ac.id'])->assertOk()->json('message');
        $this->assertSame($a, $b);

        $token = null;
        Notification::assertSentTo($u, PasswordResetNotification::class, function ($n) use (&$token) {
            $token = $n->token;

            return true;
        });

        $base = ['email' => 'lupa@umrah.ac.id', 'token' => $token, 'password' => 'BaruPassw0rd', 'password_confirmation' => 'BaruPassw0rd'];

        $this->postJson('/api/password/reset', ['password' => 'lemah', 'password_confirmation' => 'lemah'] + $base)->assertStatus(422);
        $this->postJson('/api/password/reset', ['token' => 'salah'] + $base)->assertStatus(422);
        $this->postJson('/api/password/reset', $base)->assertOk();
        $this->postJson('/api/password/reset', $base)->assertStatus(422);

        $this->assertSame(0, $u->tokens()->count());
        $this->postJson('/api/login', ['email' => 'lupa@umrah.ac.id', 'password' => 'Passw0rdA'])->assertStatus(401);
        $this->postJson('/api/login', ['email' => 'lupa@umrah.ac.id', 'password' => 'BaruPassw0rd'])->assertOk();
    }

    public function test_hapus_akun_aturan_dan_anonimisasi(): void
    {
        $u = $this->user('hapus@umrah.ac.id', 'mentee');
        $mp = $u->menteeProfile;
        $mp->main_balance = 30;
        $mp->save();

        Sanctum::actingAs($u);
        $this->deleteJson('/api/me', ['password' => 'salah'])->assertStatus(422)->assertJsonPath('code', 'password_salah');
        $this->deleteJson('/api/me', ['password' => 'Passw0rdA'])->assertStatus(409)->assertJsonPath('code', 'saldo_tersisa');

        $this->deleteJson('/api/me', ['password' => 'Passw0rdA', 'acknowledge_balance_loss' => true])->assertOk();

        $u->refresh();
        $this->assertSame('deleted', $u->account_status);
        $this->assertSame('Pengguna Terhapus', $u->name);
        $this->assertStringNotContainsString('hapus@umrah.ac.id', $u->email);
        $this->assertSame(0, (int) DB::table('mentee_profiles')->where('user_id', $u->id)->value('main_balance'));
        $this->postJson('/api/login', ['email' => 'hapus@umrah.ac.id', 'password' => 'Passw0rdA'])->assertStatus(401);
        $this->assertDatabaseHas('audit_logs', ['action' => 'akun.dihapus', 'target_id' => $u->id]);
    }

    public function test_hapus_akun_ditolak_kalau_ada_sesi_aktif_atau_payout_atau_admin(): void
    {
        [$mentor, $mentee, $id] = $this->scenario('h1');

        Sanctum::actingAs($mentee);
        $this->deleteJson('/api/me', ['password' => 'Passw0rdA', 'acknowledge_balance_loss' => true])->assertStatus(409)->assertJsonPath('code', 'booking_aktif');
        Sanctum::actingAs($mentor);
        $this->deleteJson('/api/me', ['password' => 'Passw0rdA', 'acknowledge_balance_loss' => true])->assertStatus(409)->assertJsonPath('code', 'booking_aktif');

        $m2 = $this->mentorWithEarnings('h2@umrah.ac.id', 100);
        Sanctum::actingAs($m2);
        $this->postJson('/api/mentor/payouts', ['coins' => 100] + self::REK)->assertCreated();
        $this->deleteJson('/api/me', ['password' => 'Passw0rdA', 'acknowledge_balance_loss' => true])->assertStatus(409)->assertJsonPath('code', 'payout_berjalan');

        Sanctum::actingAs($this->admin('admin_verifikator'));
        $this->deleteJson('/api/me', ['password' => 'Passw0rdA'])->assertStatus(403);
    }

    public function test_hapus_akun_mentor_hilang_dari_pencarian(): void
    {
        $m = $this->mentor('hm@umrah.ac.id');
        $viewer = $this->user('cari@umrah.ac.id', 'mentee');

        Sanctum::actingAs($viewer);
        $this->getJson('/api/mentors?all=1')->assertOk()->assertJsonFragment(['name' => $m->name]);

        Sanctum::actingAs($m);
        $this->deleteJson('/api/me', ['password' => 'Passw0rdA', 'acknowledge_balance_loss' => true])->assertOk();

        Sanctum::actingAs($viewer);
        $this->getJson('/api/mentors?all=1')->assertOk()->assertJsonMissing(['name' => $m->name]);
    }

    public function test_admin_meninjau_akun_tangguhkan_blokir_dan_aktifkan(): void
    {
        $verifikator = $this->admin('admin_verifikator');
        $super = $this->admin('super_admin');
        $target = $this->user('target@umrah.ac.id', 'mentee');
        $target->createToken('sesi');

        // Sesuai SRS 5.16, Mentor Verifier tidak punya akses ke manajemen/suspensi akun (403).
        Sanctum::actingAs($verifikator);
        $this->getJson('/api/admin/users')->assertStatus(403);
        $this->postJson('/api/admin/users/'.$target->id.'/status', ['status' => 'suspended', 'reason' => 'Coba tangguhkan.'])->assertStatus(403);

        Sanctum::actingAs($super);
        $this->getJson('/api/admin/users?role=mentee&q=target')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/admin/users/'.$target->id)->assertOk()->assertJsonPath('user.account_status', 'active');

        $this->postJson('/api/admin/users/'.$target->id.'/status', ['status' => 'suspended'])->assertStatus(422)->assertJsonPath('code', 'alasan_wajib');
        $this->postJson('/api/admin/users/'.$target->id.'/status', ['status' => 'suspended', 'reason' => 'Dilaporkan beberapa mentor.'])->assertOk()
            ->assertJsonPath('user.account_status', 'suspended');

        $this->assertSame(0, $target->tokens()->count());
        $this->postJson('/api/login', ['email' => 'target@umrah.ac.id', 'password' => 'Passw0rdA'])
            ->assertOk()
            ->assertJsonPath('read_only', true);
        $this->assertDatabaseHas('audit_logs', ['action' => 'akun.status', 'target_id' => $target->id, 'actor_id' => $super->id]);

        $this->postJson('/api/admin/users/'.$target->id.'/status', ['status' => 'active'])->assertOk();
        $this->postJson('/api/login', ['email' => 'target@umrah.ac.id', 'password' => 'Passw0rdA'])->assertOk();

        $this->postJson('/api/admin/users/'.$target->id.'/status', ['status' => 'blocked', 'reason' => 'Pelanggaran berat.'])->assertOk();
        Sanctum::actingAs($verifikator);
        $this->postJson('/api/admin/users/'.$target->id.'/status', ['status' => 'active'])->assertStatus(403);

        Sanctum::actingAs($super);
        $this->postJson('/api/admin/users/'.$super->id.'/status', ['status' => 'suspended', 'reason' => 'Percobaan saja.'])->assertStatus(403);
        $this->postJson('/api/admin/users/'.$verifikator->id.'/status', ['status' => 'suspended', 'reason' => 'Percobaan saja.'])->assertStatus(403);
        Sanctum::actingAs($this->admin('admin_keuangan'));
        $this->getJson('/api/admin/users')->assertStatus(403);
        Sanctum::actingAs($target);
        $this->getJson('/api/admin/users')->assertStatus(403);

        $this->assertTrue(app(AuditLogger::class)->verify()['valid']);
    }

    private function soal(array $over = []): array
    {
        return $over + [
            'faculty' => 'FTKK',
            'topic' => 'Frontend',
            'question' => 'Method array untuk memfilter elemen adalah ...',
            'options' => ['array.map()', 'array.filter()', 'array.reduce()', 'array.find()'],
            'correct_index' => 1,
            'explanation' => 'filter() menghasilkan array baru.',
            'xp' => 15,
        ];
    }

    public function test_bank_soal_hanya_mentor_disetujui_dan_validasi_xp(): void
    {
        $m = $this->mentor('bs1@umrah.ac.id');

        Sanctum::actingAs($m);
        $id = $this->postJson('/api/mentor/question-bank', $this->soal())->assertCreated()->json('question.id');

        $this->postJson('/api/mentor/question-bank', $this->soal(['topic' => 'Statistik']))->assertStatus(422)->assertJsonPath('code', 'topik_tidak_sesuai');
        $this->postJson('/api/mentor/question-bank', $this->soal(['xp' => 25]))->assertStatus(422);
        $this->postJson('/api/mentor/question-bank', $this->soal(['xp' => 4]))->assertStatus(422);
        $this->postJson('/api/mentor/question-bank', $this->soal(['options' => ['a', 'b', 'c']]))->assertStatus(422);
        $this->postJson('/api/mentor/question-bank', $this->soal(['correct_index' => 4]))->assertStatus(422);

        $this->putJson("/api/mentor/question-bank/$id", $this->soal(['xp' => 20]))->assertOk()->assertJsonPath('question.xp', 20);
        $this->getJson('/api/mentor/question-bank')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('mentor_topics.0', 'Frontend');

        Sanctum::actingAs($this->mentor('bs2@umrah.ac.id'));
        $this->putJson("/api/mentor/question-bank/$id", $this->soal())->assertStatus(404);
        $this->deleteJson("/api/mentor/question-bank/$id")->assertStatus(404);
        Sanctum::actingAs($this->user('bs-mentee@umrah.ac.id', 'mentee'));
        $this->getJson('/api/mentor/question-bank')->assertStatus(403);

        $baru = $this->mentor('bs3@umrah.ac.id');
        DB::table('mentor_profiles')->where('user_id', $baru->id)->update(['verification_status' => 'menunggu']);
        Sanctum::actingAs($baru);
        $this->postJson('/api/mentor/question-bank', $this->soal())->assertStatus(403);

        Sanctum::actingAs($m);
        $this->deleteJson("/api/mentor/question-bank/$id")->assertOk();
        $this->assertSame(0, DB::table('question_bank')->count());
    }

    public function test_kuis_harian_xp_level_dan_streak(): void
    {
        $m = $this->mentor('kz1@umrah.ac.id');
        $mentee = $this->user('kz-mentee@umrah.ac.id', 'mentee');

        Sanctum::actingAs($m);
        $ids = [];
        foreach (range(1, 6) as $i) {
            $ids[] = $this->postJson('/api/mentor/question-bank', $this->soal(['question' => "Soal nomor $i ...", 'xp' => 20]))->assertCreated()->json('question.id');
        }

        Sanctum::actingAs($mentee);
        $daily = $this->getJson('/api/gamification/quiz/daily')->assertOk();
        $this->assertCount(5, $daily->json('questions'));
        $this->assertArrayNotHasKey('correct_index', $daily->json('questions.0'));

        $r = $this->postJson('/api/gamification/quiz/answer', ['question_id' => $ids[0], 'selected' => 0])->assertOk();
        $this->assertFalse($r->json('correct'));
        $this->assertSame(1, $r->json('correct_index'));
        $this->assertSame(0, $r->json('xp_awarded'));
        $this->assertSame(1, $r->json('stats.streak'));

        $this->postJson('/api/gamification/quiz/answer', ['question_id' => $ids[0], 'selected' => 1])->assertStatus(409)->assertJsonPath('code', 'sudah_dijawab');

        foreach (array_slice($ids, 1, 4) as $qid) {
            $this->postJson('/api/gamification/quiz/answer', ['question_id' => $qid, 'selected' => 1])->assertOk()->assertJsonPath('correct', true);
        }
        $this->assertSame(80, $this->getJson('/api/gamification')->json('stats.xp'));
        $this->postJson('/api/gamification/quiz/answer', ['question_id' => $ids[5], 'selected' => 1])->assertStatus(422)->assertJsonPath('code', 'batas_harian');

        $this->travelTo(now()->addDay());
        $r = $this->postJson('/api/gamification/quiz/answer', ['question_id' => $ids[5], 'selected' => 1])->assertOk();
        $this->assertSame(100, $r->json('stats.xp'));
        $this->assertSame(2, $r->json('stats.level'));
        $this->assertSame(0, $r->json('stats.xp_in_level'));
        $this->assertSame(2, $r->json('stats.streak'));

        $this->travelTo(now()->addDays(3));
        $this->assertSame(0, $this->getJson('/api/gamification')->json('stats.streak'));
        $this->postJson('/api/gamification/quiz/answer', ['question_id' => $ids[0], 'selected' => 1])->assertOk()->assertJsonPath('stats.streak', 1);

        Sanctum::actingAs($m);
        $this->getJson('/api/gamification/quiz/daily')->assertStatus(403);
    }

    public function test_misi_otomatis_reward_koin_profil_kosong_dan_peti_poin(): void
    {
        $mentee = $this->user('ms1@umrah.ac.id', 'mentee');
        Sanctum::actingAs($mentee);

        $me = $this->getJson('/api/me')->assertOk()->json();
        $this->assertNull($me['user']['avatar_id']);
        $this->assertNull($me['user']['prodi']);
        $this->assertNull($me['profile']['bio']);
        $this->assertSame(0, (int) $me['profile']['main_balance']);
        $this->assertSame(0, (int) $me['profile']['promo_balance']);

        $m = $this->getJson('/api/gamification/missions')->assertOk()->json();
        $this->assertCount(3, $m['missions']);
        $this->assertFalse($m['missions'][0]['completed']);
        $this->assertFalse($m['chest']['available']);

        $this->postJson('/api/gamification/missions/profil/claim')->assertStatus(422)->assertJsonPath('code', 'misi_otomatis');

        $topic = Topic::firstOrCreate(['name' => 'Frontend'], ['category' => 'Frontend']);
        $this->putJson('/api/mentee/profile', [
            'prodi' => 'Teknik Informatika',
            'avatar_id' => 3,
            'bio' => 'Mahasiswa semester 5.',
        ])->assertOk();
        $this->putJson('/api/me/topics', ['topic_ids' => [$topic->id]])->assertOk();

        $afterProfil = $this->getJson('/api/gamification/missions')->assertOk()->json();
        $this->assertTrue($afterProfil['missions'][0]['completed']);
        $this->assertSame(20, $afterProfil['stats']['xp']);
        $this->assertSame(15, $afterProfil['stats']['coins_total']);

        $this->postJson('/api/me/availabilities', [
            'day_of_week' => 1,
            'start_time' => '10:00',
            'end_time' => '12:00',
            'timezone' => 'WIB',
        ])->assertCreated();

        $afterJadwal = $this->getJson('/api/gamification/missions')->assertOk()->json();
        $this->assertTrue($afterJadwal['missions'][1]['completed']);
        $this->assertSame(40, $afterJadwal['stats']['xp']);
        $this->assertSame(25, $afterJadwal['stats']['coins_total']);

        $this->postJson('/api/gamification/missions/chest')->assertStatus(422)->assertJsonPath('code', 'misi_belum_lengkap');

        $mentor = $this->mentor('ms-mentor@umrah.ac.id', 20);
        $slot = $this->getJson('/api/mentors/'.$mentor->id)->assertOk()->json('mentor.next_slots')[0];
        $this->postJson('/api/bookings', ['mentor_id' => $mentor->id, 'start_at' => $slot])->assertCreated();

        $afterBook = $this->getJson('/api/gamification/missions')->assertOk()->json();
        $this->assertTrue($afterBook['missions'][2]['completed']);
        $this->assertTrue($afterBook['chest']['available']);
        $this->assertSame(90, $afterBook['stats']['xp']);
        $this->assertSame(20, $afterBook['stats']['coins_total']);

        $this->postJson('/api/gamification/missions/chest')->assertOk()->assertJsonPath('xp_awarded', 10);
        $this->postJson('/api/gamification/missions/chest')->assertStatus(409)->assertJsonPath('code', 'sudah_diklaim');
        $this->assertFalse($this->getJson('/api/gamification/missions')->json('chest.available'));
    }

    public function test_misi_otomatis_mentor_dan_profil_kosong(): void
    {
        $u = $this->user('mentor-baru@umrah.ac.id', 'mentor', false);
        $p = new MentorProfile();
        $p->user_id = $u->id;
        $p->mentor_type = 'mahasiswa';
        $p->verification_status = 'disetujui';
        $p->rate_per_session = 15;
        $p->save();

        Sanctum::actingAs($u);
        $m0 = $this->getJson('/api/gamification/missions')->assertOk()->json();
        $this->assertSame('mentor', $m0['role']);
        $this->assertSame(0, $m0['stats']['completed']);

        $topic = Topic::firstOrCreate(['name' => 'Frontend'], ['category' => 'Frontend']);
        $this->putJson('/api/mentor/profile', ['avatar_id' => 2, 'prodi' => 'Informatika', 'bio' => 'Siap mengajar.'])->assertOk();
        $this->putJson('/api/me/topics', ['topic_ids' => [$topic->id]])->assertOk();
        $this->postJson('/api/mentor/availabilities', ['day_of_week' => 2, 'start_time' => '13:00', 'end_time' => '15:00', 'timezone' => 'WIB'])->assertCreated();
        $this->postJson('/api/mentor/question-bank', $this->soal())->assertCreated();

        $m1 = $this->getJson('/api/gamification/missions')->assertOk()->json();
        $this->assertSame(3, $m1['stats']['completed']);
        $this->assertTrue($m1['missions'][0]['completed']);
        $this->assertTrue($m1['missions'][1]['completed']);
        $this->assertTrue($m1['missions'][2]['completed']);
    }

    public function test_konsol_super_admin_konfigurasi_paket_admin_koreksi_dan_pembatalan_sanksi(): void
    {
        $super = $this->admin('super_admin');
        $verifikator = $this->admin('admin_verifikator');
        [$mentor, $mentee, $bookingId] = $this->scenario('sa1', 30);

        Sanctum::actingAs($verifikator);
        $this->getJson('/api/admin/config')->assertStatus(403);
        $this->getJson('/api/admin/packages')->assertStatus(403);
        $this->getJson('/api/admin/admins')->assertStatus(403);
        $this->getJson('/api/admin/wallet-corrections')->assertStatus(403);

        Sanctum::actingAs($super);
        $this->getJson('/api/admin/config')->assertOk()->assertJsonPath('config.kurs_per_koin', 1000);
        $this->putJson('/api/admin/config', [
            'kurs_per_koin' => 1200,
            'tarif_minimum' => 5,
            'tarif_maksimum' => 120,
            'commission_percent' => 15,
            'full_refund_hours' => 24,
            'mentor_violation_hours' => 6,
            'sla_working_days' => 3,
            'match_weights' => ['topik' => 0.4, 'jadwal' => 0.3, 'rating' => 0.2, 'tarif' => 0.2],
        ])->assertStatus(422);

        $this->putJson('/api/admin/config', [
            'kurs_per_koin' => 1200,
            'tarif_minimum' => 5,
            'tarif_maksimum' => 120,
            'commission_percent' => 15,
            'full_refund_hours' => 24,
            'mentor_violation_hours' => 6,
            'sla_working_days' => 3,
            'match_weights' => ['topik' => 0.4, 'jadwal' => 0.3, 'rating' => 0.2, 'tarif' => 0.1],
        ])->assertOk()->assertJsonPath('config.kurs_per_koin', 1200);

        $this->getJson('/api/admin/packages')->assertOk()->assertJsonCount(5, 'packages');
        $this->postJson('/api/admin/packages', [
            'code' => 'P150',
            'harga' => 150000,
            'utama' => 150,
            'bonus' => 25,
            'label' => 'Promo UTS',
        ])->assertCreated();
        $this->postJson('/api/admin/packages/P150/toggle')->assertOk()->assertJsonPath('active', false);

        $newAdminId = $this->postJson('/api/admin/admins', [
            'name' => 'Admin Sengketa Dua',
            'email' => 'sengketa2@umrah.ac.id',
            'password' => 'Passw0rdAdm',
            'role' => 'admin_sengketa',
        ])->assertCreated()->json('admin.id');
        $this->postJson("/api/admin/admins/$newAdminId/toggle")->assertOk()->assertJsonPath('account_status', 'blocked');

        $beforeMain = (int) DB::table('mentee_profiles')->where('user_id', $mentee->id)->value('main_balance');
        $this->postJson('/api/admin/wallet-corrections', [
            'identifier' => "#BK-$bookingId",
            'booking_party' => 'mentee',
            'balance_type' => 'utama',
            'amount' => 15,
            'reason' => 'Kompensasi kesalahan sistem pembayaran.',
        ])->assertCreated();
        $this->assertSame($beforeMain + 15, (int) DB::table('mentee_profiles')->where('user_id', $mentee->id)->value('main_balance'));

        $this->postJson('/api/admin/users/'.$mentor->id.'/status', [
            'status' => 'suspended',
            'reason' => 'Pelanggaran berulang sebelum sesi.',
        ])->assertOk()->assertJsonPath('cancelled_bookings', 1);

        $this->assertSame('dibatalkan_sistem', DB::table('bookings')->where('id', $bookingId)->value('status'));
        $this->assertSame($beforeMain + 15 + 30, (int) DB::table('mentee_profiles')->where('user_id', $mentee->id)->value('main_balance'));
        $this->assertTrue(app(AuditLogger::class)->verify()['valid']);
    }
}
