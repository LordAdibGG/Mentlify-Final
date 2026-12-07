<?php

namespace App\Services;

use App\Exceptions\BookingException;
use App\Models\Booking;
use App\Models\BookingCoinAllocation;
use App\Models\MenteeProfile;
use App\Models\PromoLot;
use App\Models\WalletTransaction;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class EscrowService
{

    public function activePromo(int $userId): int
    {
        return (int) PromoLot::where('user_id', $userId)
            ->where('remaining', '>', 0)
            ->where('expires_at', '>', now())
            ->sum('remaining');
    }

    public function hold(Booking $b, MenteeProfile $profile): void
    {
        $price = (int) $b->price;

        $lots = PromoLot::where('user_id', $profile->user_id)
            ->where('remaining', '>', 0)
            ->where('expires_at', '>', now())
            ->orderBy('expires_at')
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        $need = $price;
        $allocations = [];

        foreach ($lots as $lot) {
            if ($need <= 0) {
                break;
            }

            $take = min($lot->remaining, $need);
            $lot->remaining -= $take;
            $lot->save();

            $allocations[] = ['lot_id' => $lot->id, 'amount' => $take];
            $need -= $take;
        }

        $fromPromo = $price - $need;
        $fromMain = $need;

        if ($fromMain > (int) $profile->main_balance) {
            throw new BookingException('Saldo koin tidak mencukupi. Sebagian koin promo mungkin baru saja kedaluwarsa.', 422, 'saldo_kurang');
        }

        $profile->promo_balance = max(0, $profile->promo_balance - $fromPromo);
        $profile->main_balance -= $fromMain;
        $profile->save();

        if ($fromPromo > 0) {
            $this->tx($profile, 'escrow_tahan', 'promo', -$fromPromo, $b, 'Escrow sesi (promo)');
        }

        if ($fromMain > 0) {
            $this->tx($profile, 'escrow_tahan', 'utama', -$fromMain, $b, 'Escrow sesi');
        }

        $b->escrow_promo = $fromPromo;
        $b->escrow_main = $fromMain;
        $b->promo_allocations = $allocations;
        $b->save();

        if (Schema::hasTable('booking_coin_allocations')) {
            $now = now();
            $rows = [];

            foreach ($allocations as $alloc) {
                $rows[] = [
                    'booking_id' => $b->id,
                    'promo_lot_id' => $alloc['lot_id'],
                    'coin_type' => 'promo',
                    'allocated_amount' => (int) $alloc['amount'],
                    'refunded_amount' => 0,
                    'created_at' => $now,
                    'updated_at' => $now,
                ];
            }

            if ($fromMain > 0) {
                $rows[] = [
                    'booking_id' => $b->id,
                    'promo_lot_id' => null,
                    'coin_type' => 'utama',
                    'allocated_amount' => $fromMain,
                    'refunded_amount' => 0,
                    'created_at' => $now,
                    'updated_at' => $now,
                ];
            }

            if ($rows !== []) {
                DB::table('booking_coin_allocations')->insert($rows);
            }
        }
    }

    public function refund(Booking $b, int $percent = 100): array
    {
        $u = (int) $b->escrow_main;
        $p = (int) $b->escrow_promo;
        $total = $u + $p;

        if ($percent >= 100) {
            $mainBack = $u;
            $promoBack = $p;
        } elseif ($percent <= 0 || $total <= 0) {
            $mainBack = 0;
            $promoBack = 0;
        } else {
            // Pembulatan ke atas dari total escrow; kembalikan Koin Utama terlebih dahulu (SRS 5.4).
            $r = intdiv($total * $percent + 99, 100);
            $mainBack = min($u, $r);
            $promoBack = min($p, $r - $mainBack);
        }

        $profile = MenteeProfile::lockForUpdate()->find($b->mentee_id);

        if (! $profile) {
            return ['main' => 0, 'promo' => 0];
        }

        $hasAllocTable = Schema::hasTable('booking_coin_allocations');

        if ($mainBack > 0) {
            $profile->main_balance += $mainBack;
            $profile->save();
            $this->tx($profile, 'escrow_kembali', 'utama', $mainBack, $b, 'Refund sesi');

            if ($hasAllocTable) {
                $mainLeft = $mainBack;
                $mainRows = BookingCoinAllocation::where('booking_id', $b->id)
                    ->where('coin_type', 'utama')
                    ->orderBy('id')
                    ->lockForUpdate()
                    ->get();

                foreach ($mainRows as $row) {
                    if ($mainLeft <= 0) {
                        break;
                    }
                    $available = max(0, (int) $row->allocated_amount - (int) $row->refunded_amount);
                    $give = min($mainLeft, $available);
                    if ($give <= 0) {
                        continue;
                    }
                    $row->refunded_amount = (int) $row->refunded_amount + $give;
                    $row->save();
                    $mainLeft -= $give;
                }
            }
        }

        if ($promoBack > 0) {
            $left = $promoBack;
            $graceDays = (int) config('mentlify.session.refund_lot_days', 7);

            $promoRows = $hasAllocTable
                ? BookingCoinAllocation::where('booking_id', $b->id)
                    ->where('coin_type', 'promo')
                    ->orderBy('id')
                    ->lockForUpdate()
                    ->get()
                : collect();

            if ($promoRows->isNotEmpty()) {
                foreach ($promoRows as $row) {
                    if ($left <= 0) {
                        break;
                    }

                    $available = max(0, (int) $row->allocated_amount - (int) $row->refunded_amount);
                    $give = min($left, $available);
                    if ($give <= 0) {
                        continue;
                    }

                    $lot = $row->promo_lot_id ? PromoLot::lockForUpdate()->find($row->promo_lot_id) : null;

                    if ($lot && $lot->expires_at->isFuture()) {
                        $lot->remaining += $give;
                        $lot->save();
                    } else {
                        PromoLot::create([
                            'user_id' => $b->mentee_id,
                            'source' => 'refund',
                            'amount' => $give,
                            'remaining' => $give,
                            'expires_at' => now()->addDays($graceDays),
                        ]);
                    }

                    $row->refunded_amount = (int) $row->refunded_amount + $give;
                    $row->save();
                    $left -= $give;
                }
            } else {
                foreach ($b->promo_allocations ?? [] as $alloc) {
                    if ($left <= 0) {
                        break;
                    }

                    $give = min($left, (int) $alloc['amount']);
                    $lot = PromoLot::lockForUpdate()->find($alloc['lot_id']);

                    if ($lot && $lot->expires_at->isFuture()) {
                        $lot->remaining += $give;
                        $lot->save();
                    } else {
                        PromoLot::create([
                            'user_id' => $b->mentee_id,
                            'source' => 'refund',
                            'amount' => $give,
                            'remaining' => $give,
                            'expires_at' => now()->addDays($graceDays),
                        ]);
                    }

                    $left -= $give;
                }
            }

            if ($left > 0) {
                PromoLot::create([
                    'user_id' => $b->mentee_id,
                    'source' => 'refund',
                    'amount' => $left,
                    'remaining' => $left,
                    'expires_at' => now()->addDays($graceDays),
                ]);
            }

            $profile->promo_balance += $promoBack;
            $profile->save();
            $this->tx($profile, 'escrow_kembali', 'promo', $promoBack, $b, 'Refund sesi (promo)');
        }

        $b->refunded_main = $mainBack;
        $b->refunded_promo = $promoBack;
        $b->save();

        return ['main' => $mainBack, 'promo' => $promoBack];
    }

    public function settle(Booking $b, ?int $main = null, ?int $promo = null, bool $incrementCompleted = true): void
    {
        $pct = (int) config('mentlify.commission_percent');

        $main ??= (int) $b->escrow_main;
        $promo ??= (int) $b->escrow_promo;

        $commissionMain = intdiv($main * $pct, 100);
        $commissionPromo = intdiv($promo * $pct, 100);
        $earnMain = $main - $commissionMain;
        $earnPromo = $promo - $commissionPromo;

        $mentor = DB::table('mentor_profiles')->where('user_id', $b->mentor_id)->lockForUpdate()->first();
        if ($mentor) {
            $updates = [
                'redeemable_balance' => (int) $mentor->redeemable_balance + $earnMain,
                'updated_at' => now(),
            ];
            if ($incrementCompleted) {
                $updates['completed_sessions'] = (int) $mentor->completed_sessions + 1;
            }

            DB::table('mentor_profiles')->where('user_id', $b->mentor_id)->update($updates);
            $afterMentor = (int) $mentor->redeemable_balance + $earnMain + (int) $mentor->non_redeemable_balance;
        } else {
            $afterMentor = $earnMain;
        }

        if ($earnMain > 0) {
            $this->mentorTx($b, 'redeemable', $earnMain, $afterMentor, 'Pendapatan sesi');
        }

        if ($earnPromo > 0) {
            $mentorWallet = MenteeProfile::lockForUpdate()->find($b->mentor_id);
            if (! $mentorWallet) {
                $mentorWallet = MenteeProfile::firstOrCreate(['user_id' => $b->mentor_id]);
                $mentorWallet = MenteeProfile::lockForUpdate()->find($b->mentor_id);
            }

            PromoLot::create([
                'user_id' => $b->mentor_id,
                'source' => 'pendapatan_sesi',
                'amount' => $earnPromo,
                'remaining' => $earnPromo,
                'expires_at' => now()->addDays((int) config('mentlify.promo_bonus_days', 90)),
            ]);

            $mentorWallet->promo_balance += $earnPromo;
            $mentorWallet->save();

            WalletTransaction::create([
                'user_id' => $b->mentor_id,
                'type' => 'pendapatan_sesi',
                'balance_type' => 'promo',
                'amount' => $earnPromo,
                'balance_after' => $mentorWallet->main_balance + $mentorWallet->promo_balance,
                'reference_type' => 'booking',
                'reference_id' => $b->id,
                'note' => 'Pendapatan sesi (koin promo)',
            ]);
        }

        $b->commission_main = $commissionMain;
        $b->commission_promo = $commissionPromo;
        $b->earned_redeemable = $earnMain;
        $b->earned_non_redeemable = $earnPromo;
        $b->save();
    }

    private function tx(MenteeProfile $profile, string $type, string $balanceType, int $amount, Booking $b, string $note): void
    {
        WalletTransaction::create([
            'user_id' => $profile->user_id,
            'type' => $type,
            'balance_type' => $balanceType,
            'amount' => $amount,
            'balance_after' => $profile->main_balance + $profile->promo_balance,
            'reference_type' => 'booking',
            'reference_id' => $b->id,
            'note' => $note,
        ]);
    }

    private function mentorTx(Booking $b, string $balanceType, int $amount, int $balanceAfter, string $note): void
    {
        WalletTransaction::create([
            'user_id' => $b->mentor_id,
            'type' => 'pendapatan_sesi',
            'balance_type' => $balanceType,
            'amount' => $amount,
            'balance_after' => $balanceAfter,
            'reference_type' => 'booking',
            'reference_id' => $b->id,
            'note' => $note,
        ]);
    }
}
