<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\HandlesRuleErrors;
use App\Services\AccountService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AccountController extends Controller
{
    use HandlesRuleErrors;

    public function __construct(private AccountService $accounts)
    {
    }

    public function destroy(Request $request): JsonResponse
    {
        $data = $request->validate([
            'password' => ['required', 'string'],
            'acknowledge_balance_loss' => ['nullable', 'boolean'],
        ]);

        return $this->run(function () use ($request, $data) {
            $this->accounts->deleteOwn($request->user(), $data['password'], (bool) ($data['acknowledge_balance_loss'] ?? false));

            return response()->json(['message' => 'Akunmu sudah dihapus.']);
        });
    }
}
