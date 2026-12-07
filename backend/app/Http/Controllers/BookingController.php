<?php

namespace App\Http\Controllers;

use App\Exceptions\BookingException;
use App\Models\Booking;
use App\Services\BookingService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class BookingController extends Controller
{
    public function __construct(private BookingService $bookings)
    {
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'mentor_id' => ['required', 'integer'],
            'start_at' => ['required', 'date'],
            'topic_id' => ['nullable', 'integer'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        return $this->run(function () use ($request, $data) {
            $b = $this->bookings->create(
                $request->user(),
                (int) $data['mentor_id'],
                Carbon::parse($data['start_at'])->utc(),
                $data['topic_id'] ?? null,
                $data['note'] ?? null,
            );

            return response()->json([
                'message' => 'Booking dibuat. Koin ditahan sampai sesi selesai atau dibatalkan.',
                'booking' => $this->payload($b->load(['mentor:id,name,prodi', 'mentee:id,name,prodi', 'topic']), $request),
            ], 201);
        });
    }

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'as' => ['nullable', 'in:mentee,mentor'],
            'status' => ['nullable', 'in:menunggu,dikonfirmasi,berlangsung,selesai,selesai_admin,ditolak,kedaluwarsa,dibatalkan_mentee,dibatalkan_mentor,dibatalkan_sistem,dibatalkan_admin,peninjauan_admin,refund_sengketa'],
        ]);

        $this->bookings->expirePending();
        $this->bookings->processOtpDeadlines();

        $as = $data['as'] ?? ($request->user()->role === 'mentor' ? 'mentor' : 'mentee');
        $col = $as === 'mentor' ? 'mentor_id' : 'mentee_id';

        $q = Booking::with(['mentor:id,name,prodi', 'mentee:id,name,prodi', 'topic'])
            ->where($col, $request->user()->id)
            ->orderByDesc('start_at');

        if (! empty($data['status'])) {
            $q->where('status', $data['status']);
        }

        $rows = $q->paginate(20);
        $bookingIds = $rows->getCollection()->pluck('id')->all();
        $disputeMap = empty($bookingIds)
            ? []
            : DB::table('disputes')->whereIn('booking_id', $bookingIds)->pluck('id', 'booking_id')->all();
        $reviewSet = empty($bookingIds)
            ? []
            : DB::table('reviews')->whereIn('booking_id', $bookingIds)->pluck('booking_id')->flip()->all();

        $rows->getCollection()->transform(fn ($b) => $this->payload($b, $request, false, $disputeMap, $reviewSet));

        return response()->json($rows);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $this->bookings->expirePending();
        $this->bookings->processOtpDeadlines();

        $uid = $request->user()->id;

        $b = Booking::with(['mentor:id,name,prodi', 'mentee:id,name,prodi', 'topic'])
            ->where(fn ($q) => $q->where('mentee_id', $uid)->orWhere('mentor_id', $uid))
            ->find($id);

        if (! $b) {
            return response()->json(['message' => 'Booking tidak ditemukan.'], 404);
        }

        return response()->json(['booking' => $this->payload($b, $request)]);
    }

    public function confirm(Request $request, int $id): JsonResponse
    {
        $data = $this->validateMeetingUrl($request);

        return $this->run(function () use ($request, $id, $data) {
            $b = $this->bookings->confirm($request->user(), $id, $data['meeting_url']);

            return response()->json([
                'message' => 'Booking dikonfirmasi. OTP sesi sudah dibuat dan hanya terlihat oleh mentor.',
                'booking' => $this->payload($b->load(['mentor:id,name,prodi', 'mentee:id,name,prodi', 'topic']), $request),
            ]);
        });
    }

    public function updateMeetingUrl(Request $request, int $id): JsonResponse
    {
        $data = $this->validateMeetingUrl($request);

        return $this->run(function () use ($request, $id, $data) {
            $b = $this->bookings->updateMeetingUrl($request->user(), $id, $data['meeting_url']);

            return response()->json([
                'message' => 'Tautan pertemuan berhasil diperbarui.',
                'booking' => $this->payload($b->load(['mentor:id,name,prodi', 'mentee:id,name,prodi', 'topic']), $request, true),
            ]);
        });
    }

    public function reject(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'reason' => ['nullable', 'string', 'max:500'],
        ]);

        return $this->run(function () use ($request, $id, $data) {
            $b = $this->bookings->reject($request->user(), $id, $data['reason'] ?? null);

            return response()->json([
                'message' => 'Booking ditolak. Koin mentee dikembalikan 100%.',
                'booking' => $this->payload($b->load(['mentor:id,name,prodi', 'mentee:id,name,prodi', 'topic']), $request),
            ]);
        });
    }

    public function checkin(Request $request, int $id): JsonResponse
    {
        return $this->run(function () use ($request, $id) {
            $b = $this->bookings->checkin($request->user(), $id);

            return response()->json([
                'message' => 'Kehadiranmu tercatat. Sesi berlangsung.',
                'booking' => $this->payload($b->load(['mentor:id,name,prodi', 'mentee:id,name,prodi', 'topic']), $request),
            ]);
        });
    }

    public function verifyOtp(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'otp' => ['required', 'digits:6'],
        ], [
            'otp.required' => 'OTP wajib diisi.',
            'otp.digits' => 'OTP harus 6 digit angka.',
        ]);

        return $this->run(function () use ($request, $id, $data) {
            $b = $this->bookings->verifyOtp($request->user(), $id, $data['otp']);

            return response()->json([
                'message' => 'OTP benar. Sesi selesai dan koin sudah disalurkan ke mentor.',
                'booking' => $this->payload($b->load(['mentor:id,name,prodi', 'mentee:id,name,prodi', 'topic']), $request),
            ]);
        });
    }

    public function otp(Request $request, int $id): JsonResponse
    {
        return $this->run(function () use ($request, $id) {
            $r = $this->bookings->otpForMentor($request->user(), $id);

            return response()
                ->json(['otp' => $r['otp']])
                ->header('Cache-Control', 'no-store, private');
        });
    }

    public function cancel(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'reason' => ['nullable', 'string', 'max:500'],
        ]);

        return $this->run(function () use ($request, $id, $data) {
            $r = $this->bookings->cancel($request->user(), $id, $data['reason'] ?? null);
            $isMentor = (int) $r['booking']->mentor_id === (int) $request->user()->id;

            if ($isMentor) {
                $message = 'Booking dibatalkan. Koin mentee dikembalikan 100%.'
                    .($r['violation'] ? ' Pembatalan kurang dari 6 jam sebelum sesi dicatat sebagai pelanggaran.' : '');
            } else {
                $message = $r['refund_percent'] === 0
                    ? 'Booking dibatalkan. Karena kurang dari 6 jam sebelum sesi, koin tidak dikembalikan.'
                    : 'Booking dibatalkan. Refund '.$r['refund_percent'].'% sudah masuk ke dompetmu.';
            }

            return response()->json([
                'message' => $message,
                'refund_percent' => $r['refund_percent'],
                'violation' => $r['violation'],
                'booking' => $this->payload($r['booking']->load(['mentor:id,name,prodi', 'mentee:id,name,prodi', 'topic']), $request),
            ]);
        });
    }

    public function reportNoShow(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'description' => ['required', 'string', 'min:10', 'max:1000'],
            'attachment' => ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png', 'max:5120'],
        ], [
            'description.required' => 'Jelaskan singkat apa yang terjadi.',
            'description.min' => 'Penjelasan minimal 10 karakter.',
            'attachment.mimes' => 'Bukti harus berformat PDF, JPG, atau PNG.',
            'attachment.max' => 'Ukuran bukti maksimal 5 MB.',
        ]);

        return $this->run(function () use ($request, $id, $data) {
            $r = $this->bookings->reportNoShow($request->user(), $id, $data['description']);

            if ($request->hasFile('attachment')) {
                $file = $request->file('attachment');
                $path = $file->store('disputes/'.$r['dispute_id']);
                $rawName = basename((string) $file->getClientOriginalName());
                $safeName = mb_substr((string) preg_replace('/[\r\n\x00-\x1F\/\\\\]+/', '_', $rawName), 0, 255) ?: 'bukti-sengketa';
                app(\App\Services\DisputeService::class)->addNote(
                    $request->user(),
                    $r['dispute_id'],
                    $data['description'],
                    $path,
                    $safeName
                );
            }

            return response()->json([
                'message' => 'Laporan diterima. Koin tetap ditahan sampai Trust & Safety Admin memutus (maksimal 3 hari kerja).',
                'dispute_id' => $r['dispute_id'],
                'booking' => $this->payload($r['booking']->load(['mentor:id,name,prodi', 'mentee:id,name,prodi', 'topic']), $request),
            ], 201);
        });
    }

    private function validateMeetingUrl(Request $request): array
    {
        return $request->validate([
            'meeting_url' => ['required', 'url:https', 'max:300', function ($attr, $value, $fail) {
                $host = strtolower((string) parse_url($value, PHP_URL_HOST));
                $hasUserInfo = parse_url($value, PHP_URL_USER) !== null || parse_url($value, PHP_URL_PASS) !== null;

                $ok = ! $hasUserInfo && ($host === 'meet.google.com' || $host === 'zoom.us' || str_ends_with($host, '.zoom.us'));

                if (! $ok) {
                    $fail('Tautan harus berupa Google Meet (meet.google.com) atau Zoom (zoom.us).');
                }
            }],
        ], [
            'meeting_url.required' => 'Tautan Meet/Zoom wajib diisi.',
            'meeting_url.url' => 'Tautan harus diawali https://',
        ]);
    }

    private function run(callable $fn): JsonResponse
    {
        try {
            return $fn();
        } catch (BookingException $e) {
            return response()->json(['message' => $e->getMessage(), 'code' => $e->errorCode], $e->status);
        }
    }

    private function payload(
        Booking $b,
        Request $request,
        bool $includeMeetingUrl = false,
        ?array $disputeMap = null,
        ?array $reviewSet = null,
    ): array {
        $cfg = config('mentlify.session');
        $uid = (int) $request->user()->id;
        $now = now();

        $isMentee = (int) $b->mentee_id === $uid;
        $isMentor = (int) $b->mentor_id === $uid;

        $opens = $b->start_at->copy()->subMinutes((int) $cfg['checkin_open_minutes']);
        $otpDeadline = $this->bookings->otpDeadline($b);
        $respondBy = $this->bookings->respondDeadline($b);
        $inWindow = $now->between($opens, $otpDeadline);
        $live = in_array($b->status, Booking::LIVE, true);

        $secsToStart = $b->start_at->getTimestamp() - $now->getTimestamp();
        $reportOpens = $b->start_at->copy()->addMinutes((int) ($cfg['report_open_minutes'] ?? 15));
        $canCancel = $secsToStart > 0 && ($isMentee
            ? in_array($b->status, ['menunggu', 'dikonfirmasi'], true)
            : $b->status === 'dikonfirmasi');
        $refundedTotal = (int) $b->refunded_main + (int) $b->refunded_promo;
        $escrowTotal = (int) $b->escrow_main + (int) $b->escrow_promo;

        $myCheckin = $isMentor ? $b->checkin_mentor_at : $b->checkin_mentee_at;
        $canCheckin = $live
            && $now->between($opens, $b->end_at)
            && $myCheckin === null;

        $canVerifyOtp = $isMentee
            && $live
            && ! $b->otp_locked_at
            && $now->between($b->start_at, $otpDeadline);

        $isCompleted = in_array($b->status, ['selesai', 'selesai_admin'], true);

        return [
            'id' => $b->id,
            'status' => $b->status,
            'status_note' => $b->status_note,
            'start_at' => $b->start_at->format('Y-m-d\TH:i:s\Z'),
            'end_at' => $b->end_at->format('Y-m-d\TH:i:s\Z'),
            'respond_by' => $respondBy->format('Y-m-d\TH:i:s\Z'),
            'mentor' => ['id' => $b->mentor_id, 'name' => $b->mentor?->name, 'prodi' => $b->mentor?->prodi],
            'mentee' => ['id' => $b->mentee_id, 'name' => $b->mentee?->name, 'prodi' => $b->mentee?->prodi],
            'topic' => $b->topic ? ['id' => $b->topic->id, 'name' => $b->topic->name] : null,
            'note' => $b->note,
            'price' => $b->price,
            'escrow' => ['main' => $b->escrow_main, 'promo' => $b->escrow_promo],
            'checkin_opens_at' => $opens->format('Y-m-d\TH:i:s\Z'),
            'meeting_url' => $live && ($inWindow || $includeMeetingUrl) ? $b->meeting_url : null,
            'meeting_provider' => $isMentor && $b->meeting_url
                ? (strtolower((string) parse_url($b->meeting_url, PHP_URL_HOST)) === 'meet.google.com' ? 'meet' : 'zoom')
                : null,
            'can_edit_meeting_url' => $isMentor && $b->status === 'dikonfirmasi' && $secsToStart > 0,

            'can_checkin' => $canCheckin,
            'checkin_mentor_at' => $b->checkin_mentor_at?->format('Y-m-d\TH:i:s\Z'),
            'checkin_mentee_at' => $b->checkin_mentee_at?->format('Y-m-d\TH:i:s\Z'),

            'otp_available' => $isMentor && $this->bookings->otpVisibleToMentor($b),
            'can_verify_otp' => $canVerifyOtp,
            'otp_attempts_left' => $isMentee && $live
                ? max(0, (int) $cfg['otp_max_attempts'] - (int) $b->otp_attempts)
                : null,
            'otp_locked' => (bool) $b->otp_locked_at,
            'otp_deadline_at' => $otpDeadline->format('Y-m-d\TH:i:s\Z'),

            'can_cancel' => $canCancel,
            'cancel_refund_percent' => $canCancel ? ($isMentee ? $this->bookings->menteeRefundPercent($b) : 100) : null,
            'cancel_is_violation' => $canCancel && ! $isMentee
                ? $secsToStart < (int) config('mentlify.cancellation.mentor_violation_hours') * 3600
                : null,

            'report_opens_at' => $reportOpens->format('Y-m-d\TH:i:s\Z'),
            'can_report_no_show' => $isMentee
                && $live
                && $now->between($reportOpens, $otpDeadline),
            'dispute_id' => $disputeMap !== null
                ? ($disputeMap[$b->id] ?? null)
                : (in_array($b->status, [Booking::STATUS_PENINJAUAN, 'refund_sengketa', 'dibatalkan_admin'], true) || DB::table('disputes')->where('booking_id', $b->id)->exists()
                    ? DB::table('disputes')->where('booking_id', $b->id)->value('id')
                    : null),
            'checkin_at' => $b->checkin_at?->format('Y-m-d\TH:i:s\Z'),
            'completed_at' => $b->completed_at?->format('Y-m-d\TH:i:s\Z'),
            'has_review' => $isCompleted && ($reviewSet !== null
                ? array_key_exists($b->id, $reviewSet)
                : DB::table('reviews')->where('booking_id', $b->id)->exists()),

            'settlement' => $isCompleted && $isMentor ? [
                'commission_main' => $b->commission_main,
                'commission_promo' => $b->commission_promo,
                'earned_redeemable' => $b->earned_redeemable,
                'earned_non_redeemable' => $b->earned_non_redeemable,
            ] : null,
            'refund' => $isMentee && ($refundedTotal > 0 || in_array($b->status, ['ditolak', 'kedaluwarsa', 'dibatalkan_mentee', 'dibatalkan_mentor', 'dibatalkan_sistem', 'dibatalkan_admin', 'refund_sengketa'], true))
                ? [
                    'main' => $b->refunded_main,
                    'promo' => $b->refunded_promo,
                    'percent' => $escrowTotal > 0 ? (int) round($refundedTotal / $escrowTotal * 100) : 0,
                    'forfeited_main' => (int) $b->escrow_main - (int) $b->refunded_main,
                    'forfeited_promo' => (int) $b->escrow_promo - (int) $b->refunded_promo,
                ] : null,
        ];
    }
}
