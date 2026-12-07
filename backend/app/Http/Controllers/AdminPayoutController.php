<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\HandlesRuleErrors;
use App\Services\PayoutService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AdminPayoutController extends Controller
{
    use HandlesRuleErrors;

    public function __construct(private PayoutService $payouts)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['status' => ['nullable', 'in:menunggu,dibayar,ditolak']]);

        $q = DB::table('payouts')
            ->orderByRaw("CASE WHEN status = 'menunggu' THEN 0 ELSE 1 END")
            ->orderBy('id');

        if (! empty($data['status'])) {
            $q->where('status', $data['status']);
        }

        $page = $q->paginate(20);
        $items = collect($page->items());
        $mentorIds = $items->pluck('mentor_id')->unique();
        $bankIds = $items->pluck('bank_account_id')->filter()->unique();
        $names = DB::table('users')->whereIn('id', $mentorIds)->pluck('name', 'id');
        $bankVerifiedById = $bankIds->isEmpty()
            ? collect()
            : DB::table('mentor_bank_accounts')->whereIn('id', $bankIds)->pluck('is_verified', 'id');
        $bankVerifiedByMentor = $mentorIds->isEmpty()
            ? collect()
            : DB::table('mentor_bank_accounts')->whereIn('mentor_id', $mentorIds)->pluck('is_verified', 'mentor_id');

        return response()->json([
            'data' => $items->map(function ($p) use ($names, $bankVerifiedById, $bankVerifiedByMentor) {
                $verified = ! empty($p->bank_account_id)
                    ? (bool) ($bankVerifiedById[$p->bank_account_id] ?? false)
                    : (bool) ($bankVerifiedByMentor[$p->mentor_id] ?? false);

                return $this->payouts->present($p) + [
                    'mentor_name' => $names[$p->mentor_id] ?? null,
                    'bank_verified' => $verified,
                ];
            })->values(),
            'meta' => $this->pageMeta($page),
        ]);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $p = DB::table('payouts')->find($id);

        if (! $p) {
            return response()->json(['message' => 'Payout tidak ditemukan.'], 404);
        }

        $canReveal = $request->user()?->role === 'admin_keuangan';
        if ($canReveal) {
            $this->payouts->recordAccountAccess($request->user(), $p);
        }

        $bankVerified = ! empty($p->bank_account_id)
            ? (bool) DB::table('mentor_bank_accounts')->where('id', $p->bank_account_id)->value('is_verified')
            : (bool) DB::table('mentor_bank_accounts')->where('mentor_id', $p->mentor_id)->value('is_verified');

        return response()->json([
            'payout' => $this->payouts->present($p, true, $canReveal) + [
                'mentor_name' => DB::table('users')->where('id', $p->mentor_id)->value('name'),
                'bank_verified' => $bankVerified,
                'account_decrypted' => $canReveal,
            ],
        ]);
    }

    public function pay(Request $request, int $id): JsonResponse
    {
        $data = $request->validate(['transfer_ref' => ['required', 'string', 'max:100']]);

        return $this->run(fn () => response()->json([
            'message' => 'Payout ditandai sudah ditransfer.',
            'payout' => $this->payouts->present($this->payouts->pay($request->user(), $id, $data['transfer_ref'])),
        ]));
    }

    public function reject(Request $request, int $id): JsonResponse
    {
        $data = $request->validate(['note' => ['required', 'string', 'min:5', 'max:500']]);

        return $this->run(fn () => response()->json([
            'message' => 'Payout ditolak dan koin dikembalikan ke mentor.',
            'payout' => $this->payouts->present($this->payouts->reject($request->user(), $id, $data['note'])),
        ]));
    }

    public function summary(): JsonResponse
    {
        $kurs = (int) config('mentlify.kurs_per_koin');

        $commission = DB::table('bookings')
            ->selectRaw('COALESCE(SUM(commission_main), 0) AS main, COALESCE(SUM(commission_promo), 0) AS promo')->first();

        $forfeit = DB::table('bookings')->where('status', 'dibatalkan_mentee')
            ->selectRaw('COALESCE(SUM(escrow_main - COALESCE(refunded_main, 0)), 0) AS main, COALESCE(SUM(escrow_promo - COALESCE(refunded_promo, 0)), 0) AS promo')->first();

        $paid = DB::table('payouts')->where('status', 'dibayar')
            ->selectRaw('COUNT(*) AS n, COALESCE(SUM(coins), 0) AS coins, COALESCE(SUM(fee_idr), 0) AS fee_idr, COALESCE(SUM(net_idr), 0) AS net_idr')->first();

        $pending = DB::table('payouts')->where('status', 'menunggu')
            ->selectRaw('COUNT(*) AS n, COALESCE(SUM(coins), 0) AS coins, COALESCE(SUM(net_idr), 0) AS net_idr')->first();

        return response()->json([
            'idr_per_coin' => $kurs,
            'session_commission' => [
                'main_coins' => (int) $commission->main,
                'promo_coins' => (int) $commission->promo,
                'main_idr' => (int) $commission->main * $kurs,
            ],
            'cancellation_forfeit' => [
                'main_coins' => (int) $forfeit->main,
                'promo_coins' => (int) $forfeit->promo,
                'main_idr' => (int) $forfeit->main * $kurs,
            ],
            'payout_fee' => ['paid_count' => (int) $paid->n, 'fee_idr' => (int) $paid->fee_idr],
            'payouts_paid' => ['count' => (int) $paid->n, 'coins' => (int) $paid->coins, 'net_idr' => (int) $paid->net_idr],
            'payouts_pending' => ['count' => (int) $pending->n, 'coins' => (int) $pending->coins, 'net_idr' => (int) $pending->net_idr],
        ]);
    }
}
