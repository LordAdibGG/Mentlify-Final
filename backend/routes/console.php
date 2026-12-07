<?php

use App\Models\Booking;
use App\Services\BookingService;
use App\Services\DisputeService;
use App\Services\NotificationService;
use App\Services\WalletService;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schedule;
use Illuminate\Support\Facades\Schema;

$recordJob = static function (string $command, int $processed, string $note = ''): void {
    try {
        if (Schema::hasTable('job_executions')) {
            DB::table('job_executions')->insert([
                'command' => $command,
                'status' => 'ok',
                'processed' => $processed,
                'note' => $note !== '' ? mb_substr($note, 0, 255) : null,
                'executed_at' => now(),
            ]);
        }
    } catch (\Throwable $e) {
        report($e);
    }
};

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('bookings:settle', function (BookingService $bookings) use ($recordJob) {
    $expired = $bookings->expirePending();
    $reviewed = $bookings->processOtpDeadlines();
    $recordJob('bookings:settle', $expired + $reviewed, "expired={$expired},to_review={$reviewed}");
    $this->info("Booking kedaluwarsa: {$expired}, dipindah ke peninjauan admin (batas OTP lewat): {$reviewed}");
})->purpose('Kedaluwarsakan booking menunggu (J-01) dan pindahkan sesi yang batas OTP-nya lewat ke peninjauan admin (J-02)');

Schedule::command('bookings:settle')->everyMinute()->withoutOverlapping();

Artisan::command('bookings:remind-upcoming', function (NotificationService $notify) use ($recordJob) {
    $now = now();
    $until = $now->copy()->addMinutes(60);

    $upcoming = Booking::where('status', 'dikonfirmasi')
        ->where('start_at', '>', $now)
        ->where('start_at', '<=', $until)
        ->get(['id', 'mentee_id', 'mentor_id', 'start_at']);

    $sent = 0;
    foreach ($upcoming as $b) {
        $alreadySent = DB::table('app_notifications')
            ->where('user_id', $b->mentee_id)
            ->where('type', 'pengingat_sesi')
            ->where(function ($q) use ($b) {
                $q->where('data', 'like', '%"booking_id":'.$b->id.',%')
                    ->orWhere('data', 'like', '%"booking_id":'.$b->id.'}%');
            })
            ->exists();

        if ($alreadySent) {
            continue;
        }

        $wibTime = $b->start_at->copy()->setTimezone('Asia/Jakarta')->format('H:i');
        $notify->send(
            (int) $b->mentee_id,
            'pengingat_sesi',
            'Pengingat sesi sebentar lagi',
            "Sesi bimbingan #{$b->id} dimulai sekitar pukul {$wibTime} WIB.",
            ['booking_id' => (int) $b->id]
        );
        $notify->send(
            (int) $b->mentor_id,
            'pengingat_sesi',
            'Pengingat sesi sebentar lagi',
            "Sesi bimbingan #{$b->id} dimulai sekitar pukul {$wibTime} WIB.",
            ['booking_id' => (int) $b->id]
        );
        $sent++;
    }

    $recordJob('bookings:remind-upcoming', $sent, "sessions_notified={$sent}");
    $this->info("Pengingat sesi dikirim untuk {$sent} booking.");
})->purpose('Kirim pengingat notifikasi dan e-mail 1 jam sebelum jadwal sesi dimulai');

Schedule::command('bookings:remind-upcoming')->everyMinute()->withoutOverlapping();

Artisan::command('disputes:remind', function (DisputeService $disputes, NotificationService $notify) use ($recordJob) {
    $reminded = $disputes->remindDue();

    $overdueDisputes = DB::table('disputes')
        ->whereIn('status', ['terbuka', 'ditinjau'])
        ->where('sla_due_at', '<', now())
        ->get(['id', 'booking_id']);

    $escalated = 0;
    foreach ($overdueDisputes as $d) {
        $alreadyAlerted = DB::table('app_notifications')
            ->where('type', 'sengketa_melewati_sla')
            ->where(function ($q) use ($d) {
                $q->where('data', 'like', '%"dispute_id":'.$d->id.',%')
                    ->orWhere('data', 'like', '%"dispute_id":'.$d->id.'}%');
            })
            ->exists();

        if (! $alreadyAlerted) {
            $notify->sendToRole(
                'super_admin',
                'sengketa_melewati_sla',
                'Sengketa melewati tenggat SLA',
                "Sengketa #{$d->id} (Booking #{$d->booking_id}) telah melewati tenggat 3 hari kerja.",
                ['dispute_id' => (int) $d->id]
            );
            $escalated++;
        }
    }

    $recordJob('disputes:remind', $reminded + $escalated, "reminded={$reminded},escalated={$escalated}");
    $this->info("Pengingat sengketa dicatat: {$reminded}, eskalasi melewati SLA: {$escalated}");
})->purpose('Catat pengingat SLA hari kerja ke-2 dan pantau sengketa melewati SLA');

Schedule::command('disputes:remind')->everyFifteenMinutes()->withoutOverlapping();

Artisan::command('wallet:expire-promo-lots', function (WalletService $wallet) use ($recordJob) {
    $userIds = DB::table('promo_lots')
        ->where('remaining', '>', 0)
        ->where('expires_at', '<=', now())
        ->distinct()
        ->pluck('user_id');

    foreach ($userIds as $uid) {
        $wallet->expireLots((int) $uid);
    }

    $recordJob('wallet:expire-promo-lots', $userIds->count());
    $this->info("Lot promo kedaluwarsa diproses untuk {$userIds->count()} pengguna.");
})->purpose('Kedaluwarsakan lot koin promo yang telah habis masa berlakunya');

Schedule::command('wallet:expire-promo-lots')->hourly()->withoutOverlapping();

Artisan::command('topups:expire-pending', function () use ($recordJob) {
    $updated = DB::table('topups')
        ->where('status', 'pending')
        ->where('expires_at', '<=', now())
        ->update(['status' => 'expired', 'updated_at' => now()]);

    $recordJob('topups:expire-pending', $updated);
    $this->info("Invoice top-up kedaluwarsa ditandai: {$updated}");
})->purpose('Kedaluwarsakan invoice top-up pending yang melewati batas bayar');

Schedule::command('topups:expire-pending')->everyFiveMinutes()->withoutOverlapping();

Artisan::command('notifications:dispatch', function () use ($recordJob) {
    Artisan::call('queue:work', [
        '--stop-when-empty' => true,
        '--tries' => 5,
        '--backoff' => 10,
    ]);
    $recordJob('notifications:dispatch', 1, 'queue flushed');
    $this->info('Antrean email transaksional telah diproses.');
})->purpose('Kirim ulang antrean notifikasi e-mail yang menunggu atau gagal (retry dengan backoff)');

Schedule::command('notifications:dispatch')->everyMinute()->withoutOverlapping();

Artisan::command('mentlify:prune-operational-tables', function () use ($recordJob) {
    $now = now();
    $deleted = 0;

    if (Schema::hasTable('refresh_tokens')) {
        $deleted += DB::table('refresh_tokens')
            ->where(fn ($q) => $q->where('expires_at', '<', $now->copy()->subDays(7))
                ->orWhere(fn ($r) => $r->where('is_revoked', true)->where('updated_at', '<', $now->copy()->subDays(14))))
            ->delete();
    }

    if (Schema::hasTable('email_verifications')) {
        $deleted += DB::table('email_verifications')
            ->where('expires_at', '<', $now->copy()->subDays(7))
            ->delete();
    }

    if (Schema::hasTable('job_executions')) {
        $deleted += DB::table('job_executions')
            ->where('executed_at', '<', $now->copy()->subDays(30))
            ->delete();
    }

    $recordJob('mentlify:prune-operational-tables', $deleted, "pruned={$deleted}");
    $this->info("Baris operasional kedaluwarsa yang dibersihkan: {$deleted}");
})->purpose('Bersihkan token kedaluwarsa, verifikasi email lama, dan log job operasional > 30 hari');

Schedule::command('sanctum:prune-expired --hours=24')->daily();
Schedule::command('auth:clear-resets')->daily();
Schedule::command('mentlify:prune-operational-tables')->daily();

Artisan::command('mail:test {email : Alamat email tujuan uji coba}', function (string $email) {
    $mailer = config('mail.default');
    $host = config('mail.mailers.smtp.host');
    $port = config('mail.mailers.smtp.port');
    $from = config('mail.from.address');

    $this->line("Mailer: {$mailer} | Host: {$host}:{$port} | From: {$from}");

    Mail::raw(
        "Halo!\n\nIni adalah email uji coba dari aplikasi Mentlify.\nJika pesan ini masuk ke inbox Anda, berarti pengiriman email SMTP (verifikasi akun & reset kata sandi) sudah aktif dengan benar.\n\nWaktu kirim: ".now()->toDateTimeString(),
        function ($message) use ($email) {
            $message->to($email)->subject('[Mentlify] Uji Coba Pengiriman Email SMTP');
        }
    );

    $this->info("Email uji coba berhasil dikirim ke {$email}.");
})->purpose('Kirim email uji coba untuk memverifikasi konfigurasi SMTP');
