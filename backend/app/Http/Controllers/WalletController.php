<?php

namespace App\Http\Controllers;

use App\Models\Booking;
use App\Models\PromoLot;
use App\Models\Topup;
use App\Models\WalletTransaction;
use App\Services\AuditLogger;
use App\Services\MidtransService;
use App\Services\NotificationService;
use App\Services\WalletService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class WalletController extends Controller
{
    private const TYPES = [
        'top_up', 'bonus_promo', 'promo_kedaluwarsa', 'escrow_tahan',
        'escrow_kembali', 'pendapatan_sesi', 'payout_tahan', 'payout_berhasil', 'payout_kembali',
        'koreksi_tambah', 'koreksi_kurang',
    ];

    public function __construct(
        private WalletService $wallet,
        private MidtransService $midtrans,
        private AuditLogger $audit,
        private NotificationService $notify,
    ) {
    }

    public function packages(): JsonResponse
    {
        $packages = [];

        foreach (config('mentlify.packages') as $id => $p) {
            $packages[] = [
                'id' => $id,
                'harga' => $p['harga'],
                'utama' => $p['utama'],
                'bonus' => $p['bonus'],
                'total_koin' => $p['utama'] + $p['bonus'],
                'label' => $p['label'],
            ];
        }

        return response()->json([
            'kurs_per_koin' => config('mentlify.kurs_per_koin'),
            'packages' => $packages,
        ]);
    }

    public function show(Request $request): JsonResponse
    {
        $user = $request->user();
        $kurs = (int) config('mentlify.kurs_per_koin');

        $asMentee = $user->role === 'mentee' || $request->query('mode') === 'mentee';

        if ($user->role === 'mentor' && ! $asMentee) {
            $p = $user->mentorProfile;

            return response()->json([
                'role' => 'mentor',
                'kurs_per_koin' => $kurs,
                'redeemable' => $p->redeemable_balance,
                'non_redeemable' => $p->non_redeemable_balance,
                'held_payout' => $p->held_payout_balance,
                'redeemable_rupiah' => $p->redeemable_balance * $kurs,
                'has_mentee_wallet' => $user->menteeProfile()->exists(),
            ]);
        }

        $p = $user->menteeProfile()->first();

        if (! $p) {
            return response()->json(['message' => 'Dompet mentee belum tersedia untuk akun ini.'], 404);
        }

        $this->wallet->expireLots($user->id);
        $p = $user->menteeProfile()->first();

        $lots = PromoLot::where('user_id', $user->id)
            ->where('remaining', '>', 0)
            ->orderBy('expires_at')
            ->get()
            ->map(fn ($lot) => [
                'id' => $lot->id,
                'source' => $lot->source,
                'remaining' => $lot->remaining,
                'expires_at' => $lot->expires_at,
                'days_left' => max(0, (int) ceil(now()->floatDiffInDays($lot->expires_at, false))),
            ]);

        $held = (int) DB::table('bookings')
            ->where('mentee_id', $user->id)
            ->whereIn('status', Booking::ACTIVE)
            ->selectRaw('COALESCE(SUM(escrow_main + escrow_promo), 0) AS total')
            ->value('total');

        return response()->json([
            'role' => 'mentee',
            'kurs_per_koin' => $kurs,
            'total' => $p->main_balance + $p->promo_balance,
            'main' => $p->main_balance,
            'promo' => $p->promo_balance,
            'held' => $held,
            'promo_lots' => $lots,
        ]);
    }

    public function transactions(Request $request): JsonResponse
    {
        $data = $request->validate([
            'type' => ['nullable', 'in:'.implode(',', self::TYPES)],
        ]);

        $query = WalletTransaction::where('user_id', $request->user()->id)
            ->orderByDesc('id');

        if (! empty($data['type'])) {
            $query->where('type', $data['type']);
        }

        return response()->json($query->paginate(20));
    }

    public function topups(Request $request): JsonResponse
    {
        $rows = Topup::where('user_id', $request->user()->id)
            ->orderByDesc('id')
            ->paginate(20);

        $rows->getCollection()->transform(fn ($t) => $this->topupPayload($t));

        return response()->json($rows);
    }

    public function createTopup(Request $request): JsonResponse
    {
        $data = $request->validate([
            'package_id' => ['required', 'in:'.implode(',', array_keys(config('mentlify.packages')))],
        ], [
            'package_id.in' => 'Paket tidak dikenal.',
        ]);

        if (! $request->user()->menteeProfile()->exists()) {
            return response()->json(['message' => 'Akun ini belum punya dompet mentee.'], 403);
        }

        $p = config('mentlify.packages')[$data['package_id']];

        $topup = Topup::create([
            'user_id' => $request->user()->id,
            'package_id' => $data['package_id'],
            'amount_idr' => $p['harga'],
            'coins_main' => $p['utama'],
            'coins_bonus' => $p['bonus'],
            'status' => 'pending',
            'expires_at' => now()->addHours((int) config('mentlify.topup_expiry_hours')),
        ]);

        $topup->order_no = sprintf('ORD-%d-%04d', now()->year, $topup->id);

        if ($this->midtrans->isEnabled()) {
            $snap = $this->midtrans->createSnapTransaction($topup, $request->user());
            if ($snap) {
                $topup->payment_provider = 'midtrans';
                $topup->snap_token = $snap['snap_token'];
                $topup->payment_url = $snap['payment_url'];
            }
        }

        $topup->save();

        return response()->json([
            'message' => 'Invoice dibuat. Selesaikan pembayaran sebelum waktu habis.',
            'topup' => $this->topupPayload($topup),
        ], 201);
    }

    public function showTopup(Request $request, int $id): JsonResponse
    {
        $topup = Topup::where('id', $id)->where('user_id', $request->user()->id)->first();

        if (! $topup) {
            return response()->json(['message' => 'Invoice tidak ditemukan.'], 404);
        }

        if ($topup->status === 'pending' && $topup->payment_provider === 'midtrans' && $this->midtrans->isEnabled()) {
            $remote = $this->midtrans->fetchTransactionStatus((string) $topup->order_no);
            if ($remote) {
                $txStatus = strtolower((string) ($remote['transaction_status'] ?? ''));
                $fraud = strtolower((string) ($remote['fraud_status'] ?? 'accept'));
                $expectedGross = number_format((int) $topup->amount_idr, 2, '.', '');
                $rawGross = (string) ($remote['gross_amount'] ?? '');
                $incomingGross = is_numeric($rawGross) ? number_format((float) $rawGross, 2, '.', '') : '';
                $isPaid = $txStatus === 'settlement' || ($txStatus === 'capture' && $fraud === 'accept');
                $isFailed = in_array($txStatus, ['expire', 'cancel', 'deny'], true) || ($txStatus === 'capture' && $fraud === 'deny');

                if ($isPaid && $incomingGross === $expectedGross) {
                    $ref = (string) ($remote['transaction_id'] ?? $topup->order_no);
                    $settled = $this->wallet->settleTopup($topup->id, (int) $topup->user_id, true, $ref);
                    if ($settled === 'success') {
                        $this->audit->record($request->user(), 'topup.dibayar', 'topup', $topup->id, [
                            'order_no' => $topup->order_no,
                            'amount_idr' => $topup->amount_idr,
                            'provider' => 'midtrans_status_sync',
                            'transaction_id' => $ref,
                        ]);
                        $this->notify->send(
                            (int) $topup->user_id,
                            'topup_berhasil',
                            'Top-up koin berhasil',
                            'Pembayaran paket '.$topup->package_id.' terverifikasi. Koin telah ditambahkan ke dompetmu.',
                            ['topup_id' => (int) $topup->id]
                        );
                    }
                    $topup->refresh();
                } elseif ($isFailed) {
                    $topup->status = 'expired';
                    $topup->save();
                }
            }
        }

        if ($topup->status === 'pending' && $topup->expires_at->isPast()) {
            $topup->status = 'expired';
            $topup->save();
        }

        return response()->json(['topup' => $this->topupPayload($topup)]);
    }

    public function simulatePay(Request $request, int $id): JsonResponse
    {
        abort_unless((app()->isLocal() || app()->runningUnitTests()) && ! $this->midtrans->isEnabled(), 404);

        $result = $this->wallet->settleTopup($id, $request->user()->id);

        return match ($result) {
            'success' => response()->json([
                'message' => 'Pembayaran berhasil. Koin sudah masuk ke dompet.',
                'topup' => $this->topupPayload(Topup::find($id)),
            ]),
            'already_paid' => response()->json(['message' => 'Invoice ini sudah dibayar.'], 409),
            'expired' => response()->json(['message' => 'Waktu pembayaran habis. Buat pesanan baru.'], 410),
            default => response()->json(['message' => 'Invoice tidak ditemukan.'], 404),
        };
    }

    private function topupPayload(Topup $t): array
    {
        return [
            'id' => $t->id,
            'order_no' => $t->order_no,
            'package_id' => $t->package_id,
            'amount_idr' => $t->amount_idr,
            'coins_main' => $t->coins_main,
            'coins_bonus' => $t->coins_bonus,
            'total_coins' => $t->coins_main + $t->coins_bonus,
            'status' => $t->status,
            'payment_provider' => $t->payment_provider,
            'snap_token' => $t->snap_token,
            'payment_url' => $t->payment_url,
            'can_simulate_pay' => app()->isLocal() && ! $this->midtrans->isEnabled(),
            'expires_at' => $t->expires_at,
            'seconds_left' => $t->status === 'pending' ? max(0, (int) now()->diffInSeconds($t->expires_at, false)) : 0,
            'paid_at' => $t->paid_at,
        ];
    }
}
