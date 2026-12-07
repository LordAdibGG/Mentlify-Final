<?php

namespace App\Services;

use App\Exceptions\BookingException;
use App\Models\Booking;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class AccountService
{
    private const ACTIVE_BOOKING = Booking::ACTIVE;

    public function __construct(
        private AuditLogger $audit,
        private EscrowService $escrow,
        private NotificationService $notify,
        private RefreshTokenService $refreshTokens,
    ) {
    }

    public function deleteOwn(User $user, string $password, bool $acknowledgeLoss): void
    {
        if ($user->role !== 'mentee' && $user->role !== 'mentor') {
            throw new BookingException('Akun admin dikelola oleh System Administrator, tidak bisa dihapus sendiri.', 403, 'akun_admin');
        }

        if (! Hash::check($password, $user->password)) {
            throw new BookingException('Kata sandi salah.', 422, 'password_salah');
        }

        DB::transaction(function () use ($user, $acknowledgeLoss) {
            $id = (int) $user->id;
            $user = User::lockForUpdate()->findOrFail($id);

            $active = DB::table('bookings')
                ->where(fn ($q) => $q->where('mentee_id', $id)->orWhere('mentor_id', $id))
                ->whereIn('status', self::ACTIVE_BOOKING)->count();

            if ($active > 0) {
                throw new BookingException('Masih ada '.$active.' sesi yang berjalan. Selesaikan atau batalkan dulu sebelum menghapus akun.', 409, 'booking_aktif');
            }

            if (DB::table('payouts')->where('mentor_id', $id)->where('status', 'menunggu')->exists()) {
                throw new BookingException('Masih ada payout yang menunggu diproses.', 409, 'payout_berjalan');
            }

            $mentee = DB::table('mentee_profiles')->where('user_id', $id)->lockForUpdate()->first();
            $mentor = DB::table('mentor_profiles')->where('user_id', $id)->lockForUpdate()->first();
            $left = (int) ($mentee->main_balance ?? 0) + (int) ($mentee->promo_balance ?? 0)
                + (int) ($mentor->redeemable_balance ?? 0) + (int) ($mentor->non_redeemable_balance ?? 0);

            if ($left > 0 && ! $acknowledgeLoss) {
                throw new BookingException('Masih ada '.$left.' koin di akunmu. Cairkan dulu, atau kirim acknowledge_balance_loss=true untuk menghanguskannya.', 409, 'saldo_tersisa');
            }

            if ($mentee) {
                DB::table('mentee_profiles')->where('user_id', $id)->update(['bio' => null, 'main_balance' => 0, 'promo_balance' => 0, 'updated_at' => now()]);
                DB::table('mentee_topic')->where('mentee_id', $id)->delete();
                DB::table('promo_lots')->where('user_id', $id)->delete();

                if (Schema::hasTable('mentee_availabilities')) {
                    $col = Schema::hasColumn('mentee_availabilities', 'mentee_id') ? 'mentee_id' : 'user_id';
                    DB::table('mentee_availabilities')->where($col, $id)->delete();
                }
            }

            if ($mentor) {
                DB::table('mentor_profiles')->where('user_id', $id)->update(['bio' => null, 'redeemable_balance' => 0, 'non_redeemable_balance' => 0, 'updated_at' => now()]);
                DB::table('mentor_topic')->where('mentor_id', $id)->delete();

                DB::table('availabilities')->where('mentor_id', $id)->delete();
                if (Schema::hasTable('mentor_bank_accounts')) {
                    DB::table('mentor_bank_accounts')->where('mentor_id', $id)->delete();
                }
            }

            DB::table('app_notifications')->where('user_id', $id)->delete();
            if (Schema::hasTable('fcm_tokens')) {
                DB::table('fcm_tokens')->where('user_id', $id)->delete();
            }
            if (Schema::hasTable('chatbot_messages')) {
                DB::table('chatbot_messages')->where('user_id', $id)->delete();
            }
            if (Schema::hasTable('saved_mentors')) {
                DB::table('saved_mentors')->where('user_id', $id)->orWhere('mentor_id', $id)->delete();
            }
            $user->tokens()->delete();
            $this->refreshTokens->revokeAllForUser($id);

            $this->audit->record($user, 'akun.dihapus', 'user', $id, ['role' => $user->role]);

            $user->name = 'Pengguna Terhapus';
            $user->email = 'terhapus+'.$id.'@mentlify.invalid';
            $user->campus = null;
            $user->prodi = null;
            $user->avatar_id = null;
            $user->password = Str::random(48);
            $user->account_status = 'deleted';
            $user->save();
        });
    }

    public function setStatus(User $admin, int $userId, string $status, ?string $reason, ?string $balanceDisposition = null): array
    {
        return DB::transaction(function () use ($admin, $userId, $status, $reason, $balanceDisposition) {
            $u = User::lockForUpdate()->find($userId);

            if (! $u) {
                throw new BookingException('Pengguna tidak ditemukan.', 404, 'tidak_ada');
            }

            if ((int) $u->id === (int) $admin->id) {
                throw new BookingException('Kamu tidak bisa mengubah status akunmu sendiri.', 403, 'diri_sendiri');
            }

            if (! in_array($u->role, ['mentee', 'mentor'], true)) {
                throw new BookingException('Akun admin dikelola lewat seeder atau System Administrator, bukan lewat peninjauan akun.', 403, 'akun_admin');
            }

            $from = (string) $u->account_status;

            if (in_array($from, ['pending', 'deleted'], true)) {
                throw new BookingException('Akun berstatus '.$from.' tidak bisa diubah di sini.', 409, 'status_tidak_bisa_diubah');
            }

            if ($from === $status) {
                throw new BookingException('Akun sudah berstatus '.$status.'.', 409, 'status_sama');
            }

            $isSuper = $admin->role === 'super_admin';

            if (($status === 'blocked' || $from === 'blocked') && ! $isSuper) {
                throw new BookingException('Hanya System Administrator yang bisa memblokir atau membuka blokir akun.', 403, 'butuh_super_admin');
            }

            if (in_array($status, ['suspended', 'blocked'], true) && ($reason === null || mb_strlen(trim($reason)) < 5)) {
                throw new BookingException('Alasan wajib diisi (minimal 5 karakter).', 422, 'alasan_wajib');
            }

            $u->account_status = $status;
            $u->save();

            $cancelledCount = 0;
            if (in_array($status, ['suspended', 'blocked'], true)) {
                $u->tokens()->delete();
                $this->refreshTokens->revokeAllForUser((int) $u->id);

                $bookingsToCancel = Booking::lockForUpdate()
                    ->where(fn ($q) => $q->where('mentee_id', $u->id)->orWhere('mentor_id', $u->id))
                    ->whereIn('status', ['menunggu', 'dikonfirmasi'])
                    ->get();

                foreach ($bookingsToCancel as $booking) {
                    $this->escrow->refund($booking, 100);
                    $booking->status = 'dibatalkan_sistem';
                    $booking->active_slot = null;
                    $booking->cancelled_at = now();
                    $booking->status_note = $status === 'blocked'
                        ? 'Dibatalkan otomatis karena salah satu pihak diblokir.'
                        : 'Dibatalkan otomatis karena salah satu pihak ditangguhkan.';
                    $booking->save();

                    $otherId = (int) $booking->mentee_id === (int) $u->id
                        ? (int) $booking->mentor_id
                        : (int) $booking->mentee_id;

                    $this->notify->send(
                        $otherId,
                        'booking_dibatalkan',
                        'Sesi dibatalkan oleh sistem',
                        'Sesi #'.$booking->id.' dibatalkan otomatis dengan pengembalian koin 100% karena penindakan akun lawan sesi.',
                        ['booking_id' => (int) $booking->id]
                    );
                    $cancelledCount++;
                }
            }

            $active = DB::table('bookings')
                ->where(fn ($q) => $q->where('mentee_id', $u->id)->orWhere('mentor_id', $u->id))
                ->whereIn('status', self::ACTIVE_BOOKING)->count();

            $meta = [
                'from' => $from,
                'to' => $status,
                'reason' => $reason !== null ? mb_substr(trim($reason), 0, 500) : null,
                'cancelled_bookings' => $cancelledCount,
                'active_bookings' => $active,
            ];
            if ($balanceDisposition !== null && trim($balanceDisposition) !== '') {
                $meta['balance_disposition'] = mb_substr(trim($balanceDisposition), 0, 500);
            }

            $this->audit->record($admin, 'akun.status', 'user', (int) $u->id, $meta);

            return [
                'user' => $u,
                'from' => $from,
                'cancelled_bookings' => $cancelledCount,
                'active_bookings' => $active,
            ];
        });
    }
}
