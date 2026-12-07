<?php

namespace App\Http\Controllers;

use App\Models\EmailVerification;
use App\Models\User;
use App\Services\RefreshTokenService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;

class AuthController extends Controller
{
    private const MAX_FAILED_LOGINS = 5;
    private const LOCK_MINUTES = 15;
    private const TOKEN_LIFETIME_MINUTES = RefreshTokenService::ACCESS_TOKEN_MINUTES;

    public function __construct(private RefreshTokenService $refreshTokens)
    {
    }

    public function register(Request $request): JsonResponse
    {
        @set_time_limit(90);

        $rules = [
            'name' => ['required', 'string', 'max:255'],
            'mentor_type' => ['nullable', 'in:mahasiswa,alumni'],
            'email' => [
                'required', 'email', 'max:255', 'unique:users,email',
                function ($attribute, $value, $fail) use ($request) {
                    $isAlumniMentor = $request->input('role') === 'mentor'
                        && $request->input('mentor_type') === 'alumni';

                    if ($isAlumniMentor) {
                        return;
                    }

                    $domain = strtolower(substr(strrchr((string) $value, '@'), 1));
                    foreach ((array) config('mentlify.allowed_email_domains') as $allowed) {
                        if ($domain === $allowed || str_ends_with($domain, '.'.$allowed)) {
                            return;
                        }
                    }
                    $fail('Wajib memakai e-mail kampus UMRAH (@umrah.ac.id) kecuali pendaftaran Mentor Alumni.');
                },
            ],
            'password' => ['required', 'confirmed', Password::min(8)->mixedCase()->numbers()],
            'campus' => ['required', 'string', 'max:255'],
            'prodi' => ['nullable', 'string', 'max:120'],
            'role' => ['required', 'in:mentee,mentor'],
        ];

        $request->merge(['email' => strtolower(trim((string) $request->input('email', '')))]);

        $data = $request->validate($rules, [
            'email.unique' => 'E-mail sudah terdaftar.',
        ]);

        $user = DB::transaction(function () use ($data) {
            $user = User::create([
                'name' => $data['name'],
                'email' => $data['email'],
                'password' => $data['password'],
                'campus' => $data['campus'],
                'prodi' => isset($data['prodi']) && trim((string) $data['prodi']) !== '' ? trim((string) $data['prodi']) : null,
                'role' => $data['role'],

                'account_status' => 'pending',
            ]);

            if ($data['role'] === 'mentor') {
                $user->mentorProfile()->create([
                    'mentor_type' => $data['mentor_type'] ?? 'mahasiswa',
                ]);
            } else {
                $user->menteeProfile()->create();
            }

            return $user;
        });

      try {
    $verifyUrl = EmailVerification::sendTo($user);
} catch (\Throwable $e) {
    report($e);
    $verifyUrl = null;
}

        $isAlumni = ($data['role'] === 'mentor' && ($data['mentor_type'] ?? 'mahasiswa') === 'alumni');

        $exposeDevUrl = app()->runningUnitTests() || (app()->isLocal() && config('mail.default') === 'log');

        return response()->json([
            'message' => $isAlumni
                ? 'Registrasi berhasil. Cek e-mail Anda untuk verifikasi akun.'
                : 'Registrasi berhasil. Cek e-mail kampusmu untuk verifikasi.',
            'user' => $this->userPayload($user),

            'dev_verification_url' => $exposeDevUrl ? $verifyUrl : null,
        ], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $email = strtolower(trim($data['email']));
        $user = User::where('email', $email)->first();

        if ($user && $user->locked_until && $user->locked_until->isFuture()) {
            return $this->lockedResponse($user);
        }

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            if ($user) {
                $lockedUser = DB::transaction(function () use ($user) {
                    $locked = User::lockForUpdate()->find($user->id);
                    if (! $locked) {
                        return null;
                    }
                    if ($locked->locked_until && $locked->locked_until->isFuture()) {
                        return $locked;
                    }
                    $locked->failed_login_count = (int) $locked->failed_login_count + 1;
                    if ($locked->failed_login_count >= self::MAX_FAILED_LOGINS) {
                        $locked->locked_until = now()->addMinutes(self::LOCK_MINUTES);
                        $locked->failed_login_count = 0;
                    }
                    $locked->save();

                    return $locked;
                });

                if ($lockedUser && $lockedUser->locked_until && $lockedUser->locked_until->isFuture()) {
                    return $this->lockedResponse($lockedUser);
                }
            }

            return response()->json(['message' => 'E-mail atau kata sandi salah.'], 401);
        }

        $isRegularUser = in_array($user->role, ['mentee', 'mentor'], true);
        $statusAllowed = $user->account_status === 'active' || ($user->account_status === 'suspended' && $isRegularUser);
        if (! $statusAllowed) {
            $messages = [
                'pending' => 'Akun belum diaktifkan. Verifikasi e-mail kamu dulu.',
                'blocked' => 'Akun diblokir.',
                'suspended' => 'Akun admin dinonaktifkan.',
                'deleted' => 'Akun sudah dihapus.',
            ];

            return response()->json([
                'message' => $messages[$user->account_status] ?? 'Akun tidak dapat digunakan.',
            ], 403);
        }

        $user->failed_login_count = 0;
        $user->locked_until = null;
        $user->save();

        $token = $user->createToken(
            'mentlify',
            ['*'],
            now()->addMinutes(self::TOKEN_LIFETIME_MINUTES)
        )->plainTextToken;

        $refresh = $this->refreshTokens->issue($user);

        return response()->json([
            'message' => $user->account_status === 'suspended'
                ? 'Login berhasil dalam mode baca (akun sedang ditangguhkan).'
                : 'Login berhasil.',
            'token' => $token,
            'refresh_token' => $refresh['refresh_token'],
            'expires_in' => self::TOKEN_LIFETIME_MINUTES * 60,
            'user' => $this->userPayload($user),
            'read_only' => $user->account_status === 'suspended',
        ]);
    }

    public function refresh(Request $request): JsonResponse
    {
        $data = $request->validate([
            'refresh_token' => ['required', 'string', 'min:32', 'max:256'],
        ]);

        $result = $this->refreshTokens->rotate($data['refresh_token']);

        if (! $result['ok']) {
            return response()->json([
                'message' => $result['message'],
                'code' => $result['code'],
            ], $result['status']);
        }

        /** @var User $user */
        $user = $result['user'];

        return response()->json([
            'message' => 'Token berhasil diperbarui.',
            'token' => $result['token'],
            'refresh_token' => $result['refresh_token'],
            'expires_in' => $result['expires_in'],
            'user' => $this->userPayload($user),
            'read_only' => $user->account_status === 'suspended',
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user();
        $requestedMode = (string) $request->query('mode', '');

        if ($user->role === 'mentor' && $requestedMode === 'mentee') {
            $profile = $user->menteeProfile?->load('topics');
        } else {
            $profile = match ($user->role) {
                'mentor' => $user->mentorProfile?->load('topics'),
                'mentee' => $user->menteeProfile?->load('topics'),
                default => null,
            };
        }

        $minRate = max(1, (int) config('mentlify.tarif_minimum', 5));

        return response()->json([
            'user' => $this->userPayload($user),
            'profile' => $profile,
            'mentor_verification_status' => $user->mentorProfile?->verification_status,
            'read_only' => $user->account_status === 'suspended',
            'rate_limits' => [
                'min' => $minRate,
                'max' => max($minRate, (int) config('mentlify.tarif_maksimum', 100)),
            ],
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $user = $request->user();
        $user->currentAccessToken()?->delete();

        $refreshToken = trim((string) $request->input('refresh_token', ''));
        if ($refreshToken !== '') {
            $this->refreshTokens->revokeByToken($refreshToken, (int) $user->id);
        } else {
            $this->refreshTokens->revokeAllForUser((int) $user->id);
        }

        return response()->json(['message' => 'Logout berhasil.']);
    }

    private function userPayload(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'campus' => $user->campus,
            'prodi' => $user->prodi,
            'avatar_id' => $user->avatar_id,
            'account_status' => $user->account_status,
        ];
    }

    private function lockedResponse(User $user): JsonResponse
    {
        return response()->json([
            'message' => 'Akun terkunci sementara karena terlalu banyak percobaan login. Coba lagi nanti.',
            'locked_until' => $user->locked_until,
        ], 423);
    }
}
