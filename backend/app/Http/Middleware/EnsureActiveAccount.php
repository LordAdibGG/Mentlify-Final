<?php

namespace App\Http\Middleware;

use App\Services\RefreshTokenService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureActiveAccount
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if (! $user) {
            return $next($request);
        }

        $status = (string) $user->account_status;
        $isRegularUser = in_array($user->role, ['mentee', 'mentor'], true);

        if ($status !== 'active' && ! ($status === 'suspended' && $isRegularUser)) {
            $user->currentAccessToken()?->delete();
            app(RefreshTokenService::class)->revokeAllForUser((int) $user->id);

            return response()->json([
                'message' => 'Akun tidak aktif atau diblokir.',
                'code' => 'akun_tidak_aktif',
            ], 403);
        }

        if ($status === 'suspended') {
            $isReadMethod = in_array($request->method(), ['GET', 'HEAD', 'OPTIONS'], true);
            $isAllowedPost = $request->is('api/logout') || $request->is('api/files/signed-url');

            if (! $isReadMethod && ! $isAllowedPost) {
                return response()->json([
                    'message' => 'Akun sedang ditangguhkan (hanya mode baca). Transaksi dan perubahan data dinonaktifkan sementara.',
                    'code' => 'akun_ditangguhkan',
                ], 403);
            }
        }

        return $next($request);
    }
}
