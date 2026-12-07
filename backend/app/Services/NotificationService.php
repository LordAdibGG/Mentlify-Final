<?php

namespace App\Services;

use App\Models\User;
use App\Notifications\TransactionalNotification;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;

class NotificationService
{
    private const EMAILABLE_TYPES = [
        'booking_baru',
        'booking_dikonfirmasi',
        'booking_ditolak',
        'booking_dibatalkan',
        'tautan_diubah',
        'sesi_selesai',
        'pengingat_sesi',
        'sengketa_dibuka',
        'sengketa_baru',
        'sengketa_diputus',
        'payout_baru',
        'payout_dibayar',
        'payout_ditolak',
        'koreksi_saldo',
        'akun_sanksi',
        'tiket_baru',
        'tiket_dibalas',
    ];

    public function __construct(private ?FirebaseService $firebase = null)
    {
    }

    public function send(?int $userId, string $type, string $title, string $body, array $data = []): void
    {
        if (! $userId) {
            return;
        }

        $notifId = null;
        try {
            $notifId = (int) DB::table('app_notifications')->insertGetId([
                'user_id' => $userId,
                'type' => $type,
                'title' => $title,
                'body' => $body,
                'data' => $data ? json_encode($data) : null,
                'created_at' => now(),
            ]);
        } catch (\Throwable $e) {
            report($e);
        }

        $user = User::find((int) $userId);
        $prefs = \App\Http\Controllers\NotificationController::mergePreferences($user?->notification_preferences);

        if ($this->allowsEmail($prefs, $type)) {
            $this->sendTransactionalEmail((int) $userId, $type, $title, $body, $user);
        }

        $pushAllowed = $this->allowsPush($prefs, $type);
        $firebase = $this->firebase ?? app(FirebaseService::class);
        DB::afterCommit(static function () use ($firebase, $notifId, $userId, $type, $title, $body, $data, $pushAllowed): void {
            try {
                if ($notifId) {
                    $firebase->mirrorNotification((int) $userId, $notifId, $type, $title, $body, $data);
                }
                if ($pushAllowed) {
                    $firebase->sendFcmToUser((int) $userId, $title, $body, array_merge(['type' => $type], $data));
                }
            } catch (\Throwable $e) {
                report($e);
            }
        });
    }

    public function sendToRole(string $role, string $type, string $title, string $body, array $data = []): void
    {
        try {
            $ids = DB::table('users')->where('role', $role)->where('account_status', 'active')->pluck('id');
        } catch (\Throwable $e) {
            report($e);

            return;
        }

        foreach ($ids as $id) {
            $this->send((int) $id, $type, $title, $body, $data);
        }
    }

    private function sendTransactionalEmail(int $userId, string $type, string $title, string $body, ?User $user = null): void
    {
        if (! in_array($type, self::EMAILABLE_TYPES, true)) {
            return;
        }

        try {
            $user ??= User::find($userId);
            if (! $user || empty($user->email) || str_ends_with(strtolower($user->email), '.invalid')) {
                return;
            }

            $baseUrl = rtrim((string) config('mentlify.frontend_url', 'http://localhost:5173'), '/');
            $targetPath = $this->resolveActionPath($user->role, $type);

            Notification::send(
                $user,
                new TransactionalNotification($title, $body, 'Buka Mentlify', $baseUrl.$targetPath)
            );
        } catch (\Throwable $e) {
            report($e);
        }
    }

    private function allowsEmail(array $prefs, string $type): bool
    {
        if (! ($prefs['emailAktif'] ?? true)) {
            return false;
        }
        if ($type === 'pengingat_sesi') {
            return (bool) ($prefs['email']['pengingatSesi'] ?? true);
        }
        if (str_starts_with($type, 'booking_') || $type === 'tautan_diubah' || $type === 'sesi_selesai') {
            return (bool) ($prefs['email']['statusSesi'] ?? true);
        }

        return true;
    }

    private function allowsPush(array $prefs, string $type): bool
    {
        if (! ($prefs['pushAktif'] ?? true)) {
            return false;
        }
        if ($type === 'pengingat_sesi') {
            return (bool) ($prefs['push']['pengingatSatuJam'] ?? true);
        }
        if ($type === 'pesan_baru') {
            return (bool) ($prefs['push']['pesanBaru'] ?? true);
        }

        return true;
    }

    private function resolveActionPath(string $role, string $type): string
    {
        if (str_starts_with($type, 'payout_')) {
            return $role === 'admin_keuangan' ? '/admin/keuangan' : '/mentor/dompet';
        }
        if (str_starts_with($type, 'sengketa_') || str_starts_with($type, 'tiket_')) {
            return $role === 'admin_sengketa' ? '/admin/sengketa' : ($role === 'mentor' ? '/mentor/jadwal-sesi' : '/mentee/jadwal-sesi');
        }
        if ($type === 'koreksi_saldo') {
            return $role === 'mentor' ? '/mentor/dompet' : '/mentee/dompet';
        }

        return $role === 'mentor' ? '/mentor/jadwal-sesi' : '/mentee/jadwal-sesi';
    }
}
