<?php

namespace App\Services;

use App\Exceptions\BookingException;
use App\Models\Booking;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

class ReviewService
{
    public function __construct(private AuditLogger $audit, private NotificationService $notify)
    {
    }

    public function create(User $mentee, int $bookingId, int $rating, ?string $comment): object
    {
        try {
            return DB::transaction(function () use ($mentee, $bookingId, $rating, $comment) {
                $b = Booking::lockForUpdate()->where('mentee_id', $mentee->id)->find($bookingId);

                if (! $b) {
                    throw new BookingException('Booking tidak ditemukan.', 404, 'tidak_ada');
                }

                if ($b->status !== 'selesai') {
                    throw new BookingException('Ulasan hanya bisa diberikan untuk sesi yang sudah selesai.', 409, 'belum_selesai');
                }

                if (DB::table('reviews')->where('booking_id', $b->id)->exists()) {
                    throw new BookingException('Sesi ini sudah kamu ulas.', 409, 'sudah_diulas');
                }

                $now = now();
                $id = DB::table('reviews')->insertGetId([
                    'booking_id' => $b->id,
                    'mentor_id' => $b->mentor_id,
                    'mentee_id' => $mentee->id,
                    'rating' => $rating,
                    'comment' => $comment !== null && trim($comment) !== '' ? trim($comment) : null,
                    'status' => 'tampil',
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);

                $this->recalculate((int) $b->mentor_id);

                $this->notify->send((int) $b->mentor_id, 'ulasan_baru', 'Ulasan baru', 'Kamu mendapat ulasan '.$rating.' bintang dari sesi #'.$b->id.'.', [
                    'booking_id' => (int) $b->id,
                    'review_id' => $id,
                ]);

                return DB::table('reviews')->find($id);
            });
        } catch (UniqueConstraintViolationException) {
            throw new BookingException('Sesi ini sudah kamu ulas.', 409, 'sudah_diulas');
        }
    }

    public function moderate(User $admin, int $id, string $status, ?string $note): object
    {
        return DB::transaction(function () use ($admin, $id, $status, $note) {
            $r = DB::table('reviews')->where('id', $id)->lockForUpdate()->first();

            if (! $r) {
                throw new BookingException('Ulasan tidak ditemukan.', 404, 'tidak_ada');
            }

            if ($r->status === $status) {
                throw new BookingException('Ulasan ini sudah berstatus '.$status.'.', 409, 'status_sama');
            }

            DB::table('reviews')->where('id', $id)->update([
                'status' => $status,
                'moderation_note' => $note,
                'moderated_by' => $admin->id,
                'moderated_at' => now(),
                'updated_at' => now(),
            ]);

            $this->recalculate((int) $r->mentor_id);

            $this->audit->record($admin, $status === 'disembunyikan' ? 'ulasan.sembunyikan' : 'ulasan.tampilkan', 'review', $id, [
                'booking_id' => (int) $r->booking_id,
                'mentor_id' => (int) $r->mentor_id,
                'note' => $note !== null ? mb_substr($note, 0, 500) : null,
            ]);

            if ($status === 'disembunyikan') {
                $this->notify->send((int) $r->mentee_id, 'ulasan_disembunyikan', 'Ulasanmu disembunyikan', 'Ulasan untuk sesi #'.$r->booking_id.' disembunyikan oleh admin.', [
                    'review_id' => $id,
                ]);

                $hiddenCount = DB::table('reviews')
                    ->where('mentee_id', $r->mentee_id)
                    ->where('status', 'disembunyikan')
                    ->count();

                if ($hiddenCount >= 3 && ! DB::table('account_reviews')->where('user_id', $r->mentee_id)->where('trigger_type', 'ulasan_melanggar')->where('status', 'terbuka')->exists()) {
                    $now = now();
                    DB::table('account_reviews')->insert([
                        'user_id' => $r->mentee_id,
                        'trigger_type' => 'ulasan_melanggar',
                        'status' => 'terbuka',
                        'summary' => $hiddenCount.' ulasan mentee disembunyikan oleh admin karena melanggar ketentuan.',
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                }
            }

            return DB::table('reviews')->find($id);
        });
    }

    public function recalculate(int $mentorId): void
    {
        $agg = DB::table('reviews')->where('mentor_id', $mentorId)->where('status', 'tampil')
            ->selectRaw('COUNT(*) as c, AVG(rating) as a')->first();

        $count = (int) ($agg->c ?? 0);

        DB::table('mentor_profiles')->where('user_id', $mentorId)->update([
            'rating_count' => $count,
            'rating_avg' => $count > 0 ? round((float) $agg->a, 2) : 0,
            'updated_at' => now(),
        ]);

        app(BadgeService::class)->evaluate($mentorId);
    }

    public function present(object $r, bool $withMentee = true): array
    {
        $out = [
            'id' => (int) $r->id,
            'booking_id' => (int) $r->booking_id,
            'rating' => (int) $r->rating,
            'comment' => $r->comment,
            'status' => $r->status,
            'reported' => ! empty($r->reported_at),
            'reported_at' => $this->iso($r->reported_at ?? null),
            'report_reason' => $r->report_reason ?? null,
            'created_at' => $this->iso($r->created_at),
        ];

        if ($withMentee) {
            $name = (string) (DB::table('users')->where('id', $r->mentee_id)->value('name') ?? 'Pengguna');
            $out['mentee'] = $this->shortName($name);
        }

        return $out;
    }

    private function shortName(string $name): string
    {
        $parts = preg_split('/\s+/', trim($name)) ?: [];

        if (count($parts) < 2) {
            return $parts[0] ?? 'Pengguna';
        }

        return $parts[0].' '.mb_strtoupper(mb_substr($parts[1], 0, 1)).'.';
    }

    private function iso($value): ?string
    {
        return $value ? \Carbon\Carbon::parse($value)->utc()->toIso8601String() : null;
    }
}
