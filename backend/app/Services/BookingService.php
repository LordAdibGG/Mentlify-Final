<?php

namespace App\Services;

use App\Exceptions\BookingException;
use App\Models\Booking;
use App\Models\MentorProfile;
use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

class BookingService
{
    public function __construct(
        private SlotService $slots,
        private EscrowService $escrow,
        private OtpService $otp,
        private WalletService $wallet,
        private DisputeService $disputes,
        private NotificationService $notify,
        private BadgeService $badges,
        private AuditLogger $audit,
    ) {
    }

    public function create(User $mentee, int $mentorId, CarbonInterface $start, ?int $topicId, ?string $note): Booking
    {
        if ($mentorId === (int) $mentee->id) {
            throw new BookingException('Kamu tidak bisa memesan sesi dengan dirimu sendiri.', 422, 'pesan_diri_sendiri');
        }

        $mentor = MentorProfile::with(['availabilities', 'topics'])
            ->where('verification_status', 'disetujui')
            ->whereHas('user', fn ($u) => $u->where('account_status', 'active'))
            ->find($mentorId);

        if (! $mentor) {
            throw new BookingException('Mentor tidak ditemukan.', 404, 'mentor_tidak_ada');
        }

        if (! $mentee->menteeProfile()->exists()) {
            throw new BookingException('Akun ini belum punya dompet mentee.', 403, 'tanpa_dompet');
        }

        if ($topicId !== null && ! $mentor->topics->contains('id', $topicId)) {
            throw new BookingException('Topik itu tidak diajarkan mentor ini.', 422, 'topik_tidak_cocok');
        }

        $start = $start->copy()->utc();
        $end = $start->copy()->addMinutes((int) config('mentlify.session.duration_minutes'));

        $this->wallet->expireLots($mentee->id);
        $this->expirePending();

        try {
            return DB::transaction(function () use ($mentee, $mentor, $start, $end, $topicId, $note) {
                $profile = \App\Models\MenteeProfile::lockForUpdate()->find($mentee->id);

                $available = $this->slots->mentorSlots($mentor)->contains(fn ($s) => $s->timestamp === $start->timestamp);

                if (! $available) {
                    throw new BookingException('Slot ini tidak tersedia. Pilih slot lain.', 409, 'slot_tidak_tersedia');
                }

                $clash = Booking::whereIn('status', Booking::ACTIVE)
                    ->where(fn ($q) => $q->where('mentee_id', $mentee->id)->orWhere('mentor_id', $mentee->id))
                    ->where('start_at', '<', $end)
                    ->where('end_at', '>', $start)
                    ->exists();

                if ($clash) {
                    throw new BookingException('Waktu ini bentrok dengan sesi lain milikmu.', 409, 'jadwal_bentrok');
                }

                $price = (int) $mentor->rate_per_session;

                if ($this->escrow->activePromo($mentee->id) + $profile->main_balance < $price) {
                    throw new BookingException('Saldo koin tidak cukup. Top-up dulu.', 422, 'saldo_kurang');
                }

                $booking = Booking::create([
                    'mentee_id' => $mentee->id,
                    'mentor_id' => $mentor->user_id,
                    'topic_id' => $topicId,
                    'note' => $note,
                    'start_at' => $start,
                    'end_at' => $end,
                    'status' => 'menunggu',
                    'active_slot' => 1,
                    'price' => $price,
                ]);

                $this->escrow->hold($booking, $profile);

                $this->notify->send((int) $mentor->user_id, 'booking_baru', 'Booking baru', $mentee->name.' memesan sesi denganmu. Konfirmasi atau tolak sebelum batas waktu respons.', ['booking_id' => (int) $booking->id]);

                return $booking->fresh();
            });
        } catch (UniqueConstraintViolationException) {
            throw new BookingException('Slot ini baru saja dipesan orang lain.', 409, 'slot_tidak_tersedia');
        }
    }

    public function confirm(User $mentor, int $bookingId, string $meetingUrl): Booking
    {
        $this->expirePending();

        return DB::transaction(function () use ($mentor, $bookingId, $meetingUrl) {
            $b = $this->mineAsMentor($mentor, $bookingId);

            $this->mustBe($b, 'menunggu', 'Booking ini tidak lagi menunggu konfirmasi.');

            $b->status = 'dikonfirmasi';
            $b->meeting_url = $meetingUrl;
            $b->otp_encrypted = $this->otp->encrypt($this->otp->generate());
            $b->otp_attempts = 0;
            $b->confirmed_at = now();
            $b->save();

            $this->notify->send((int) $b->mentee_id, 'booking_dikonfirmasi', 'Booking dikonfirmasi', 'Mentor menerima bookingmu. Tautan sesi aktif 15 menit sebelum mulai. Minta OTP dari mentor di akhir sesi.', ['booking_id' => (int) $b->id]);

            return $b;
        });
    }

    public function updateMeetingUrl(User $mentor, int $bookingId, string $meetingUrl): Booking
    {
        return DB::transaction(function () use ($mentor, $bookingId, $meetingUrl) {
            $b = $this->mineAsMentor($mentor, $bookingId);

            $this->mustBe($b, 'dikonfirmasi', 'Tautan pertemuan hanya bisa diubah saat booking berstatus dikonfirmasi.');

            if (now()->gte($b->start_at)) {
                throw new BookingException('Sesi sudah dimulai, tautan pertemuan tidak bisa diubah.', 422, 'sesi_sudah_mulai');
            }

            $oldProvider = $this->meetingProvider((string) $b->meeting_url);
            $newProvider = $this->meetingProvider($meetingUrl);

            if ($oldProvider === null || $oldProvider !== $newProvider) {
                throw new BookingException('Domain tautan pertemuan harus sama dengan tautan sebelumnya.', 422, 'domain_berbeda');
            }

            $b->meeting_url = $meetingUrl;
            $b->save();

            $this->notify->send(
                (int) $b->mentee_id,
                'tautan_diubah',
                'Tautan pertemuan diperbarui',
                'Mentor memperbarui tautan pertemuan untuk sesi #'.$b->id.'.',
                ['booking_id' => (int) $b->id]
            );

            return $b;
        });
    }

    public function reject(User $mentor, int $bookingId, ?string $reason): Booking
    {
        $this->expirePending();

        return DB::transaction(function () use ($mentor, $bookingId, $reason) {
            $b = $this->mineAsMentor($mentor, $bookingId);

            $this->mustBe($b, 'menunggu', 'Booking ini tidak lagi menunggu konfirmasi.');

            $this->escrow->refund($b, 100);
            $this->end($b, 'ditolak', $reason);

            $this->notify->send((int) $b->mentee_id, 'booking_ditolak', 'Booking ditolak', 'Mentor menolak bookingmu. Koinmu dikembalikan 100%.', ['booking_id' => (int) $b->id]);

            return $b;
        });
    }

    /**
     * Check-in dua arah "Saya Sudah Hadir" (BOOK-08). Tanpa OTP, untuk Mentor maupun Mentee.
     * Check-in pertama mengubah dikonfirmasi -> berlangsung. Idempotent.
     */
    public function checkin(User $user, int $bookingId): Booking
    {
        $cfg = config('mentlify.session');

        return DB::transaction(function () use ($user, $bookingId, $cfg) {
            $b = $this->mineAsParticipant($user, $bookingId);
            $now = now();

            if ($b->status === Booking::STATUS_PENINJAUAN) {
                throw new BookingException('Sesi ini sedang ditinjau admin.', 409, 'sedang_ditinjau');
            }

            if (! in_array($b->status, Booking::LIVE, true)) {
                throw new BookingException('Check-in hanya bisa untuk booking yang sudah dikonfirmasi.', 409, 'status_salah');
            }

            if ($now->lt($b->start_at->copy()->subMinutes((int) $cfg['checkin_open_minutes']))) {
                throw new BookingException('Check-in baru dibuka '.$cfg['checkin_open_minutes'].' menit sebelum sesi.', 422, 'belum_waktunya');
            }

            if ($now->gt($b->end_at)) {
                throw new BookingException('Waktu check-in sudah lewat.', 422, 'terlambat');
            }

            $column = (int) $b->mentor_id === (int) $user->id ? 'checkin_mentor_at' : 'checkin_mentee_at';

            if ($b->{$column} !== null) {
                return $b;
            }

            $b->{$column} = $now;

            if ($b->status === 'dikonfirmasi') {
                $b->status = 'berlangsung';
                $b->checkin_at = $now;
            }

            $b->save();

            return $b;
        });
    }

    /**
     * Mentee menginput OTP yang diserahkan Mentor (BOOK-09, BOOK-13).
     * OTP benar -> selesai + escrow->settle. OTP salah 5x -> kunci + peninjauan_admin (otp_terkunci).
     */
    public function verifyOtp(User $mentee, int $bookingId, string $otp): Booking
    {
        $cfg = config('mentlify.session');

        $result = DB::transaction(function () use ($mentee, $bookingId, $otp, $cfg) {
            $b = $this->mineAsMentee($mentee, $bookingId);
            $now = now();

            if ($b->otp_locked_at) {
                return ['error' => new BookingException('OTP terkunci. Kasus ini sedang ditinjau admin.', 423, 'otp_terkunci')];
            }

            if ($b->status === Booking::STATUS_PENINJAUAN) {
                return ['error' => new BookingException('Sesi ini sedang ditinjau admin. OTP tidak bisa diinput lagi.', 409, 'sedang_ditinjau')];
            }

            if (! in_array($b->status, Booking::LIVE, true)) {
                return ['error' => new BookingException('OTP hanya bisa diinput untuk sesi yang dikonfirmasi atau berlangsung.', 409, 'status_salah')];
            }

            if ($now->lt($b->start_at)) {
                return ['error' => new BookingException('OTP baru bisa diinput saat sesi dimulai.', 422, 'belum_waktunya')];
            }

            if ($now->gt($this->otpDeadline($b))) {
                return ['error' => new BookingException('Batas waktu input OTP sudah lewat. Kasus ini akan ditinjau admin.', 422, 'terlambat')];
            }

            if ($this->otp->matches($b->otp_encrypted, $otp)) {
                $this->finalizeCompleted($b);

                return ['booking' => $b];
            }

            $max = (int) $cfg['otp_max_attempts'];
            $b->otp_attempts = (int) $b->otp_attempts + 1;

            if ($b->otp_attempts >= $max) {
                $b->otp_locked_at = $now;

                $this->moveToAdminReview(
                    $b,
                    'otp_terkunci',
                    null,
                    'OTP salah '.$max.' kali.',
                    'OTP sesi salah '.$max.' kali berturut-turut.'
                );

                return ['error' => new BookingException('OTP salah '.$max.' kali. OTP terkunci dan kasus diteruskan ke admin.', 423, 'otp_terkunci')];
            }

            $b->save();
            $left = $max - $b->otp_attempts;

            return ['error' => new BookingException('OTP salah. Sisa percobaan: '.$left.'.', 422, 'otp_salah')];
        });

        if (isset($result['error'])) {
            throw $result['error'];
        }

        return $result['booking'];
    }

    /**
     * Penayangan OTP kepada Mentor (BOOK-17). Setiap pemanggilan dicatat pada AuditLog.
     *
     * @return array{otp: string, booking: Booking}
     */
    public function otpForMentor(User $mentor, int $bookingId): array
    {
        return DB::transaction(function () use ($mentor, $bookingId) {
            $b = $this->mineAsMentor($mentor, $bookingId);

            if ($b->otp_locked_at) {
                throw new BookingException('OTP terkunci. Kasus ini sedang ditinjau admin.', 423, 'otp_terkunci');
            }

            if (! in_array($b->status, Booking::LIVE, true)) {
                throw new BookingException('OTP hanya tersedia untuk sesi yang dikonfirmasi atau berlangsung.', 409, 'status_salah');
            }

            if (! $this->otpVisibleToMentor($b)) {
                throw new BookingException('OTP tampil setelah kamu check-in atau saat sesi dimulai.', 422, 'belum_waktunya');
            }

            $plain = $this->otp->decrypt((string) $b->otp_encrypted);

            if ($plain === null) {
                throw new BookingException('OTP tidak dapat dibaca. Hubungi admin.', 500, 'otp_rusak');
            }

            $this->audit->record($mentor, 'otp.ditampilkan', 'booking', (int) $b->id, [
                'booking_id' => (int) $b->id,
            ]);

            return ['otp' => $plain, 'booking' => $b];
        });
    }

    public function otpVisibleToMentor(Booking $b): bool
    {
        return in_array($b->status, Booking::LIVE, true)
            && ! empty($b->otp_encrypted)
            && ! $b->otp_locked_at
            && ($b->checkin_mentor_at !== null || now()->gte($b->start_at));
    }

    public function otpWindowMinutes(): int
    {
        return (int) config('mentlify.session.otp_window_minutes', config('mentlify.session.report_window_minutes', 15));
    }

    public function otpDeadline(Booking $b): CarbonInterface
    {
        return $b->end_at->copy()->addMinutes($this->otpWindowMinutes());
    }

    public function respondDeadline(Booking $b): CarbonInterface
    {
        $beforeStart = $b->start_at->copy()->subHours(2);

        if (! $b->created_at) {
            return $beforeStart;
        }

        return $b->created_at->copy()->addHours(24)->min($beforeStart);
    }

    public function expirePending(): int
    {
        $now = now();
        $ids = Booking::where('status', 'menunggu')
            ->where(function ($q) use ($now) {
                $q->where('created_at', '<=', $now->copy()->subHours(24))
                    ->orWhere('start_at', '<=', $now->copy()->addHours(2));
            })
            ->pluck('id');
        $n = 0;

        foreach ($ids as $id) {
            DB::transaction(function () use ($id, &$n) {
                $b = Booking::lockForUpdate()->find($id);

                if ($b && $b->status === 'menunggu' && now()->gte($this->respondDeadline($b))) {
                    $this->escrow->refund($b, 100);
                    $this->end($b, 'kedaluwarsa', 'Mentor tidak mengonfirmasi sebelum batas waktu respons.');
                    $n++;
                }
            });
        }

        return $n;
    }

    /**
     * Job batas OTP (J-02, BOOK-14). Booking dikonfirmasi/berlangsung yang lewat
     * jadwal_selesai + OTP_BATAS_MENIT tanpa OTP valid dan tanpa Dispute dipindah ke
     * peninjauan_admin dengan Dispute otp_tidak_diinput. TIDAK ada refund otomatis.
     */
    public function processOtpDeadlines(): int
    {
        $cutoff = now()->subMinutes($this->otpWindowMinutes());

        $ids = Booking::whereIn('status', Booking::LIVE)->where('end_at', '<', $cutoff)->pluck('id');
        $n = 0;

        foreach ($ids as $id) {
            DB::transaction(function () use ($id, &$n) {
                $b = Booking::lockForUpdate()->find($id);

                if (! $b || ! in_array($b->status, Booking::LIVE, true)) {
                    return;
                }

                if (DB::table('disputes')->where('booking_id', $b->id)->exists()) {
                    return;
                }

                $this->moveToAdminReview(
                    $b,
                    'otp_tidak_diinput',
                    null,
                    'Batas input OTP lewat tanpa OTP valid. Menunggu keputusan admin.',
                    'Batas input OTP terlewati tanpa OTP valid dan tanpa laporan.'
                );

                $n++;
            });
        }

        return $n;
    }

    public function settleDue(): int
    {
        return $this->processOtpDeadlines();
    }

    public function cancel(User $user, int $bookingId, ?string $reason): array
    {
        $this->expirePending();

        return DB::transaction(function () use ($user, $bookingId, $reason) {
            $b = Booking::lockForUpdate()
                ->where(fn ($q) => $q->where('mentee_id', $user->id)->orWhere('mentor_id', $user->id))
                ->find($bookingId);

            if (! $b) {
                throw new BookingException('Booking tidak ditemukan.', 404, 'tidak_ada');
            }

            $secs = $b->start_at->getTimestamp() - now()->getTimestamp();

            if ((int) $b->mentee_id === (int) $user->id) {
                if (! in_array($b->status, ['menunggu', 'dikonfirmasi'], true)) {
                    throw new BookingException('Booking dengan status ini tidak bisa dibatalkan.', 409, 'status_salah');
                }

                if ($secs <= 0) {
                    throw new BookingException('Sesi sudah dimulai, tidak bisa dibatalkan.', 422, 'sesi_sudah_mulai');
                }

                $percent = $this->menteeRefundPercent($b);
                $refunded = $this->escrow->refund($b, $percent);
                if ($b->status === 'dikonfirmasi') {
                    if ($percent === 0) {
                        $this->escrow->settle($b, null, null, false);
                    } else {
                        $remMain = (int) $b->escrow_main - (int) $refunded['main'];
                        $remPromo = (int) $b->escrow_promo - (int) $refunded['promo'];
                        if ($remMain > 0 || $remPromo > 0) {
                            $this->escrow->settle($b, $remMain, $remPromo, false);
                        }
                    }
                }
                $this->end($b, 'dibatalkan_mentee', $reason ?: 'Dibatalkan oleh mentee.');

                $this->notify->send((int) $b->mentor_id, 'booking_dibatalkan', 'Booking dibatalkan', 'Mentee membatalkan sesi #'.$b->id.'.', ['booking_id' => (int) $b->id]);

                return ['booking' => $b, 'refund_percent' => $percent, 'violation' => false];
            }

            if ($b->status === 'menunggu') {
                throw new BookingException('Booking ini belum kamu konfirmasi. Gunakan "Tolak" untuk menolaknya.', 409, 'gunakan_tolak');
            }

            if ($b->status !== 'dikonfirmasi') {
                throw new BookingException('Booking dengan status ini tidak bisa dibatalkan.', 409, 'status_salah');
            }

            if ($secs <= 0) {
                throw new BookingException('Sesi sudah dimulai, tidak bisa dibatalkan.', 422, 'sesi_sudah_mulai');
            }

            $violation = $secs < (int) config('mentlify.cancellation.mentor_violation_hours') * 3600;

            $this->escrow->refund($b, 100);
            $this->end($b, 'dibatalkan_mentor', $reason ?: 'Dibatalkan oleh mentor.');

            $this->notify->send((int) $b->mentee_id, 'booking_dibatalkan', 'Sesi dibatalkan mentor', 'Mentor membatalkan sesi #'.$b->id.'. Koinmu dikembalikan 100%.', ['booking_id' => (int) $b->id]);

            if ($violation) {
                $this->disputes->violation((int) $b->mentor_id, (int) $b->id, 'batal_mepet', 'Dibatalkan kurang dari 6 jam sebelum sesi.');
            }

            return ['booking' => $b, 'refund_percent' => 100, 'violation' => $violation];
        });
    }

    public function menteeRefundPercent(Booking $b): int
    {
        if ($b->status === 'menunggu') {
            return 100;
        }

        $c = config('mentlify.cancellation');
        $secs = $b->start_at->getTimestamp() - now()->getTimestamp();

        if ($secs >= (int) $c['full_refund_hours'] * 3600) {
            return 100;
        }

        if ($secs >= (int) $c['half_refund_hours'] * 3600) {
            return (int) $c['half_refund_percent'];
        }

        return 0;
    }

    public function reportNoShow(User $mentee, int $bookingId, string $description): array
    {
        $cfg = config('mentlify.session');

        return DB::transaction(function () use ($mentee, $bookingId, $description, $cfg) {
            $b = Booking::lockForUpdate()->where('mentee_id', $mentee->id)->find($bookingId);

            if (! $b) {
                throw new BookingException('Booking tidak ditemukan.', 404, 'tidak_ada');
            }

            if (! in_array($b->status, Booking::LIVE, true)) {
                throw new BookingException('Laporan hanya bisa dibuat untuk sesi yang dikonfirmasi atau sedang berlangsung.', 409, 'status_salah');
            }

            $reportOpenMinutes = (int) ($cfg['report_open_minutes'] ?? 15);
            if (now()->lt($b->start_at->copy()->addMinutes($reportOpenMinutes))) {
                throw new BookingException('Tombol lapor aktif '.$reportOpenMinutes.' menit setelah sesi dimulai.', 422, 'belum_waktunya');
            }

            if (now()->gt($this->otpDeadline($b))) {
                throw new BookingException('Batas waktu laporan sudah lewat.', 422, 'terlambat');
            }

            $id = $this->moveToAdminReview(
                $b,
                'mentor_tidak_hadir',
                (int) $mentee->id,
                'Mentee melaporkan mentor tidak hadir.',
                $description
            );

            return ['booking' => $b, 'dispute_id' => $id];
        });
    }

    private function meetingProvider(string $url): ?string
    {
        $host = strtolower((string) parse_url($url, PHP_URL_HOST));

        if ($host === 'meet.google.com') {
            return 'meet';
        }

        if ($host === 'zoom.us' || str_ends_with($host, '.zoom.us')) {
            return 'zoom';
        }

        return null;
    }

    private function moveToAdminReview(Booking $b, string $reason, ?int $openedBy, string $note, ?string $description): int
    {
        $b->status = Booking::STATUS_PENINJAUAN;
        $b->status_note = $note;
        $b->save();

        return $this->disputes->open($b, $reason, $openedBy, $description);
    }

    private function finalizeCompleted(Booking $b): void
    {
        $this->escrow->settle($b);
        $this->end($b, 'selesai', null);
        $b->completed_at = now();
        $b->otp_attempts = 0;
        $b->save();

        $this->badges->evaluate((int) $b->mentor_id);

        $this->notify->send((int) $b->mentor_id, 'sesi_selesai', 'Sesi selesai', 'Pendapatan sesi #'.$b->id.' sudah masuk ke saldomu.', ['booking_id' => (int) $b->id]);
        $this->notify->send((int) $b->mentee_id, 'beri_ulasan', 'Sesi selesai', 'Bagaimana sesimu? Beri ulasan untuk mentor.', ['booking_id' => (int) $b->id]);
    }

    private function end(Booking $b, string $status, ?string $note): void
    {
        $b->status = $status;
        $b->active_slot = null;
        $b->status_note = $note;
        $b->cancelled_at = in_array($status, ['ditolak', 'kedaluwarsa', 'dibatalkan_mentee', 'dibatalkan_mentor'], true) ? now() : null;
        $b->save();
    }

    private function mineAsMentor(User $mentor, int $id): Booking
    {
        $b = Booking::lockForUpdate()->where('mentor_id', $mentor->id)->find($id);

        if (! $b) {
            throw new BookingException('Booking tidak ditemukan.', 404, 'tidak_ada');
        }

        return $b;
    }

    private function mineAsMentee(User $mentee, int $id): Booking
    {
        $b = Booking::lockForUpdate()->where('mentee_id', $mentee->id)->find($id);

        if (! $b) {
            throw new BookingException('Booking tidak ditemukan.', 404, 'tidak_ada');
        }

        return $b;
    }

    private function mineAsParticipant(User $user, int $id): Booking
    {
        $b = Booking::lockForUpdate()
            ->where(fn ($q) => $q->where('mentee_id', $user->id)->orWhere('mentor_id', $user->id))
            ->find($id);

        if (! $b) {
            throw new BookingException('Booking tidak ditemukan.', 404, 'tidak_ada');
        }

        return $b;
    }

    private function mustBe(Booking $b, string $status, string $message): void
    {
        if ($b->status !== $status) {
            throw new BookingException($message, 409, 'status_salah');
        }
    }
}
