<?php

namespace App\Http\Controllers;

use App\Exceptions\BookingException;
use App\Http\Controllers\Concerns\HandlesRuleErrors;
use App\Models\Booking;
use App\Models\MenteeProfile;
use App\Models\MentorProfile;
use App\Models\PromoLot;
use App\Models\User;
use App\Models\WalletTransaction;
use App\Services\AuditLogger;
use App\Services\NotificationService;
use App\Services\PlatformConfigService;
use App\Services\RefreshTokenService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rules\Password;

class SuperAdminSettingsController extends Controller
{
    use HandlesRuleErrors;

    private const ADMIN_ROLES = ['admin_verifikator', 'admin_sengketa', 'admin_keuangan', 'super_admin'];

    public function __construct(
        private PlatformConfigService $configs,
        private AuditLogger $audit,
        private NotificationService $notify,
        private RefreshTokenService $refreshTokens,
    ) {
    }

    public function getConfig(): JsonResponse
    {
        return response()->json(['config' => $this->configs->current()]);
    }

    public function updateConfig(Request $request): JsonResponse
    {
        $data = $request->validate([
            'kurs_per_koin' => ['required', 'integer', 'between:100,100000'],
            'tarif_minimum' => ['required', 'integer', 'between:1,500'],
            'tarif_maksimum' => ['required', 'integer', 'gte:tarif_minimum', 'max:1000'],
            'commission_percent' => ['required', 'integer', 'between:0,50'],
            'full_refund_hours' => ['required', 'integer', 'between:1,168'],
            'mentor_violation_hours' => ['required', 'integer', 'between:1,48'],
            'sla_working_days' => ['required', 'integer', 'between:1,14'],
            'payout_min_coins' => ['sometimes', 'integer', 'between:10,5000'],
            'payout_fee_percent' => ['sometimes', 'integer', 'between:0,25'],
            'promo_bonus_days' => ['sometimes', 'integer', 'between:1,365'],
            'topup_expiry_hours' => ['sometimes', 'integer', 'between:1,168'],
            'match_weights' => ['required', 'array'],
            'match_weights.topik' => ['required', 'numeric', 'between:0,1'],
            'match_weights.jadwal' => ['required', 'numeric', 'between:0,1'],
            'match_weights.rating' => ['required', 'numeric', 'between:0,1'],
            'match_weights.tarif' => ['required', 'numeric', 'between:0,1'],
        ]);

        $sum = array_sum(array_map('floatval', $data['match_weights']));
        if (abs($sum - 1.0) > 0.001) {
            return response()->json([
                'message' => 'Total keempat bobot pencocokan harus berjumlah tepat 1,00.',
                'errors' => ['match_weights' => ['Total bobot harus tepat 1,00 (saat ini '.number_format($sum, 2).').']],
            ], 422);
        }

        $saved = $this->configs->saveSettings($data);
        $this->audit->record($request->user(), 'konfigurasi.ubah', 'platform_settings', null, $saved);

        return response()->json([
            'message' => 'Parameter sistem berhasil diperbarui.',
            'config' => $saved,
        ]);
    }

    public function listPackages(): JsonResponse
    {
        $this->configs->ensurePackagesSeeded();

        $rows = DB::table('topup_packages')
            ->orderBy('sort_order')
            ->orderBy('code')
            ->get()
            ->map(fn ($p) => [
                'code' => $p->code,
                'harga' => (int) $p->harga,
                'utama' => (int) $p->utama,
                'bonus' => (int) $p->bonus,
                'total_koin' => (int) $p->utama + (int) $p->bonus,
                'label' => $p->label,
                'active' => (bool) $p->active,
                'sort_order' => (int) $p->sort_order,
            ]);

        return response()->json(['packages' => $rows]);
    }

    public function storePackage(Request $request): JsonResponse
    {
        $this->configs->ensurePackagesSeeded();

        $data = $request->validate([
            'code' => ['required', 'string', 'max:20', 'regex:/^[A-Za-z0-9_-]+$/'],
            'harga' => ['required', 'integer', 'min:1000', 'max:100000000'],
            'utama' => ['required', 'integer', 'min:1', 'max:100000'],
            'bonus' => ['nullable', 'integer', 'min:0', 'max:50000'],
            'label' => ['nullable', 'string', 'max:40'],
        ]);

        $code = strtoupper(trim($data['code']));
        if (DB::table('topup_packages')->where('code', $code)->exists()) {
            return response()->json(['message' => 'Kode paket sudah digunakan.'], 422);
        }

        $maxOrder = (int) DB::table('topup_packages')->max('sort_order');
        $now = now();
        $row = [
            'code' => $code,
            'harga' => (int) $data['harga'],
            'utama' => (int) $data['utama'],
            'bonus' => (int) ($data['bonus'] ?? 0),
            'label' => ! empty($data['label']) ? trim($data['label']) : null,
            'active' => true,
            'sort_order' => $maxOrder + 1,
            'created_at' => $now,
            'updated_at' => $now,
        ];

        DB::table('topup_packages')->insert($row);
        $this->configs->applyOverrides(true);
        $this->audit->record($request->user(), 'paket_topup.tambah', 'topup_package', null, ['code' => $code] + $data);

        return response()->json(['message' => 'Paket top-up ditambahkan.', 'package' => $row], 201);
    }

    public function updatePackage(Request $request, string $code): JsonResponse
    {
        $this->configs->ensurePackagesSeeded();

        $pkg = DB::table('topup_packages')->where('code', strtoupper($code))->first();
        if (! $pkg) {
            return response()->json(['message' => 'Paket tidak ditemukan.'], 404);
        }

        $data = $request->validate([
            'harga' => ['required', 'integer', 'min:1000', 'max:100000000'],
            'utama' => ['required', 'integer', 'min:1', 'max:100000'],
            'bonus' => ['nullable', 'integer', 'min:0', 'max:50000'],
            'label' => ['nullable', 'string', 'max:40'],
        ]);

        DB::table('topup_packages')->where('code', $pkg->code)->update([
            'harga' => (int) $data['harga'],
            'utama' => (int) $data['utama'],
            'bonus' => (int) ($data['bonus'] ?? 0),
            'label' => ! empty($data['label']) ? trim($data['label']) : null,
            'updated_at' => now(),
        ]);

        $this->configs->applyOverrides(true);
        $this->audit->record($request->user(), 'paket_topup.ubah', 'topup_package', null, ['code' => $pkg->code] + $data);

        return response()->json(['message' => 'Paket top-up diperbarui.']);
    }

    public function togglePackage(Request $request, string $code): JsonResponse
    {
        $this->configs->ensurePackagesSeeded();

        $pkg = DB::table('topup_packages')->where('code', strtoupper($code))->first();
        if (! $pkg) {
            return response()->json(['message' => 'Paket tidak ditemukan.'], 404);
        }

        $next = ! (bool) $pkg->active;
        DB::table('topup_packages')->where('code', $pkg->code)->update(['active' => $next, 'updated_at' => now()]);
        $this->configs->applyOverrides(true);
        $this->audit->record($request->user(), 'paket_topup.status', 'topup_package', null, ['code' => $pkg->code, 'active' => $next]);

        return response()->json(['message' => $next ? 'Paket diaktifkan.' : 'Paket dinonaktifkan.', 'active' => $next]);
    }

    public function destroyPackage(Request $request, string $code): JsonResponse
    {
        $this->configs->ensurePackagesSeeded();

        $normalized = strtoupper($code);
        $pkg = DB::table('topup_packages')->where('code', $normalized)->first();
        if (! $pkg) {
            return response()->json(['message' => 'Paket tidak ditemukan.'], 404);
        }

        if (DB::table('topups')->where('package_id', $normalized)->exists()) {
            return response()->json([
                'message' => 'Paket sudah pernah dipakai dalam transaksi top-up, nonaktifkan saja jika tidak ingin dijual lagi.',
            ], 409);
        }

        DB::table('topup_packages')->where('code', $normalized)->delete();
        $this->configs->applyOverrides(true);
        $this->audit->record($request->user(), 'paket_topup.hapus', 'topup_package', null, ['code' => $normalized]);

        return response()->json(['message' => 'Paket top-up berhasil dihapus.']);
    }

    public function listAdmins(): JsonResponse
    {
        $admins = User::whereIn('role', self::ADMIN_ROLES)
            ->orderByRaw("CASE role WHEN 'super_admin' THEN 1 WHEN 'admin_verifikator' THEN 2 WHEN 'admin_sengketa' THEN 3 ELSE 4 END")
            ->orderBy('id')
            ->get(['id', 'name', 'email', 'role', 'account_status', 'created_at'])
            ->map(fn (User $u) => [
                'id' => (int) $u->id,
                'name' => $u->name,
                'email' => $u->email,
                'role' => $u->role,
                'account_status' => $u->account_status,
                'created_at' => $u->created_at?->utc()->toIso8601String(),
            ]);

        return response()->json(['admins' => $admins]);
    }

    public function storeAdmin(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'min:3', 'max:120'],
            'email' => ['required', 'email', 'max:150', 'unique:users,email'],
            'role' => ['required', 'in:'.implode(',', self::ADMIN_ROLES)],
            'password' => ['required', 'string', 'max:100', Password::min(8)->mixedCase()->numbers()],
        ], [
            'email.unique' => 'Email sudah terdaftar di sistem.',
        ]);

        $admin = User::create([
            'name' => trim($data['name']),
            'email' => strtolower(trim($data['email'])),
            'password' => $data['password'],
            'role' => $data['role'],
            'campus' => 'UMRAH',
            'account_status' => 'active',
            'email_verified_at' => now(),
        ]);

        $this->audit->record($request->user(), 'admin.tambah', 'user', (int) $admin->id, [
            'email' => $admin->email,
            'role' => $admin->role,
        ]);

        return response()->json([
            'message' => 'Akun admin baru berhasil dibuat.',
            'admin' => [
                'id' => (int) $admin->id,
                'name' => $admin->name,
                'email' => $admin->email,
                'role' => $admin->role,
                'account_status' => $admin->account_status,
            ],
        ], 201);
    }

    public function toggleAdmin(Request $request, int $id): JsonResponse
    {
        return $this->run(function () use ($request, $id) {
            return DB::transaction(function () use ($request, $id) {
                $target = User::whereIn('role', self::ADMIN_ROLES)->lockForUpdate()->find($id);
                if (! $target) {
                    throw new BookingException('Akun admin tidak ditemukan.', 404, 'tidak_ada');
                }

                if ((int) $target->id === (int) $request->user()->id) {
                    throw new BookingException('Tidak bisa menonaktifkan akunmu sendiri.', 403, 'diri_sendiri');
                }

                $nextStatus = $target->account_status === 'active' ? 'blocked' : 'active';
                if ($target->role === 'super_admin' && $nextStatus !== 'active') {
                    $activeSuperCount = User::where('role', 'super_admin')->where('account_status', 'active')->count();
                    if ($activeSuperCount <= 1) {
                        throw new BookingException('Harus ada minimal satu System Administrator yang aktif.', 409, 'super_admin_terakhir');
                    }
                }

                $from = $target->account_status;
                $target->account_status = $nextStatus;
                $target->save();

                if ($nextStatus !== 'active') {
                    $target->tokens()->delete();
                    $this->refreshTokens->revokeAllForUser((int) $target->id);
                }

                $this->audit->record($request->user(), 'admin.status', 'user', (int) $target->id, [
                    'role' => $target->role,
                    'from' => $from,
                    'to' => $nextStatus,
                ]);

                return response()->json([
                    'message' => $nextStatus === 'active' ? 'Akun admin diaktifkan kembali.' : 'Akun admin dinonaktifkan.',
                    'account_status' => $nextStatus,
                ]);
            });
        });
    }

    public function listCorrections(): JsonResponse
    {
        $rows = WalletTransaction::query()
            ->join('users', 'users.id', '=', 'wallet_transactions.user_id')
            ->whereIn('wallet_transactions.type', ['koreksi_tambah', 'koreksi_kurang'])
            ->orderByDesc('wallet_transactions.id')
            ->limit(25)
            ->get([
                'wallet_transactions.id',
                'wallet_transactions.user_id',
                'users.name as user_name',
                'users.email as user_email',
                'wallet_transactions.type',
                'wallet_transactions.balance_type',
                'wallet_transactions.amount',
                'wallet_transactions.balance_after',
                'wallet_transactions.note',
                'wallet_transactions.created_at',
            ]);

        return response()->json(['corrections' => $rows]);
    }

    public function storeCorrection(Request $request): JsonResponse
    {
        $data = $request->validate([
            'identifier' => ['required', 'string', 'max:120'],
            'booking_party' => ['nullable', 'in:mentee,mentor'],
            'balance_type' => ['required', 'in:utama,promo,redeemable'],
            'amount' => ['required', 'integer', 'not_in:0', 'between:-10000,10000'],
            'reason' => ['required', 'string', 'min:10', 'max:255'],
        ]);

        return $this->run(function () use ($request, $data) {
            return DB::transaction(function () use ($request, $data) {
                $raw = trim($data['identifier']);
                $refType = 'koreksi_manual';
                $refId = null;

                if (preg_match('/^#?(?:BK|bk)[-_]?(\d+)$/', $raw, $m)) {
                    $booking = Booking::find((int) $m[1]);
                    if (! $booking) {
                        throw new BookingException('Booking '.$raw.' tidak ditemukan.', 404, 'booking_tidak_ada');
                    }
                    $party = $data['booking_party'] ?? ($data['balance_type'] === 'redeemable' ? 'mentor' : 'mentee');
                    $user = User::lockForUpdate()->find($party === 'mentor' ? $booking->mentor_id : $booking->mentee_id);
                    $refType = 'booking';
                    $refId = (int) $booking->id;
                } elseif (ctype_digit($raw)) {
                    $user = User::lockForUpdate()->find((int) $raw);
                } else {
                    $user = User::lockForUpdate()->where('email', strtolower($raw))->first();
                }

                if (! $user || ! in_array($user->role, ['mentee', 'mentor'], true)) {
                    throw new BookingException('Akun mentee/mentor tidak ditemukan dari rujukan tersebut.', 404, 'user_tidak_ada');
                }

                $amount = (int) $data['amount'];
                $balanceType = $data['balance_type'];

                if ($balanceType === 'redeemable') {
                    $profile = MentorProfile::lockForUpdate()->find($user->id);
                    if (! $profile) {
                        throw new BookingException('Pengguna belum memiliki dompet Mentor untuk saldo pendapatan.', 422, 'bukan_mentor');
                    }
                    if ($profile->redeemable_balance + $amount < 0) {
                        throw new BookingException('Saldo pendapatan tidak mencukupi untuk dikurangi sebesar '.abs($amount).' koin.', 422, 'saldo_kurang');
                    }
                    $profile->redeemable_balance += $amount;
                    $profile->save();
                    $balanceAfter = (int) $profile->redeemable_balance + (int) $profile->non_redeemable_balance;
                } else {
                    $profile = MenteeProfile::lockForUpdate()->find($user->id);
                    if (! $profile) {
                        throw new BookingException('Pengguna belum memiliki profil dompet.', 422, 'dompet_tidak_ada');
                    }

                    if ($balanceType === 'utama') {
                        if ($profile->main_balance + $amount < 0) {
                            throw new BookingException('Saldo koin utama tidak mencukupi untuk pengurangan.', 422, 'saldo_kurang');
                        }
                        $profile->main_balance += $amount;
                    } else {
                        if ($profile->promo_balance + $amount < 0) {
                            throw new BookingException('Saldo koin promo tidak mencukupi untuk pengurangan.', 422, 'saldo_kurang');
                        }
                        $profile->promo_balance += $amount;
                        if ($amount > 0) {
                            PromoLot::create([
                                'user_id' => $user->id,
                                'source' => 'koreksi_admin',
                                'amount' => $amount,
                                'remaining' => $amount,
                                'expires_at' => now()->addDays((int) config('mentlify.promo_bonus_days', 90)),
                            ]);
                        } else {
                            $need = abs($amount);
                            $lots = PromoLot::where('user_id', $user->id)
                                ->where('remaining', '>', 0)
                                ->orderBy('expires_at')
                                ->lockForUpdate()
                                ->get();
                            foreach ($lots as $lot) {
                                if ($need <= 0) {
                                    break;
                                }
                                $take = min((int) $lot->remaining, $need);
                                $lot->remaining = (int) $lot->remaining - $take;
                                $lot->save();
                                $need -= $take;
                            }
                        }
                    }

                    $profile->save();
                    $balanceAfter = (int) $profile->main_balance + (int) $profile->promo_balance;
                }

                $txType = $amount > 0 ? 'koreksi_tambah' : 'koreksi_kurang';
                $tx = WalletTransaction::create([
                    'user_id' => $user->id,
                    'type' => $txType,
                    'balance_type' => $balanceType,
                    'amount' => $amount,
                    'balance_after' => $balanceAfter,
                    'reference_type' => $refType,
                    'reference_id' => $refId,
                    'note' => trim($data['reason']),
                ]);

                $this->audit->record($request->user(), 'dompet.koreksi', 'user', (int) $user->id, [
                    'transaction_id' => (int) $tx->id,
                    'balance_type' => $balanceType,
                    'amount' => $amount,
                    'reason' => trim($data['reason']),
                    'reference_type' => $refType,
                    'reference_id' => $refId,
                ]);

                $this->notify->send(
                    (int) $user->id,
                    'koreksi_saldo',
                    'Penyesuaian saldo koin',
                    ($amount > 0 ? '+' : '').$amount.' koin ('.$balanceType.'): '.trim($data['reason']),
                    ['transaction_id' => (int) $tx->id]
                );

                return response()->json([
                    'message' => 'Transaksi koreksi tercatat permanen pada buku besar.',
                    'correction' => [
                        'id' => (int) $tx->id,
                        'user_id' => (int) $user->id,
                        'user_name' => $user->name,
                        'balance_type' => $balanceType,
                        'amount' => $amount,
                        'balance_after' => $balanceAfter,
                        'note' => $tx->note,
                    ],
                ], 201);
            });
        });
    }
}
