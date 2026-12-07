<?php

namespace App\Services;

use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class RefreshTokenService
{
    public const ACCESS_TOKEN_MINUTES = 60;
    public const REFRESH_TOKEN_DAYS = 14;

    public function issue(User $user, ?string $familyId = null): array
    {
        $plain = bin2hex(random_bytes(32));
        $family = $familyId ?: (string) Str::uuid();
        $now = now();
        $expiresAt = $now->copy()->addDays(self::REFRESH_TOKEN_DAYS);

        if (Schema::hasTable('refresh_tokens')) {
            DB::table('refresh_tokens')->insert([
                'user_id' => (int) $user->id,
                'token_hash' => hash('sha256', $plain),
                'family_id' => $family,
                'is_revoked' => false,
                'expires_at' => $expiresAt,
                'last_used_at' => null,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }

        return [
            'refresh_token' => $plain,
            'family_id' => $family,
            'expires_at' => $expiresAt,
        ];
    }

    public function rotate(string $plainToken): array
    {
        if (! Schema::hasTable('refresh_tokens')) {
            return [
                'ok' => false,
                'status' => 503,
                'code' => 'refresh_unavailable',
                'message' => 'Layanan refresh token belum tersedia.',
            ];
        }

        $hash = hash('sha256', trim($plainToken));

        return DB::transaction(function () use ($hash) {
            $row = DB::table('refresh_tokens')
                ->where('token_hash', $hash)
                ->lockForUpdate()
                ->first();

            if (! $row) {
                return [
                    'ok' => false,
                    'status' => 401,
                    'code' => 'refresh_token_invalid',
                    'message' => 'Refresh token tidak valid. Silakan login kembali.',
                ];
            }

            $now = now();

            if ((bool) $row->is_revoked) {
                // Reuse detection: cabut seluruh family & seluruh access token pengguna.
                DB::table('refresh_tokens')
                    ->where('family_id', $row->family_id)
                    ->update(['is_revoked' => true, 'updated_at' => $now]);

                User::find($row->user_id)?->tokens()->delete();

                return [
                    'ok' => false,
                    'status' => 401,
                    'code' => 'refresh_token_reuse',
                    'message' => 'Refresh token terdeteksi dipakai ulang. Demi keamanan, seluruh sesi telah dicabut.',
                ];
            }

            if (Carbon::parse($row->expires_at)->isPast()) {
                DB::table('refresh_tokens')
                    ->where('id', $row->id)
                    ->update(['is_revoked' => true, 'updated_at' => $now]);

                return [
                    'ok' => false,
                    'status' => 401,
                    'code' => 'refresh_token_expired',
                    'message' => 'Refresh token telah kedaluwarsa. Silakan login kembali.',
                ];
            }

            $user = User::find($row->user_id);
            $isRegularUser = $user && in_array($user->role, ['mentee', 'mentor'], true);
            $statusAllowed = $user && ($user->account_status === 'active' || ($user->account_status === 'suspended' && $isRegularUser));
            if (! $statusAllowed) {
                DB::table('refresh_tokens')
                    ->where('family_id', $row->family_id)
                    ->update(['is_revoked' => true, 'updated_at' => $now]);

                return [
                    'ok' => false,
                    'status' => 403,
                    'code' => 'akun_tidak_aktif',
                    'message' => 'Akun tidak aktif atau diblokir.',
                ];
            }

            DB::table('refresh_tokens')
                ->where('id', $row->id)
                ->update([
                    'is_revoked' => true,
                    'last_used_at' => $now,
                    'updated_at' => $now,
                ]);

            $issued = $this->issue($user, (string) $row->family_id);
            $accessToken = $user->createToken(
                'mentlify',
                ['*'],
                $now->copy()->addMinutes(self::ACCESS_TOKEN_MINUTES)
            )->plainTextToken;

            return [
                'ok' => true,
                'user' => $user,
                'token' => $accessToken,
                'refresh_token' => $issued['refresh_token'],
                'expires_in' => self::ACCESS_TOKEN_MINUTES * 60,
            ];
        });
    }

    public function revokeByToken(string $plainToken, ?int $expectedUserId = null): void
    {
        if (! Schema::hasTable('refresh_tokens') || trim($plainToken) === '') {
            return;
        }

        $row = DB::table('refresh_tokens')
            ->where('token_hash', hash('sha256', trim($plainToken)))
            ->first();

        if (! $row) {
            return;
        }

        if ($expectedUserId !== null && (int) $row->user_id !== $expectedUserId) {
            return;
        }

        DB::table('refresh_tokens')
            ->where('family_id', $row->family_id)
            ->where('is_revoked', false)
            ->update(['is_revoked' => true, 'updated_at' => now()]);
    }

    public function revokeAllForUser(int $userId): void
    {
        if (! Schema::hasTable('refresh_tokens')) {
            return;
        }

        DB::table('refresh_tokens')
            ->where('user_id', $userId)
            ->where('is_revoked', false)
            ->update(['is_revoked' => true, 'updated_at' => now()]);
    }
}
