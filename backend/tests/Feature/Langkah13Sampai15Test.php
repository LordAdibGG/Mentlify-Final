<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Availability;
use App\Models\Booking;
use App\Models\MentorProfile;
use App\Models\PromoLot;
use App\Models\Topic;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\SlaService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class Langkah13Sampai15Test extends TestCase
{
    use RefreshDatabase;

    private function user(string $email, string $role, bool $wallet = true): User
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

    private function fund(User $u, int $main, int $promo = 0): void
    {
        $mp = $u->menteeProfile;
        $mp->main_balance = $main;
        $mp->promo_balance = $promo;
        $mp->save();

        if ($promo > 0) {
            PromoLot::create(['user_id' => $u->id, 'source' => 'bonus_promo', 'amount' => $promo, 'remaining' => $promo, 'expires_at' => now()->addDays(60)]);
        }
    }

    private function balance(User $u): array
    {
        $p = $u->menteeProfile()->first();

        return ['main' => $p->main_balance, 'promo' => $p->promo_balance];
    }

    private function scenario(string $tag, int $price = 20, bool $confirm = true, int $main = 100, int $promo = 0): array
    {
        $mentor = $this->mentor("m$tag@umrah.ac.id", $price);
        $mentee = $this->user("e$tag@umrah.ac.id", 'mentee');
        $this->fund($mentee, $main, $promo);

        Sanctum::actingAs($this->user("lihat$tag@umrah.ac.id", 'mentee'));
        $slot = $this->getJson('/api/mentors/'.$mentor->id)->assertOk()->json('mentor.next_slots')[0];

        Sanctum::actingAs($mentee);
        $id = $this->postJson('/api/bookings', ['mentor_id' => $mentor->id, 'start_at' => $slot])->assertCreated()->json('booking.id');

        if ($confirm) {
            Sanctum::actingAs($mentor);
            $this->postJson("/api/bookings/$id/confirm", ['meeting_url' => 'https://meet.google.com/abc-defg-hij'])->assertOk();
        }

        return [$mentor, $mentee, $id, Carbon::parse($slot)];
    }

    private function admin(string $role): User
    {
        return $this->user($role.'@mentlify.test', $role, false);
    }

    private function mentorEarned(User $mentor): array
    {
        $m = DB::table('mentor_profiles')->where('user_id', $mentor->id)->first();

        return ['redeemable' => (int) $m->redeemable_balance, 'non' => (int) $m->non_redeemable_balance];
    }

    private function report(User $mentee, int $id, Carbon $start): int
    {
        $this->travelTo($start->copy()->addMinutes(16));
        Sanctum::actingAs($mentee);

        return $this->postJson("/api/bookings/$id/report-no-show", ['description' => 'Mentor tidak muncul sampai batas toleransi.'])
            ->assertCreated()->json('dispute_id');
    }

    public function test_mentee_batal_refund_bertingkat_100_50_0(): void
    {

        $kasus = [
            'tepat24jam' => [24 * 60, 100, 100],
            'lebih24jam' => [30 * 60, 100, 100],
            'sekitar12jam' => [12 * 60, 50, 90],
            'tepat6jam' => [6 * 60, 50, 90],
            'kurang6jam' => [6 * 60 - 1, 0, 80],
            'tiga_jam' => [3 * 60, 0, 80],
        ];

        foreach ($kasus as $tag => [$menit, $persen, $saldo]) {
            [$mentor, $mentee, $id, $start] = $this->scenario($tag);
            $this->assertSame(80, $this->balance($mentee)['main']);

            $this->travelTo($start->copy()->subMinutes($menit));
            Sanctum::actingAs($mentee);

            $this->getJson("/api/bookings/$id")->assertOk()
                ->assertJsonPath('booking.can_cancel', true)
                ->assertJsonPath('booking.cancel_refund_percent', $persen);

            $this->postJson("/api/bookings/$id/cancel", ['reason' => 'Ada keperluan'])->assertOk()
                ->assertJsonPath('refund_percent', $persen)
                ->assertJsonPath('booking.status', 'dibatalkan_mentee')
                ->assertJsonPath('booking.refund.percent', $persen);

            $this->assertSame($saldo, $this->balance($mentee)['main'], "saldo untuk kasus $tag");

            $expectedMentorEarn = match ($persen) {
                100 => 0,
                50 => 8,  // 10 koin - komisi 20%
                default => 16, // 20 koin - komisi 20%
            };
            $this->assertSame($expectedMentorEarn, $this->mentorEarned($mentor)['redeemable'], "pendapatan mentor untuk kasus $tag");
            $this->assertSame(0, (int) DB::table('mentor_profiles')->where('user_id', $mentor->id)->value('completed_sessions'));
            $this->travelBack();
        }
    }

    public function test_batal_saat_menunggu_selalu_100_persen_walau_mepet(): void
    {
        [, $mentee, $id, $start] = $this->scenario('menunggu', 20, false);

        // 2 jam 15 menit sebelum mulai: < 6 jam (biasanya 0%), tapi sebelum start_at - 2 jam agar belum kedaluwarsa
        $this->travelTo($start->copy()->subHours(2)->subMinutes(15));
        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/$id/cancel")->assertOk()->assertJsonPath('refund_percent', 100);
        $this->assertSame(100, $this->balance($mentee)['main']);
    }

    public function test_refund_sebagian_dibulatkan_ke_bawah_per_jenis_koin_dan_sisa_tetap_di_platform(): void
    {

        [$mentor, $mentee, $id, $start] = $this->scenario('bulat', 17, true, 100, 12);
        $this->assertSame(['main' => 95, 'promo' => 0], $this->balance($mentee));

        $this->travelTo($start->copy()->subHours(12));
        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/$id/cancel")->assertOk()
            ->assertJsonPath('booking.refund.main', 5)
            ->assertJsonPath('booking.refund.promo', 4)
            ->assertJsonPath('booking.refund.forfeited_main', 0)
            ->assertJsonPath('booking.refund.forfeited_promo', 8);

        $this->assertSame(['main' => 100, 'promo' => 4], $this->balance($mentee));
        $this->assertSame(4, (int) PromoLot::where('user_id', $mentee->id)->sum('remaining'));
        // Sisa 8 promo disalurkan ke Mentor dipotong komisi 20% (1) => 7 koin PromoLot (berlaku 90 hari)
        $this->assertSame(7, (int) $mentor->menteeProfile()->first()->promo_balance);
        $this->assertDatabaseHas('promo_lots', [
            'user_id' => $mentor->id,
            'source' => 'pendapatan_sesi',
            'amount' => 7,
            'remaining' => 7,
        ]);
    }

    public function test_refund_promo_lot_kedaluwarsa_membuat_lot_baru_7_hari(): void
    {
        [, $mentee, $id, $start] = $this->scenario('grace', 20, true, 100, 10);
        // Paksa lot promo asal kedaluwarsa sebelum refund terjadi (lebih lama dari travelTo -30j)
        PromoLot::where('user_id', $mentee->id)->update(['expires_at' => $start->copy()->subHours(31)]);

        $this->travelTo($start->copy()->subHours(30));
        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/$id/cancel")->assertOk()
            ->assertJsonPath('booking.refund.main', 10)
            ->assertJsonPath('booking.refund.promo', 10);

        $graceLot = PromoLot::where('user_id', $mentee->id)->where('source', 'refund')->first();
        $this->assertNotNull($graceLot);
        $this->assertSame(10, (int) $graceLot->remaining);
        $this->assertSame(7, (int) round(now()->floatDiffInDays($graceLot->expires_at, false)));
    }

    public function test_aturan_batal_mentee_status_waktu_dan_pemilik(): void
    {
        [$mentor, $mentee, $id, $start] = $this->scenario('aturan');

        Sanctum::actingAs($this->user('lain@umrah.ac.id', 'mentee'));
        $this->postJson("/api/bookings/$id/cancel")->assertStatus(404);

        $this->travelTo($start->copy()->addMinute());
        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/$id/cancel")->assertStatus(422)->assertJsonPath('code', 'sesi_sudah_mulai');
        $this->getJson("/api/bookings/$id")->assertJsonPath('booking.can_cancel', false);
        $this->travelBack();

        $this->travelTo($start->copy()->subHours(30));
        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/$id/cancel")->assertOk();
        $this->postJson("/api/bookings/$id/cancel")->assertStatus(409)->assertJsonPath('code', 'status_salah');
        $this->assertSame(100, $this->balance($mentee)['main']);
    }

    public function test_slot_bisa_dipesan_ulang_setelah_dibatalkan(): void
    {
        [$mentor, $mentee, $id, $start] = $this->scenario('ulang');

        $this->travelTo($start->copy()->subHours(30));
        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/$id/cancel")->assertOk();

        $lain = $this->user('pemesan@umrah.ac.id', 'mentee');
        $this->fund($lain, 50);
        Sanctum::actingAs($lain);
        $this->postJson('/api/bookings', ['mentor_id' => $mentor->id, 'start_at' => $start->format('Y-m-d\TH:i:s\Z')])->assertCreated();
    }

    public function test_mentor_batal_refund_100_dan_pelanggaran_hanya_jika_kurang_6_jam(): void
    {

        [$mentor, $mentee, $id, $start] = $this->scenario('mb1');
        $this->travelTo($start->copy()->subHours(10));
        Sanctum::actingAs($mentor);
        $this->getJson("/api/bookings/$id")->assertJsonPath('booking.cancel_is_violation', false);
        $this->postJson("/api/bookings/$id/cancel", ['reason' => 'Sakit'])->assertOk()
            ->assertJsonPath('refund_percent', 100)->assertJsonPath('violation', false)
            ->assertJsonPath('booking.status', 'dibatalkan_mentor');
        $this->assertSame(100, $this->balance($mentee)['main']);
        $this->assertSame(0, DB::table('mentor_violations')->where('mentor_id', $mentor->id)->count());
        $this->travelBack();

        [$mentor2, $mentee2, $id2, $start2] = $this->scenario('mb2');
        $this->travelTo($start2->copy()->subHours(5));
        Sanctum::actingAs($mentor2);
        $this->getJson("/api/bookings/$id2")->assertJsonPath('booking.cancel_is_violation', true);
        $this->postJson("/api/bookings/$id2/cancel")->assertOk()
            ->assertJsonPath('refund_percent', 100)->assertJsonPath('violation', true);
        $this->assertSame(100, $this->balance($mentee2)['main']);
        $this->assertDatabaseHas('mentor_violations', ['mentor_id' => $mentor2->id, 'booking_id' => $id2, 'type' => 'batal_mepet']);

        $this->getJson('/api/mentor/violations')->assertOk()
            ->assertJsonPath('total', 1)->assertJsonPath('violations.0.type', 'batal_mepet');
    }

    public function test_mentor_tidak_bisa_batal_saat_menunggu_dan_tidak_setelah_mulai(): void
    {
        [$mentor, , $id, $start] = $this->scenario('mm', 20, false);
        Sanctum::actingAs($mentor);
        $this->postJson("/api/bookings/$id/cancel")->assertStatus(409)->assertJsonPath('code', 'gunakan_tolak');

        $this->postJson("/api/bookings/$id/confirm", ['meeting_url' => 'https://zoom.us/j/123'])->assertOk();
        $this->travelTo($start->copy()->addMinute());
        $this->postJson("/api/bookings/$id/cancel")->assertStatus(422)->assertJsonPath('code', 'sesi_sudah_mulai');
    }

    public function test_sesi_tanpa_otp_dan_tanpa_laporan_masuk_peninjauan_admin_tanpa_auto_refund(): void
    {
        [$mentor, $mentee, $id, $start] = $this->scenario('gantung');

        $this->travelTo($start->copy()->addMinutes(70));
        Sanctum::actingAs($mentee);
        $this->getJson("/api/bookings/$id")->assertJsonPath('booking.status', 'dikonfirmasi');

        $this->travelTo($start->copy()->addMinutes(76));
        $this->getJson("/api/bookings/$id")->assertOk()
            ->assertJsonPath('booking.status', 'peninjauan_admin');
        $this->assertSame(80, $this->balance($mentee)['main']);
        $this->assertDatabaseHas('disputes', ['booking_id' => $id, 'reason' => 'otp_tidak_diinput']);
        $this->assertSame(0, DB::table('mentor_violations')->count());
        $this->assertSame(['redeemable' => 0, 'non' => 0], $this->mentorEarned($mentor));
    }

    public function test_lapor_mentor_tidak_hadir_jendela_waktu_dan_validasi(): void
    {
        [$mentor, $mentee, $id, $start] = $this->scenario('lapor');
        Sanctum::actingAs($mentee);

        $this->travelTo($start->copy()->addMinutes(14));
        $this->getJson("/api/bookings/$id")->assertJsonPath('booking.can_report_no_show', false);
        $this->postJson("/api/bookings/$id/report-no-show", ['description' => 'Mentor belum datang juga.'])
            ->assertStatus(422)->assertJsonPath('code', 'belum_waktunya');

        $this->travelTo($start->copy()->addMinutes(15));
        $this->getJson("/api/bookings/$id")->assertJsonPath('booking.can_report_no_show', true);

        $this->postJson("/api/bookings/$id/report-no-show", [])->assertStatus(422);
        $this->postJson("/api/bookings/$id/report-no-show", ['description' => 'pendek'])->assertStatus(422);

        Sanctum::actingAs($mentor);
        $this->postJson("/api/bookings/$id/report-no-show", ['description' => 'Mentor tidak hadir ya.'])->assertStatus(404);
        Sanctum::actingAs($this->user('lain@umrah.ac.id', 'mentee'));
        $this->postJson("/api/bookings/$id/report-no-show", ['description' => 'Bukan booking saya.'])->assertStatus(404);

        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/$id/report-no-show", ['description' => 'Mentor tidak muncul sampai 15 menit.'])
            ->assertCreated()->assertJsonPath('booking.status', 'peninjauan_admin');
        $this->assertSame(80, $this->balance($mentee)['main']);

        $this->postJson("/api/bookings/$id/report-no-show", ['description' => 'Lapor lagi untuk kedua kali.'])
            ->assertStatus(409)->assertJsonPath('code', 'status_salah');
    }

    public function test_lapor_batas_akhir_15_menit_setelah_selesai(): void
    {
        [, $mentee, $id, $start] = $this->scenario('batas');
        Sanctum::actingAs($mentee);

        $this->travelTo($start->copy()->addMinutes(75));
        $this->getJson("/api/bookings/$id")->assertJsonPath('booking.can_report_no_show', true);

        $this->travelBack();
        [, $mentee2, $id2, $start2] = $this->scenario('batas2');
        $this->travelTo($start2->copy()->addMinutes(76));
        Sanctum::actingAs($mentee2);
        $this->postJson("/api/bookings/$id2/report-no-show", ['description' => 'Terlambat melapor sekali.'])
            ->assertStatus(422)->assertJsonPath('code', 'terlambat');
    }

    public function test_lapor_juga_boleh_saat_mentor_sudah_checkin_tetapi_tidak_mengajar(): void
    {
        [$mentor, $mentee, $id, $start] = $this->scenario('checkin');

        $this->travelTo($start->copy()->subMinutes(5));
        Sanctum::actingAs($mentor);
        $this->postJson("/api/bookings/$id/checkin")->assertOk();

        $this->travelTo($start->copy()->addMinutes(20));
        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/$id/report-no-show", ['description' => 'Check-in tetapi tidak mengajar.'])
            ->assertCreated()->assertJsonPath('booking.status', 'peninjauan_admin');

        $this->travelTo($start->copy()->addMinutes(200));
        $this->getJson("/api/bookings/$id")->assertJsonPath('booking.status', 'peninjauan_admin');
        $this->assertSame(['redeemable' => 0, 'non' => 0], $this->mentorEarned($mentor));
    }

    public function test_sla_3_hari_kerja_wib_melewati_akhir_pekan_dan_libur(): void
    {
        $sla = app(SlaService::class);

        $jumat = Carbon::parse('2026-11-13 03:00:00', 'UTC');
        $this->assertSame('2026-11-18 03:00:00', $sla->addWorkingDays($jumat, 3)->format('Y-m-d H:i:s'));
        $this->assertSame('2026-11-17 03:00:00', $sla->addWorkingDays($jumat, 2)->format('Y-m-d H:i:s'));

        $minggu = Carbon::parse('2026-11-15 03:00:00', 'UTC');
        $this->assertSame('2026-11-18 03:00:00', $sla->addWorkingDays($minggu, 3)->format('Y-m-d H:i:s'));

        $sabtuWib = Carbon::parse('2026-11-13 20:00:00', 'UTC');
        $this->assertSame('2026-11-17 20:00:00', $sla->addWorkingDays($sabtuWib, 3)->format('Y-m-d H:i:s'));

        DB::table('holidays')->insert(['date' => '2026-11-16', 'name' => 'Libur uji', 'created_at' => now(), 'updated_at' => now()]);
        $this->assertSame('2026-11-19 03:00:00', $sla->addWorkingDays($jumat, 3)->format('Y-m-d H:i:s'));
    }

    public function test_sengketa_laporan_menyimpan_sla_dan_pengingat(): void
    {
        [, $mentee, $id, $start] = $this->scenario('sla');
        $did = $this->report($mentee, $id, $start);

        $d = DB::table('disputes')->find($did);
        $this->assertSame('mentor_tidak_hadir', $d->reason);
        $this->assertSame('terbuka', $d->status);
        $this->assertSame((int) $mentee->id, (int) $d->opened_by);
        $this->assertSame(app(SlaService::class)->addWorkingDays(now(), 3)->format('Y-m-d H:i:s'), Carbon::parse($d->sla_due_at)->format('Y-m-d H:i:s'));
        $this->assertSame(app(SlaService::class)->addWorkingDays(now(), 2)->format('Y-m-d H:i:s'), Carbon::parse($d->reminder_due_at)->format('Y-m-d H:i:s'));
    }

    public function test_sengketa_otp_terkunci_otomatis_juga_dapat_sla(): void
    {
        [, $mentee, $id, $start] = $this->scenario('otp');
        $otp = app(\App\Services\OtpService::class)->decrypt(Booking::find($id)->otp_encrypted);
        $salah = $otp === '000000' ? '111111' : '000000';

        $this->travelTo($start->copy()->addMinutes(5));
        Sanctum::actingAs($mentee);

        for ($i = 0; $i < 5; $i++) {
            $this->postJson("/api/bookings/$id/verify-otp", ['otp' => $salah]);
        }

        $d = DB::table('disputes')->where('booking_id', $id)->first();
        $this->assertSame('otp_terkunci', $d->reason);
        $this->assertNotNull($d->sla_due_at);
        $this->assertNotNull($d->reminder_due_at);
    }

    public function test_pengingat_hari_kerja_ke_2_dicatat_sekali(): void
    {
        [, $mentee, $id, $start] = $this->scenario('ingat');
        $did = $this->report($mentee, $id, $start);
        $admin = $this->admin('admin_sengketa');
        Sanctum::actingAs($admin);

        $this->getJson('/api/admin/disputes')->assertOk();
        $this->assertNull(DB::table('disputes')->find($did)->reminded_at);

        $this->travelTo(Carbon::parse(DB::table('disputes')->find($did)->reminder_due_at, 'UTC')->addMinute());
        $this->getJson('/api/admin/disputes')->assertOk();
        $this->getJson('/api/admin/disputes')->assertOk();
        $this->artisan('disputes:remind')->assertSuccessful();

        $this->assertNotNull(DB::table('disputes')->find($did)->reminded_at);
        $this->assertSame(1, AuditLog::where('action', 'sengketa.pengingat')->where('target_id', $did)->count());
        $this->assertTrue(app(AuditLogger::class)->verify()['valid']);
    }

    public function test_klarifikasi_para_pihak_dan_isolasi_sengketa(): void
    {
        [$mentor, $mentee, $id, $start] = $this->scenario('klar');
        $did = $this->report($mentee, $id, $start);
        $slaAwal = DB::table('disputes')->find($did)->sla_due_at;

        Sanctum::actingAs($mentee);
        $this->getJson("/api/disputes/$did")->assertOk()->assertJsonPath('dispute.your_role', 'mentee')->assertJsonPath('dispute.booking.status', 'peninjauan_admin');
        $this->postJson("/api/disputes/$did/notes", ['body' => 'Ini tangkapan layar jam perangkat saya.'])->assertCreated();
        $this->postJson("/api/disputes/$did/notes", ['body' => 'x'])->assertStatus(422);

        Sanctum::actingAs($mentor);
        $this->getJson("/api/disputes/$did")->assertOk()->assertJsonPath('dispute.your_role', 'mentor');
        $this->postJson("/api/disputes/$did/notes", ['body' => 'Saya menunggu di tautan sejak awal.'])->assertCreated()
            ->assertJsonCount(2, 'notes');

        $this->assertSame($slaAwal, DB::table('disputes')->find($did)->sla_due_at);

        Sanctum::actingAs($this->user('lain@umrah.ac.id', 'mentee'));
        $this->getJson("/api/disputes/$did")->assertStatus(404);
        $this->postJson("/api/disputes/$did/notes", ['body' => 'Saya ikut campur.'])->assertStatus(404);
        $this->getJson('/api/disputes')->assertOk()->assertJsonCount(0, 'data');

        Sanctum::actingAs($mentee);
        $this->getJson('/api/disputes')->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_hanya_admin_sengketa_yang_boleh_memutus(): void
    {

        $this->postJson('/api/admin/disputes/1/decision', [])->assertUnauthorized();
        $this->getJson('/api/admin/disputes')->assertUnauthorized();

        [, $mentee, $id, $start] = $this->scenario('akses');
        $did = $this->report($mentee, $id, $start);
        $body = ['decision' => 'tolak', 'note' => 'Bukti tidak mencukupi untuk pelanggaran.'];

        foreach (['admin_verifikator', 'admin_keuangan'] as $role) {
            Sanctum::actingAs($this->admin($role));
            $this->getJson('/api/admin/disputes')->assertStatus(403);
            $this->postJson("/api/admin/disputes/$did/decision", $body)->assertStatus(403);
        }

        Sanctum::actingAs($mentee);
        $this->getJson('/api/admin/disputes')->assertStatus(403);

        Sanctum::actingAs($this->admin('super_admin'));
        $this->getJson('/api/admin/disputes')->assertOk();
        $this->getJson("/api/admin/disputes/$did")->assertOk();
        $this->postJson("/api/admin/disputes/$did/decision", $body)->assertStatus(403);
        $this->postJson("/api/admin/disputes/$did/review")->assertStatus(403);

        $this->assertSame('peninjauan_admin', Booking::find($id)->status);
    }

    public function test_admin_melihat_daftar_dan_detail_dengan_urutan_sla(): void
    {
        [, $mentee, $id, $start] = $this->scenario('daftar');
        $did = $this->report($mentee, $id, $start);

        Sanctum::actingAs($this->admin('admin_sengketa'));
        $this->getJson('/api/admin/disputes')->assertOk()
            ->assertJsonPath('data.0.id', $did)
            ->assertJsonPath('data.0.status', 'terbuka')
            ->assertJsonPath('data.0.overdue', false)
            ->assertJsonPath('data.0.booking.escrow.main', 20);

        $detail = $this->getJson("/api/admin/disputes/$did")->assertOk()->json('dispute');
        $this->assertSame(0, $detail['booking']['otp_attempts']);
        $this->assertArrayNotHasKey('otp', $detail['booking']);
        $this->assertGreaterThan(0, $detail['sla_remaining_seconds']);

        $this->travelTo(Carbon::parse($detail['sla_due_at'])->addHour());
        $this->getJson('/api/admin/disputes?overdue=1')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.overdue', true);
    }

    public function test_putusan_refund_penuh_mentor_tidak_hadir(): void
    {

        [$mentor, $mentee, $id, $start] = $this->scenario('rp', 20, true, 100, 10);
        $this->assertSame(['main' => 90, 'promo' => 0], $this->balance($mentee));
        $did = $this->report($mentee, $id, $start);

        $admin = $this->admin('admin_sengketa');
        Sanctum::actingAs($admin);
        $this->postJson("/api/admin/disputes/$did/review")->assertOk()->assertJsonPath('dispute.status', 'ditinjau');
        $this->postJson("/api/admin/disputes/$did/review")->assertStatus(409);
        $this->postJson("/api/admin/disputes/$did/notes", ['body' => 'Mohon sertakan tangkapan layar jam perangkat.'])->assertCreated();

        $this->postJson("/api/admin/disputes/$did/decision", ['decision' => 'refund_penuh'])->assertStatus(422);
        $this->postJson("/api/admin/disputes/$did/decision", ['decision' => 'ngawur', 'note' => 'Dasar pertimbangan cukup panjang.'])->assertStatus(422);

        $this->postJson("/api/admin/disputes/$did/decision", ['decision' => 'refund_penuh', 'note' => 'Mentor terbukti tidak hadir sampai batas toleransi.'])
            ->assertOk()->assertJsonPath('dispute.status', 'diputus')->assertJsonPath('dispute.resolution', 'refund_penuh');

        $b = Booking::find($id);
        $this->assertSame('refund_sengketa', $b->status);
        $this->assertNull($b->active_slot);
        $this->assertSame(['main' => 100, 'promo' => 10], $this->balance($mentee));
        $this->assertSame(['redeemable' => 0, 'non' => 0], $this->mentorEarned($mentor));
        $this->assertDatabaseHas('mentor_violations', ['mentor_id' => $mentor->id, 'booking_id' => $id, 'type' => 'tidak_hadir']);

        Sanctum::actingAs($mentee);
        $this->getJson("/api/bookings/$id")->assertJsonPath('booking.refund.percent', 100)->assertJsonPath('booking.dispute_id', $did);
        Sanctum::actingAs($admin);
        $this->postJson("/api/admin/disputes/$did/decision", ['decision' => 'tolak', 'note' => 'Mencoba memutus ulang sengketa.'])->assertStatus(409);

        $this->assertDatabaseHas('audit_logs', ['action' => 'sengketa.diputus', 'target_id' => $did, 'actor_id' => $admin->id]);
        $this->assertTrue(app(AuditLogger::class)->verify()['valid']);
    }

    public function test_putusan_distribusi_proporsional_dengan_komisi_pada_bagian_mentor(): void
    {
        [$mentor, $mentee, $id, $start] = $this->scenario('dist');
        $did = $this->report($mentee, $id, $start);
        Sanctum::actingAs($this->admin('admin_sengketa'));

        $note = 'Kedua pihak hadir, sesi terhenti karena kendala teknis.';
        $this->postJson("/api/admin/disputes/$did/decision", ['decision' => 'distribusi', 'note' => $note])->assertStatus(422);
        $this->postJson("/api/admin/disputes/$did/decision", ['decision' => 'distribusi', 'mentee_percent' => 0, 'note' => $note])->assertStatus(422);
        $this->postJson("/api/admin/disputes/$did/decision", ['decision' => 'distribusi', 'mentee_percent' => 100, 'note' => $note])->assertStatus(422);
        $this->assertSame('peninjauan_admin', Booking::find($id)->status);

        $this->postJson("/api/admin/disputes/$did/decision", ['decision' => 'distribusi', 'mentee_percent' => 60, 'note' => $note])
            ->assertOk()->assertJsonPath('dispute.mentee_percent', 60);

        $b = Booking::find($id);
        $this->assertSame('selesai', $b->status);
        $this->assertSame(12, $b->refunded_main);
        $this->assertSame(1, $b->commission_main);
        $this->assertSame(7, $b->earned_redeemable);
        $this->assertSame(92, $this->balance($mentee)['main']);
        $this->assertSame(['redeemable' => 7, 'non' => 0], $this->mentorEarned($mentor));
        $this->assertSame(0, DB::table('mentor_violations')->count());
    }

    public function test_putusan_tolak_koin_ke_mentor_dengan_komisi_20_persen(): void
    {
        [$mentor, $mentee, $id, $start] = $this->scenario('tolak');
        $did = $this->report($mentee, $id, $start);

        Sanctum::actingAs($this->admin('admin_sengketa'));
        $this->postJson("/api/admin/disputes/$did/decision", ['decision' => 'tolak', 'note' => 'SessionLog membuktikan sesi berjalan normal.'])->assertOk();

        $b = Booking::find($id);
        $this->assertSame('selesai', $b->status);
        $this->assertSame(4, $b->commission_main);
        $this->assertSame(16, $b->earned_redeemable);
        $this->assertSame(80, $this->balance($mentee)['main']);
        $this->assertSame(['redeemable' => 16, 'non' => 0], $this->mentorEarned($mentor));
        $this->assertSame(0, DB::table('mentor_violations')->count());
    }

    public function test_putusan_refund_untuk_sengketa_otp_tidak_mencatat_pelanggaran_kehadiran(): void
    {
        [, $mentee, $id, $start] = $this->scenario('otpr');
        $otp = app(\App\Services\OtpService::class)->decrypt(Booking::find($id)->otp_encrypted);
        $salah = $otp === '000000' ? '111111' : '000000';

        $this->travelTo($start->copy()->addMinutes(5));
        Sanctum::actingAs($mentee);

        for ($i = 0; $i < 5; $i++) {
            $this->postJson("/api/bookings/$id/verify-otp", ['otp' => $salah]);
        }

        $did = (int) DB::table('disputes')->where('booking_id', $id)->value('id');

        Sanctum::actingAs($this->admin('admin_sengketa'));
        $this->postJson("/api/admin/disputes/$did/decision", ['decision' => 'refund_penuh', 'note' => 'OTP terkunci dan sesi tidak dapat dimulai.'])->assertOk();

        $this->assertSame('refund_sengketa', Booking::find($id)->status);
        $this->assertSame(100, $this->balance($mentee)['main']);
        $this->assertSame(0, DB::table('mentor_violations')->count());
    }

    public function test_klarifikasi_ditolak_setelah_diputus(): void
    {
        [, $mentee, $id, $start] = $this->scenario('akhir');
        $did = $this->report($mentee, $id, $start);

        Sanctum::actingAs($this->admin('admin_sengketa'));
        $this->postJson("/api/admin/disputes/$did/decision", ['decision' => 'tolak', 'note' => 'Bukti tidak mencukupi untuk pelanggaran.'])->assertOk();

        Sanctum::actingAs($mentee);
        $this->postJson("/api/disputes/$did/notes", ['body' => 'Saya ingin menambahkan bukti lagi.'])->assertStatus(409)->assertJsonPath('code', 'sudah_diputus');
    }

    public function test_tabel_libur_hanya_super_admin_dan_tercatat_di_audit(): void
    {
        Sanctum::actingAs($this->admin('admin_sengketa'));
        $this->getJson('/api/admin/holidays')->assertStatus(403);
        Sanctum::actingAs($this->admin('admin_keuangan'));
        $this->postJson('/api/admin/holidays', ['date' => '2026-12-31', 'name' => 'Uji'])->assertStatus(403);

        $super = $this->admin('super_admin');
        Sanctum::actingAs($super);
        $res = $this->postJson('/api/admin/holidays', ['date' => '2026-12-24', 'name' => 'Cuti bersama Natal'])->assertCreated();
        $id = $res->json('holiday.id');

        $this->postJson('/api/admin/holidays', ['date' => '2026-12-24', 'name' => 'Dobel'])->assertStatus(422);
        $this->postJson('/api/admin/holidays', ['date' => '24-12-2026', 'name' => 'Format salah'])->assertStatus(422);
        $this->getJson('/api/admin/holidays')->assertOk()->assertJsonPath('holidays.0.name', 'Cuti bersama Natal');

        $this->deleteJson("/api/admin/holidays/$id")->assertOk();
        $this->deleteJson("/api/admin/holidays/$id")->assertStatus(404);

        $this->assertDatabaseHas('audit_logs', ['action' => 'libur.tambah', 'actor_id' => $super->id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'libur.hapus', 'actor_id' => $super->id]);
    }

    public function test_seeder_libur_aman_dijalankan_berulang(): void
    {
        $this->seed(\Database\Seeders\HolidaySeeder::class);
        $this->seed(\Database\Seeders\HolidaySeeder::class);

        $this->assertSame(10, DB::table('holidays')->count());
        $this->assertDatabaseHas('holidays', ['date' => '2026-08-17', 'name' => 'Hari Kemerdekaan RI']);
    }
}
