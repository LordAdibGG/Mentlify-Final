<?php

namespace App\Services;

use App\Models\MenteeProfile;
use App\Models\PromoLot;
use App\Models\Topup;
use App\Models\WalletTransaction;
use Illuminate\Support\Facades\DB;

class WalletService
{

    public function expireLots(int $userId): void
    {
        DB::transaction(function () use ($userId) {
            $lots = PromoLot::where('user_id', $userId)
                ->where('remaining', '>', 0)
                ->where('expires_at', '<=', now())
                ->orderBy('expires_at')
                ->lockForUpdate()
                ->get();

            if ($lots->isEmpty()) {
                return;
            }

            $profile = MenteeProfile::lockForUpdate()->find($userId);

            if (! $profile) {
                return;
            }

            foreach ($lots as $lot) {
                $amount = $lot->remaining;

                $lot->remaining = 0;
                $lot->save();

                $profile->promo_balance = max(0, $profile->promo_balance - $amount);
                $profile->save();

                WalletTransaction::create([
                    'user_id' => $userId,
                    'type' => 'promo_kedaluwarsa',
                    'balance_type' => 'promo',
                    'amount' => -$amount,
                    'balance_after' => $profile->main_balance + $profile->promo_balance,
                    'reference_type' => 'promo_lot',
                    'reference_id' => $lot->id,
                    'note' => 'Koin promo kedaluwarsa',
                ]);
            }
        });
    }

    public function settleTopup(int $topupId, ?int $userId, bool $allowExpired = false, ?string $gatewayRef = null): string
    {
        return DB::transaction(function () use ($topupId, $userId, $allowExpired, $gatewayRef) {
            $topup = Topup::where('id', $topupId)
                ->when($userId !== null, fn ($q) => $q->where('user_id', $userId))
                ->lockForUpdate()
                ->first();

            if (! $topup) {
                return 'not_found';
            }

            if ($topup->status === 'success') {
                return 'already_paid';
            }

            $lapsed = $topup->expires_at->isPast() && ! $allowExpired;

            if (! in_array($topup->status, $allowExpired ? ['pending', 'expired'] : ['pending'], true) || $lapsed) {
                if ($topup->status === 'pending') {
                    $topup->status = 'expired';
                    $topup->save();
                }

                return 'expired';
            }

            $userId = $topup->user_id;
            $profile = MenteeProfile::lockForUpdate()->find($userId);

            if (! $profile) {
                return 'not_found';
            }

            $profile->main_balance += $topup->coins_main;
            $profile->save();

            WalletTransaction::create([
                'user_id' => $userId,
                'type' => 'top_up',
                'balance_type' => 'utama',
                'amount' => $topup->coins_main,
                'amount_idr' => $topup->amount_idr,
                'balance_after' => $profile->main_balance + $profile->promo_balance,
                'reference_type' => 'topup',
                'reference_id' => $topup->id,
                'note' => 'Top-up paket '.$topup->package_id,
            ]);

            if ($topup->coins_bonus > 0) {
                $lot = PromoLot::create([
                    'user_id' => $userId,
                    'source' => 'bonus_promo',
                    'amount' => $topup->coins_bonus,
                    'remaining' => $topup->coins_bonus,
                    'expires_at' => now()->addDays((int) config('mentlify.promo_bonus_days')),
                ]);

                $profile->promo_balance += $topup->coins_bonus;
                $profile->save();

                WalletTransaction::create([
                    'user_id' => $userId,
                    'type' => 'bonus_promo',
                    'balance_type' => 'promo',
                    'amount' => $topup->coins_bonus,
                    'balance_after' => $profile->main_balance + $profile->promo_balance,
                    'reference_type' => 'promo_lot',
                    'reference_id' => $lot->id,
                    'note' => 'Bonus paket '.$topup->package_id,
                ]);
            }

            $topup->status = 'success';
            $topup->paid_at = now();
            $topup->gateway_ref = $gatewayRef;
            $topup->save();

            return 'success';
        });
    }
}
