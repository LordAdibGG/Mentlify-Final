<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Notifications\PasswordResetNotification;
use App\Services\RefreshTokenService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\Rules\Password as PasswordRule;

class PasswordController extends Controller
{
    public function __construct(private RefreshTokenService $refreshTokens)
    {
    }

    public function forgot(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email']]);

        $email = strtolower(trim($data['email']));
        $user = User::where('email', $email)->first();
        $token = null;

        if ($user && in_array($user->account_status, ['active', 'pending'], true)) {
            $token = Password::createToken($user);

            try {
                $user->notify(new PasswordResetNotification($token, $user->email));
            } catch (\Throwable $e) {
                report($e);
            }
        }

        $exposeDevToken = app()->runningUnitTests() || (app()->isLocal() && config('mail.default') === 'log');

        return response()->json([
            'message' => 'Kalau e-mail itu terdaftar, tautan atur ulang kata sandi sudah dikirim.',

            'dev_reset_token' => $exposeDevToken ? $token : null,
        ]);
    }

    public function reset(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'token' => ['required', 'string'],
            'password' => ['required', 'confirmed', PasswordRule::min(8)->mixedCase()->numbers()],
        ]);

        $request->merge(['email' => strtolower(trim((string) $request->input('email', '')))]);

        $status = Password::reset(
            $request->only('email', 'password', 'password_confirmation', 'token'),
            function ($user, string $password) {
                $user->password = $password;
                $user->failed_login_count = 0;
                $user->locked_until = null;
                $user->save();

                $user->tokens()->delete();
                $this->refreshTokens->revokeAllForUser((int) $user->id);
            }
        );

        if ($status !== Password::PASSWORD_RESET) {
            return response()->json(['message' => 'Tautan tidak valid atau sudah kedaluwarsa. Minta tautan baru.'], 422);
        }

        return response()->json(['message' => 'Kata sandi diganti. Silakan login dengan kata sandi baru.']);
    }

    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'confirmed', PasswordRule::min(8)->mixedCase()->numbers()],
        ], [
            'current_password.required' => 'Kata sandi saat ini wajib diisi.',
            'password.confirmed' => 'Konfirmasi kata sandi tidak cocok.',
        ]);

        $user = $request->user();

        if (! Hash::check($data['current_password'], $user->password)) {
            return response()->json([
                'message' => 'Kata sandi saat ini tidak sesuai.',
                'errors' => ['current_password' => ['Kata sandi saat ini tidak sesuai.']],
            ], 422);
        }

        if (Hash::check($data['password'], $user->password)) {
            return response()->json([
                'message' => 'Kata sandi baru tidak boleh sama dengan kata sandi saat ini.',
                'errors' => ['password' => ['Kata sandi baru tidak boleh sama dengan kata sandi saat ini.']],
            ], 422);
        }

        $user->password = $data['password'];
        $user->save();

        $currentTokenId = $user->currentAccessToken()?->id;
        $user->tokens()
            ->when($currentTokenId, fn ($q) => $q->where('id', '!=', $currentTokenId))
            ->delete();
        $this->refreshTokens->revokeAllForUser((int) $user->id);
        $freshRefresh = $this->refreshTokens->issue($user);

        return response()->json([
            'message' => 'Kata sandi berhasil diperbarui. Sesi perangkat lain telah dikeluarkan.',
            'refresh_token' => $freshRefresh['refresh_token'],
        ]);
    }
}
