<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Booking;
use App\Models\User;
use App\Services\BadgeService;
use App\Services\BookingService;
use App\Services\DisputeService;
use App\Services\EscrowService;
use App\Services\NotificationService;
use App\Services\OtpService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Mockery;
use Mockery\MockInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class BookingCheckinOtpTest extends TestCase
{
    use RefreshDatabase;

    private const OTP = '482913';

    private MockInterface $escrow;

    protected function setUp(): void
    {
        parent::setUp();

        $this->at('2026-12-10 10:00:00');

        $this->escrow = Mockery::mock(EscrowService::class);
        $this->instance(EscrowService::class, $this->escrow);

        $this->instance(NotificationService::class, Mockery::mock(NotificationService::class)->shouldIgnoreMissing());
        $this->instance(BadgeService::class, Mockery::mock(BadgeService::class)->shouldIgnoreMissing());
    }

    private function at(string $utc): void
    {
        $this->travelTo(Carbon::parse($utc, 'UTC'));
    }

    private function makeUser(string $role): User
    {
        return User::factory()->create(['role' => $role, 'account_status' => 'active']);
    }

    private function makeBooking(User $mentee, User $mentor, array $overrides = []): Booking
    {
        return Booking::create(array_merge([
            'mentee_id' => $mentee->id,
            'mentor_id' => $mentor->id,
            'start_at' => Carbon::parse('2026-12-10 10:30:00', 'UTC'),
            'end_at' => Carbon::parse('2026-12-10 11:30:00', 'UTC'),
            'status' => 'dikonfirmasi',
            'active_slot' => 1,
            'price' => 10,
            'escrow_main' => 10,
            'escrow_promo' => 0,
            'meeting_url' => 'https://meet.google.com/abc-defg-hij',
            'otp_encrypted' => app(OtpService::class)->encrypt(self::OTP),
            'otp_attempts' => 0,
            'confirmed_at' => Carbon::parse('2026-12-10 09:00:00', 'UTC'),
        ], $overrides));
    }

    private function scenario(array $bookingOverrides = []): array
    {
        $mentee = $this->makeUser('mentee');
        $mentor = $this->makeUser('mentor');

        return [$mentee, $mentor, $this->makeBooking($mentee, $mentor, $bookingOverrides)];
    }

    private function disputeFor(Booking $b): ?object
    {
        return DB::table('disputes')->where('booking_id', $b->id)->first();
    }

    public function test_mentor_checkin_inside_window_starts_session_without_otp(): void
    {
        [, $mentor, $b] = $this->scenario();
        $this->at('2026-12-10 10:20:00');

        Sanctum::actingAs($mentor);
        $this->postJson("/api/bookings/{$b->id}/checkin")
            ->assertOk()
            ->assertJsonPath('booking.status', 'berlangsung');

        $b->refresh();
        $this->assertNotNull($b->checkin_mentor_at);
        $this->assertNull($b->checkin_mentee_at);
        $this->assertNotNull($b->checkin_at);
    }

    public function test_mentee_can_checkin_and_second_checkin_keeps_first_timestamp(): void
    {
        [$mentee, $mentor, $b] = $this->scenario();

        $this->at('2026-12-10 10:20:00');
        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/{$b->id}/checkin")->assertOk()->assertJsonPath('booking.status', 'berlangsung');
        $first = $b->fresh()->checkin_at;

        $this->at('2026-12-10 10:25:00');
        Sanctum::actingAs($mentor);
        $this->postJson("/api/bookings/{$b->id}/checkin")->assertOk()->assertJsonPath('booking.status', 'berlangsung');

        $b->refresh();
        $this->assertNotNull($b->checkin_mentee_at);
        $this->assertNotNull($b->checkin_mentor_at);
        $this->assertTrue($first->equalTo($b->checkin_at), 'checkin_at harus tetap waktu check-in pertama');
    }

    public function test_checkin_is_idempotent(): void
    {
        [, $mentor, $b] = $this->scenario();

        $this->at('2026-12-10 10:20:00');
        Sanctum::actingAs($mentor);
        $this->postJson("/api/bookings/{$b->id}/checkin")->assertOk();
        $stamp = $b->fresh()->checkin_mentor_at;

        $this->at('2026-12-10 10:22:00');
        $this->postJson("/api/bookings/{$b->id}/checkin")->assertOk();

        $this->assertTrue($stamp->equalTo($b->fresh()->checkin_mentor_at));
    }

    public function test_checkin_rejected_before_window_and_after_end(): void
    {
        [, $mentor, $b] = $this->scenario();
        Sanctum::actingAs($mentor);

        $this->at('2026-12-10 10:14:00');
        $this->postJson("/api/bookings/{$b->id}/checkin")->assertStatus(422)->assertJsonPath('code', 'belum_waktunya');

        $this->at('2026-12-10 11:31:00');
        $this->postJson("/api/bookings/{$b->id}/checkin")->assertStatus(422)->assertJsonPath('code', 'terlambat');

        $this->assertSame('dikonfirmasi', $b->fresh()->status);
    }

    public function test_checkin_rejects_outsider_and_wrong_status(): void
    {
        [, , $b] = $this->scenario();
        $this->at('2026-12-10 10:20:00');

        Sanctum::actingAs($this->makeUser('mentor'));
        $this->postJson("/api/bookings/{$b->id}/checkin")->assertStatus(404);

        [, $mentor2, $pending] = $this->scenario(['status' => 'menunggu', 'start_at' => Carbon::parse('2026-12-10 10:30:00', 'UTC')]);
        Sanctum::actingAs($mentor2);
        $this->postJson("/api/bookings/{$pending->id}/checkin")->assertStatus(409)->assertJsonPath('code', 'status_salah');

        [, $mentor3, $review] = $this->scenario(['status' => Booking::STATUS_PENINJAUAN]);
        Sanctum::actingAs($mentor3);
        $this->postJson("/api/bookings/{$review->id}/checkin")->assertStatus(409)->assertJsonPath('code', 'sedang_ditinjau');
    }

    public function test_mentee_never_receives_otp_in_payload(): void
    {
        [$mentee, , $b] = $this->scenario();
        $this->at('2026-12-10 10:40:00');

        Sanctum::actingAs($mentee);
        $res = $this->getJson("/api/bookings/{$b->id}")->assertOk();

        $res->assertJsonMissingPath('booking.otp');
        $res->assertJsonPath('booking.otp_available', false);
        $this->assertStringNotContainsString(self::OTP, $res->getContent());
    }

    public function test_otp_available_to_mentor_after_checkin_or_at_start(): void
    {
        [, $mentor, $b] = $this->scenario();
        Sanctum::actingAs($mentor);

        $this->at('2026-12-10 10:20:00');
        $this->getJson("/api/bookings/{$b->id}")->assertJsonPath('booking.otp_available', false);

        $this->postJson("/api/bookings/{$b->id}/checkin")->assertOk();
        $this->getJson("/api/bookings/{$b->id}")->assertJsonPath('booking.otp_available', true);

        [, $mentor2, $b2] = $this->scenario(['start_at' => Carbon::parse('2026-12-10 10:30:00', 'UTC')]);
        Sanctum::actingAs($mentor2);
        $this->at('2026-12-10 10:30:00');
        $this->getJson("/api/bookings/{$b2->id}")->assertJsonPath('booking.otp_available', true);
    }

    public function test_otp_endpoint_returns_otp_to_mentor_and_writes_audit_log_without_the_value(): void
    {
        [, $mentor, $b] = $this->scenario();
        $this->at('2026-12-10 10:30:00');
        Sanctum::actingAs($mentor);

        $before = AuditLog::count();

        $this->getJson("/api/bookings/{$b->id}/otp")
            ->assertOk()
            ->assertExactJson(['otp' => self::OTP]);

        $this->assertSame($before + 1, AuditLog::count());
        $row = AuditLog::query()->latest('id')->first();
        $this->assertStringNotContainsString(self::OTP, json_encode($row->toArray()));

        $this->getJson("/api/bookings/{$b->id}/otp")->assertOk();
        $this->assertSame($before + 2, AuditLog::count(), 'setiap penayangan harus tercatat');
    }

    public function test_otp_endpoint_forbidden_for_mentee_and_before_window(): void
    {
        [$mentee, $mentor, $b] = $this->scenario();

        $this->at('2026-12-10 10:40:00');
        Sanctum::actingAs($mentee);
        $this->getJson("/api/bookings/{$b->id}/otp")->assertStatus(404);

        $this->at('2026-12-10 10:20:00');
        Sanctum::actingAs($mentor);
        $this->getJson("/api/bookings/{$b->id}/otp")->assertStatus(422)->assertJsonPath('code', 'belum_waktunya');
    }

    public function test_correct_otp_completes_session_even_without_checkin(): void
    {
        [$mentee, , $b] = $this->scenario();
        $this->escrow->shouldReceive('settle')->once();
        $this->at('2026-12-10 10:40:00');

        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/{$b->id}/verify-otp", ['otp' => self::OTP])
            ->assertOk()
            ->assertJsonPath('booking.status', 'selesai');

        $b->refresh();
        $this->assertNull($b->active_slot);
        $this->assertNotNull($b->completed_at);
    }

    public function test_correct_otp_completes_session_from_berlangsung(): void
    {
        [$mentee, , $b] = $this->scenario(['status' => 'berlangsung']);
        $this->escrow->shouldReceive('settle')->once();
        $this->at('2026-12-10 11:35:00');

        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/{$b->id}/verify-otp", ['otp' => self::OTP])
            ->assertOk()
            ->assertJsonPath('booking.status', 'selesai');
    }

    public function test_mentor_cannot_verify_otp(): void
    {
        [, $mentor, $b] = $this->scenario();
        $this->at('2026-12-10 10:40:00');

        Sanctum::actingAs($mentor);
        $this->postJson("/api/bookings/{$b->id}/verify-otp", ['otp' => self::OTP])->assertStatus(404);
        $this->assertSame('dikonfirmasi', $b->fresh()->status);
    }

    public function test_verify_otp_rejected_before_start_and_after_deadline(): void
    {
        [$mentee, , $b] = $this->scenario();
        Sanctum::actingAs($mentee);

        $this->at('2026-12-10 10:20:00');
        $this->postJson("/api/bookings/{$b->id}/verify-otp", ['otp' => self::OTP])
            ->assertStatus(422)->assertJsonPath('code', 'belum_waktunya');

        $this->at('2026-12-10 11:45:01');
        $this->postJson("/api/bookings/{$b->id}/verify-otp", ['otp' => self::OTP])
            ->assertStatus(422)->assertJsonPath('code', 'terlambat');

        $this->assertSame(0, (int) $b->fresh()->otp_attempts);
    }

    public function test_verify_otp_requires_six_digits(): void
    {
        [$mentee, , $b] = $this->scenario();
        $this->at('2026-12-10 10:40:00');

        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/{$b->id}/verify-otp", ['otp' => '12ab'])->assertStatus(422);
    }

    public function test_five_wrong_otps_lock_input_and_open_dispute_and_attempts_are_persisted(): void
    {
        [$mentee, , $b] = $this->scenario();
        $this->at('2026-12-10 10:40:00');
        Sanctum::actingAs($mentee);

        for ($i = 1; $i <= 4; $i++) {
            $this->postJson("/api/bookings/{$b->id}/verify-otp", ['otp' => '000000'])
                ->assertStatus(422)
                ->assertJsonPath('code', 'otp_salah');
        }

        $this->assertSame(4, (int) $b->fresh()->otp_attempts);

        $this->postJson("/api/bookings/{$b->id}/verify-otp", ['otp' => '000000'])
            ->assertStatus(423)
            ->assertJsonPath('code', 'otp_terkunci');

        $b->refresh();
        $this->assertSame(Booking::STATUS_PENINJAUAN, $b->status);
        $this->assertNotNull($b->otp_locked_at);
        $this->assertSame(1, (int) $b->active_slot, 'slot tetap dipegang selama peninjauan');
        $this->assertSame('otp_terkunci', $this->disputeFor($b)->reason);

        $this->postJson("/api/bookings/{$b->id}/verify-otp", ['otp' => self::OTP])
            ->assertStatus(423)
            ->assertJsonPath('code', 'otp_terkunci');
        $this->assertSame(1, DB::table('disputes')->where('booking_id', $b->id)->count());
    }

    public static function liveStatuses(): array
    {
        return [
            'dikonfirmasi tanpa check-in' => ['dikonfirmasi'],
            'berlangsung' => ['berlangsung'],
        ];
    }

    #[DataProvider('liveStatuses')]
    public function test_deadline_job_moves_booking_to_review_without_any_refund(string $status): void
    {
        [, , $b] = $this->scenario(['status' => $status]);
        $this->at('2026-12-10 11:45:01');

        $moved = app(BookingService::class)->processOtpDeadlines();

        $this->assertSame(1, $moved);
        $b->refresh();
        $this->assertSame(Booking::STATUS_PENINJAUAN, $b->status);
        $this->assertSame(1, (int) $b->active_slot);
        $this->assertSame('otp_tidak_diinput', $this->disputeFor($b)->reason);
        $this->assertNull($this->disputeFor($b)->opened_by, 'dibuat oleh sistem');
    }

    public function test_deadline_job_does_nothing_until_deadline_has_passed(): void
    {
        [, , $b] = $this->scenario();
        $this->at('2026-12-10 11:45:00');

        $this->assertSame(0, app(BookingService::class)->processOtpDeadlines());
        $this->assertSame('dikonfirmasi', $b->fresh()->status);
        $this->assertNull($this->disputeFor($b));
    }

    public function test_deadline_job_is_idempotent(): void
    {
        [, , $b] = $this->scenario();
        $this->at('2026-12-10 11:46:00');

        $service = app(BookingService::class);
        $this->assertSame(1, $service->processOtpDeadlines());
        $this->assertSame(0, $service->processOtpDeadlines());
        $this->assertSame(1, DB::table('disputes')->where('booking_id', $b->id)->count());
    }

    public function test_deadline_job_skips_booking_that_already_has_a_dispute(): void
    {
        [$mentee, , $b] = $this->scenario();
        app(DisputeService::class)->open($b, 'mentor_tidak_hadir', $mentee->id, 'Mentor tidak hadir.');
        $this->at('2026-12-10 11:46:00');

        $this->assertSame(0, app(BookingService::class)->processOtpDeadlines());
        $this->assertSame(1, DB::table('disputes')->where('booking_id', $b->id)->count());
    }

    public function test_settle_due_is_a_thin_wrapper_and_never_completes_sessions(): void
    {
        [, , $b] = $this->scenario(['status' => 'berlangsung']);
        $this->at('2026-12-10 11:46:00');

        $this->assertSame(1, app(BookingService::class)->settleDue());
        $this->assertSame(Booking::STATUS_PENINJAUAN, $b->fresh()->status);
        $this->assertNull($b->fresh()->completed_at);
    }

    public function test_report_no_show_moves_to_review_and_blocks_otp_input(): void
    {
        [$mentee, , $b] = $this->scenario();
        $this->at('2026-12-10 10:50:00');

        Sanctum::actingAs($mentee);
        $this->postJson("/api/bookings/{$b->id}/report-no-show", ['description' => 'Mentor tidak muncul sama sekali.'])
            ->assertStatus(201)
            ->assertJsonPath('booking.status', Booking::STATUS_PENINJAUAN);

        $this->assertSame('mentor_tidak_hadir', $this->disputeFor($b)->reason);

        $this->postJson("/api/bookings/{$b->id}/verify-otp", ['otp' => self::OTP])
            ->assertStatus(409)
            ->assertJsonPath('code', 'sedang_ditinjau');
    }

    public function test_peninjauan_admin_keeps_the_slot_in_active_statuses(): void
    {
        $this->assertContains(Booking::STATUS_PENINJAUAN, Booking::ACTIVE);
        $this->assertNotContains('sengketa', Booking::ACTIVE);
    }

    public function test_admin_decision_accepts_peninjauan_admin_status(): void
    {
        [, , $b] = $this->scenario(['status' => 'berlangsung']);
        $this->at('2026-12-10 11:46:00');
        app(BookingService::class)->processOtpDeadlines();

        $dispute = $this->disputeFor($b);
        $admin = $this->makeUser('admin_sengketa');
        $this->escrow->shouldReceive('settle')->once();

        $result = app(DisputeService::class)->decide($admin, (int) $dispute->id, 'tolak', null, 'Sesi terbukti berlangsung.', false);

        $this->assertSame('diputus', $result->status);
        $this->assertSame('selesai', $b->fresh()->status);
    }
}
