<?php

namespace App\Http\Controllers;

use App\Models\EmailVerification;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class EmailVerificationController extends Controller
{
    public function verify(string $token): RedirectResponse
    {

        $loginUrl = rtrim(config('mentlify.frontend_url'), '/').'/login';

        $record = EmailVerification::where('token_hash', hash('sha256', $token))->first();

        if (! $record || $record->used_at || $record->expires_at->isPast()) {
            return redirect()->away($loginUrl.'?verified=0');
        }

        $user = $record->user;

        DB::transaction(function () use ($record, $user) {
            $record->update(['used_at' => now()]);

            $user->forceFill(['email_verified_at' => now()]);

            if ($user->account_status === 'pending') {
                $user->account_status = 'active';
            }

            $user->save();
        });

        return redirect()->away($loginUrl.'?verified=1');
    }

    public function resend(Request $request): JsonResponse
    {
        @set_time_limit(90);

        $data = $request->validate([
            'email' => ['required', 'email'],
        ]);

        $email = strtolower(trim($data['email']));

        $user = User::where('email', $email)
            ->where('account_status', 'pending')
            ->first();

        $url = null;
        if ($user) {
            try {
                $url = EmailVerification::sendTo($user);
            } catch (\Throwable $e) {
                report($e);
            }
        }

        $exposeDevUrl = app()->runningUnitTests() || (app()->isLocal() && config('mail.default') === 'log');

        return response()->json([
            'message' => 'Jika e-mail terdaftar dan belum diverifikasi, tautan baru sudah dikirim.',
            'dev_verification_url' => $exposeDevUrl ? $url : null,
        ]);
    }
}