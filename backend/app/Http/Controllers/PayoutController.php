<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\HandlesRuleErrors;
use App\Services\PayoutService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class PayoutController extends Controller
{
    use HandlesRuleErrors;

    public function __construct(private PayoutService $payouts)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $m = DB::table('mentor_profiles')->where('user_id', $request->user()->id)->first();
        $page = DB::table('payouts')->where('mentor_id', $request->user()->id)->orderByDesc('id')->paginate(20);
        $cfg = config('mentlify.payout');

        return response()->json([
            'balance' => [
                'redeemable' => (int) ($m->redeemable_balance ?? 0),
                'non_redeemable' => (int) ($m->non_redeemable_balance ?? 0),
                'held_payout' => (int) ($m->held_payout_balance ?? 0),
            ],
            'rules' => [
                'min_coins' => (int) $cfg['min_coins'],
                'fee_percent' => (int) $cfg['fee_percent'],
                'idr_per_coin' => (int) config('mentlify.kurs_per_koin'),
            ],
            'data' => collect($page->items())->map(fn ($p) => $this->payouts->present($p))->values(),
            'meta' => $this->pageMeta($page),
        ]);
    }

    public function bankAccount(Request $request): JsonResponse
    {
        return response()->json($this->payouts->getBankAccount($request->user()));
    }

    public function saveBankAccount(Request $request): JsonResponse
    {
        $data = $request->validate([
            'account_type' => ['sometimes', 'string', 'in:bank,ewallet'],
            'bank_name' => ['required', 'string', 'max:60'],
            'account_name' => ['required', 'string', 'max:100'],
            'account_number' => ['required', 'regex:/^[0-9]{5,30}$/'],
        ], [
            'account_number.regex' => 'Nomor rekening harus berupa angka 5 sampai 30 digit.',
        ]);

        return $this->run(function () use ($request, $data) {
            $result = $this->payouts->saveBankAccount(
                $request->user(),
                $data['account_type'] ?? 'bank',
                trim($data['bank_name']),
                trim($data['account_name']),
                trim($data['account_number'])
            );

            return response()->json([
                'message' => 'Rekening tujuan payout berhasil disimpan secara terenkripsi.',
                'bank_account' => $result['bank_account'],
                'has_active_payout' => $result['has_active_payout'],
            ]);
        });
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'coins' => ['required', 'integer', 'min:1'],
            'bank_name' => ['nullable', 'required_with:account_number,account_name', 'string', 'max:60'],
            'account_name' => ['nullable', 'required_with:bank_name,account_number', 'string', 'max:100'],
            'account_number' => ['nullable', 'required_with:bank_name,account_name', 'regex:/^[0-9]{5,30}$/'],
        ], [
            'account_number.regex' => 'Nomor rekening harus berupa angka 5 sampai 30 digit.',
        ]);

        return $this->run(function () use ($request, $data) {
            $p = $this->payouts->request(
                $request->user(),
                (int) $data['coins'],
                $data['bank_name'] ?? null,
                $data['account_name'] ?? null,
                $data['account_number'] ?? null
            );

            return response()->json([
                'message' => 'Payout diajukan. Koin ditahan sampai Finance Admin memprosesnya.',
                'payout' => $this->payouts->present($p),
            ], 201);
        });
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $p = DB::table('payouts')->where('mentor_id', $request->user()->id)->find($id);

        if (! $p) {
            return response()->json(['message' => 'Payout tidak ditemukan.'], 404);
        }

        return response()->json(['payout' => $this->payouts->present($p)]);
    }
}
