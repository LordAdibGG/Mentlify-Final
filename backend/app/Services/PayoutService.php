<?php

namespace App\Services;

use App\Exceptions\BookingException;
use App\Models\User;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

class PayoutService
{
    public function __construct(private AuditLogger $audit, private NotificationService $notify)
    {
    }

    public function getBankAccount(User $mentor): array
    {
        $row = DB::table('mentor_bank_accounts')->where('mentor_id', $mentor->id)->first();
        $hasActive = DB::table('payouts')->where('mentor_id', $mentor->id)->where('status', 'menunggu')->exists();

        return [
            'bank_account' => $row ? $this->presentBankAccount($row) : null,
            'has_active_payout' => $hasActive,
        ];
    }

    public function saveBankAccount(User $mentor, string $type, string $bank, string $accountName, string $accountNumber): array
    {
        return DB::transaction(function () use ($mentor, $type, $bank, $accountName, $accountNumber) {
            $profile = DB::table('mentor_profiles')->where('user_id', $mentor->id)->lockForUpdate()->first();
            if (! $profile) {
                throw new BookingException('Profil mentor tidak ditemukan.', 404, 'mentor_tidak_ditemukan');
            }

            $hasActive = DB::table('payouts')->where('mentor_id', $mentor->id)->where('status', 'menunggu')->exists();
            if ($hasActive) {
                throw new BookingException('Rekening tujuan tidak dapat diubah saat masih ada pengajuan payout yang menunggu diproses.', 409, 'payout_berjalan');
            }

            $existing = DB::table('mentor_bank_accounts')->where('mentor_id', $mentor->id)->lockForUpdate()->first();
            $now = now();
            $encryptedNumber = Crypt::encryptString($accountNumber);
            $last4 = substr($accountNumber, -4);

            $sameDestination = false;
            if ($existing) {
                try {
                    $existingPlain = Crypt::decryptString($existing->account_number);
                } catch (\Throwable) {
                    $existingPlain = $existing->account_number;
                }
                $sameDestination = ($existing->account_type === $type && $existing->bank_name === $bank && $existing->account_name === $accountName && $existingPlain === $accountNumber);
            }

            if ($existing) {
                DB::table('mentor_bank_accounts')->where('id', $existing->id)->update([
                    'account_type' => $type,
                    'bank_name' => $bank,
                    'account_name' => $accountName,
                    'account_number' => $encryptedNumber,
                    'account_number_last4' => $last4,
                    'is_verified' => $sameDestination ? (bool) $existing->is_verified : false,
                    'verified_at' => $sameDestination ? $existing->verified_at : null,
                    'verified_by' => $sameDestination ? $existing->verified_by : null,
                    'updated_at' => $now,
                ]);
                $id = (int) $existing->id;
            } else {
                $id = DB::table('mentor_bank_accounts')->insertGetId([
                    'mentor_id' => $mentor->id,
                    'account_type' => $type,
                    'bank_name' => $bank,
                    'account_name' => $accountName,
                    'account_number' => $encryptedNumber,
                    'account_number_last4' => $last4,
                    'is_verified' => false,
                    'verified_at' => null,
                    'verified_by' => null,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }

            $saved = DB::table('mentor_bank_accounts')->where('id', $id)->first();

            return [
                'bank_account' => $this->presentBankAccount($saved),
                'has_active_payout' => false,
            ];
        });
    }

    private function presentBankAccount(object $row): array
    {
        return [
            'id' => (int) $row->id,
            'account_type' => $row->account_type,
            'bank_name' => $row->bank_name,
            'account_name' => $row->account_name,
            'account_number_last4' => $row->account_number_last4,
            'account_number_masked' => '•••• '.$row->account_number_last4,
            'is_verified' => (bool) $row->is_verified,
            'verified_at' => $row->verified_at,
        ];
    }

    public function request(User $mentor, int $coins, ?string $bank = null, ?string $accountName = null, ?string $accountNumber = null): object
    {
        $cfg = config('mentlify.payout');

        if ($coins < (int) $cfg['min_coins']) {
            throw new BookingException('Payout minimal '.$cfg['min_coins'].' koin.', 422, 'di_bawah_minimum');
        }

        return DB::transaction(function () use ($mentor, $coins, $bank, $accountName, $accountNumber, $cfg) {
            $m = DB::table('mentor_profiles')->where('user_id', $mentor->id)->lockForUpdate()->first();

            if (! $m || $m->verification_status !== 'disetujui') {
                throw new BookingException('Hanya mentor yang sudah disetujui yang bisa mengajukan payout.', 403, 'mentor_belum_disetujui');
            }

            if ($coins > (int) $m->redeemable_balance) {
                throw new BookingException('Saldo pendapatan yang bisa dicairkan hanya '.(int) $m->redeemable_balance.' koin. Koin promo tidak bisa dicairkan.', 422, 'saldo_kurang');
            }

            $now = now();
            $savedBank = DB::table('mentor_bank_accounts')->where('mentor_id', $mentor->id)->lockForUpdate()->first();
            $bankAccountId = $savedBank ? (int) $savedBank->id : null;

            if ($bank === null || $accountName === null || $accountNumber === null) {
                if (! $savedBank) {
                    throw new BookingException('Rekening atau e-wallet tujuan payout belum diatur.', 422, 'rekening_belum_diatur');
                }
                $bank = $savedBank->bank_name;
                $accountName = $savedBank->account_name;
                try {
                    $accountNumber = Crypt::decryptString($savedBank->account_number);
                } catch (\Throwable) {
                    $accountNumber = $savedBank->account_number;
                }
            } else {
                $enc = Crypt::encryptString($accountNumber);
                $last4 = substr($accountNumber, -4);
                if (! $savedBank) {
                    $bankAccountId = DB::table('mentor_bank_accounts')->insertGetId([
                        'mentor_id' => $mentor->id,
                        'account_type' => 'bank',
                        'bank_name' => $bank,
                        'account_name' => $accountName,
                        'account_number' => $enc,
                        'account_number_last4' => $last4,
                        'is_verified' => false,
                        'verified_at' => null,
                        'verified_by' => null,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                } else {
                    try {
                        $savedPlain = Crypt::decryptString($savedBank->account_number);
                    } catch (\Throwable) {
                        $savedPlain = $savedBank->account_number;
                    }
                    $sameDestination = ($savedBank->bank_name === $bank && $savedBank->account_name === $accountName && $savedPlain === $accountNumber);
                    if (! $sameDestination && DB::table('payouts')->where('mentor_id', $mentor->id)->where('status', 'menunggu')->exists()) {
                        throw new BookingException('Rekening tujuan tidak dapat diubah saat masih ada pengajuan payout yang menunggu diproses.', 409, 'payout_berjalan');
                    }
                    DB::table('mentor_bank_accounts')->where('id', $savedBank->id)->update([
                        'bank_name' => $bank,
                        'account_name' => $accountName,
                        'account_number' => $enc,
                        'account_number_last4' => $last4,
                        'is_verified' => $sameDestination ? (bool) $savedBank->is_verified : false,
                        'verified_at' => $sameDestination ? $savedBank->verified_at : null,
                        'verified_by' => $sameDestination ? $savedBank->verified_by : null,
                        'updated_at' => $now,
                    ]);
                }
            }

            $amount = $coins * (int) config('mentlify.kurs_per_koin');
            $fee = intdiv($amount * (int) $cfg['fee_percent'], 100);

            DB::table('mentor_profiles')->where('user_id', $mentor->id)->update([
                'redeemable_balance' => (int) $m->redeemable_balance - $coins,
                'held_payout_balance' => (int) $m->held_payout_balance + $coins,
                'updated_at' => $now,
            ]);

            $encryptedNumber = Crypt::encryptString($accountNumber);

            $id = DB::table('payouts')->insertGetId([
                'mentor_id' => $mentor->id,
                'bank_account_id' => $bankAccountId,
                'coins' => $coins,
                'amount_idr' => $amount,
                'fee_idr' => $fee,
                'net_idr' => $amount - $fee,
                'bank_name' => $bank,
                'account_name' => $accountName,
                'account_number' => $encryptedNumber,
                'status' => 'menunggu',
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            $this->ledger((int) $mentor->id, 'payout_tahan', -$coins, $id, 'Payout diajukan (koin ditahan)', null);

            $this->audit->record($mentor, 'payout.ajukan', 'payout', $id, ['coins' => $coins, 'net_idr' => $amount - $fee]);

            $this->notify->sendToRole('admin_keuangan', 'payout_baru', 'Payout baru', 'Ada pengajuan payout '.$coins.' koin yang menunggu.', ['payout_id' => $id]);

            return DB::table('payouts')->find($id);
        });
    }

    public function pay(User $admin, int $id, string $transferRef): object
    {
        return DB::transaction(function () use ($admin, $id, $transferRef) {
            $p = $this->lockPending($id);
            $mp = DB::table('mentor_profiles')->where('user_id', $p->mentor_id)->lockForUpdate()->first();

            DB::table('mentor_profiles')->where('user_id', $p->mentor_id)->update([
                'held_payout_balance' => max(0, (int) ($mp->held_payout_balance ?? 0) - (int) $p->coins),
                'updated_at' => now(),
            ]);

            DB::table('payouts')->where('id', $id)->update([
                'status' => 'dibayar',
                'transfer_ref' => $transferRef,
                'reviewed_by' => $admin->id,
                'reviewed_at' => now(),
                'updated_at' => now(),
            ]);

            if (! empty($p->bank_account_id)) {
                $bankAcc = DB::table('mentor_bank_accounts')->where('id', $p->bank_account_id)->first();
                if ($bankAcc && ! $bankAcc->is_verified) {
                    DB::table('mentor_bank_accounts')->where('id', $p->bank_account_id)->update([
                        'is_verified' => true,
                        'verified_at' => now(),
                        'verified_by' => $admin->id,
                        'updated_at' => now(),
                    ]);
                }
            }

            $this->ledger((int) $p->mentor_id, 'payout_berhasil', 0, $id, 'Payout ditransfer', (int) $p->net_idr);

            $this->audit->record($admin, 'payout.dibayar', 'payout', $id, [
                'mentor_id' => (int) $p->mentor_id,
                'coins' => (int) $p->coins,
                'net_idr' => (int) $p->net_idr,
                'transfer_ref' => $transferRef,
            ]);

            $this->notify->send((int) $p->mentor_id, 'payout_dibayar', 'Payout berhasil', 'Payout '.$p->coins.' koin sudah ditransfer (Rp'.number_format((int) $p->net_idr, 0, ',', '.').').', ['payout_id' => $id]);

            return DB::table('payouts')->find($id);
        });
    }

    public function reject(User $admin, int $id, string $note): object
    {
        return DB::transaction(function () use ($admin, $id, $note) {
            $p = $this->lockPending($id);
            $mp = DB::table('mentor_profiles')->where('user_id', $p->mentor_id)->lockForUpdate()->first();

            DB::table('mentor_profiles')->where('user_id', $p->mentor_id)->update([
                'held_payout_balance' => max(0, (int) ($mp->held_payout_balance ?? 0) - (int) $p->coins),
                'redeemable_balance' => (int) ($mp->redeemable_balance ?? 0) + (int) $p->coins,
                'updated_at' => now(),
            ]);

            DB::table('payouts')->where('id', $id)->update([
                'status' => 'ditolak',
                'review_note' => $note,
                'reviewed_by' => $admin->id,
                'reviewed_at' => now(),
                'updated_at' => now(),
            ]);

            $this->ledger((int) $p->mentor_id, 'payout_kembali', (int) $p->coins, $id, 'Payout ditolak (koin dikembalikan)', null);

            $this->audit->record($admin, 'payout.ditolak', 'payout', $id, [
                'mentor_id' => (int) $p->mentor_id,
                'coins' => (int) $p->coins,
                'note' => mb_substr($note, 0, 500),
            ]);

            $this->notify->send((int) $p->mentor_id, 'payout_ditolak', 'Payout ditolak', 'Payout '.$p->coins.' koin ditolak dan koin dikembalikan. Alasan: '.mb_substr($note, 0, 200), ['payout_id' => $id]);

            return DB::table('payouts')->find($id);
        });
    }

    public function present(object $p, bool $withBank = true, bool $unmask = false): array
    {
        $out = [
            'id' => (int) $p->id,
            'mentor_id' => (int) $p->mentor_id,
            'coins' => (int) $p->coins,
            'amount_idr' => (int) $p->amount_idr,
            'fee_idr' => (int) $p->fee_idr,
            'net_idr' => (int) $p->net_idr,
            'status' => $p->status,
            'transfer_ref' => $p->transfer_ref,
            'review_note' => $p->review_note,
            'created_at' => $this->iso($p->created_at),
            'reviewed_at' => $this->iso($p->reviewed_at),
        ];

        if ($withBank) {
            $plain = $this->decryptAccountNumber($p->account_number);
            $masked = $this->maskAccountNumber($plain);
            $out['bank_name'] = $p->bank_name;
            $out['account_name'] = $p->account_name;
            $out['account_number_last4'] = $plain !== '' ? substr($plain, -4) : '';
            $out['account_number_masked'] = $masked;
            $out['account_number'] = $unmask ? $plain : $masked;
        }

        return $out;
    }

    public function recordAccountAccess(User $admin, object $payout): void
    {
        $plain = $this->decryptAccountNumber($payout->account_number);
        $this->audit->record($admin, 'payout.lihat_rekening', 'payout', (int) $payout->id, [
            'mentor_id' => (int) $payout->mentor_id,
            'last4' => $plain !== '' ? substr($plain, -4) : '',
        ]);
    }

    private function decryptAccountNumber(?string $stored): string
    {
        if (! $stored) {
            return '';
        }

        try {
            return Crypt::decryptString($stored);
        } catch (\Throwable) {
            return (string) $stored;
        }
    }

    private function maskAccountNumber(string $plain): string
    {
        if ($plain === '') {
            return '-';
        }

        $last4 = substr($plain, -4);

        return '•••• '.$last4;
    }

    private function lockPending(int $id): object
    {
        $p = DB::table('payouts')->where('id', $id)->lockForUpdate()->first();

        if (! $p) {
            throw new BookingException('Payout tidak ditemukan.', 404, 'tidak_ada');
        }

        if ($p->status !== 'menunggu') {
            throw new BookingException('Payout ini sudah diproses.', 409, 'sudah_diproses');
        }

        return $p;
    }

    private function ledger(int $mentorId, string $type, int $amount, int $payoutId, string $note, ?int $idr): void
    {
        $m = DB::table('mentor_profiles')->where('user_id', $mentorId)->first();

        DB::table('wallet_transactions')->insert([
            'user_id' => $mentorId,
            'type' => $type,
            'balance_type' => 'redeemable',
            'amount' => $amount,
            'amount_idr' => $idr,
            'balance_after' => (int) $m->redeemable_balance + (int) $m->non_redeemable_balance,
            'reference_type' => 'payout',
            'reference_id' => $payoutId,
            'note' => $note,
            'created_at' => now(),
        ]);
    }

    private function iso($value): ?string
    {
        return $value ? \Carbon\Carbon::parse($value)->utc()->toIso8601String() : null;
    }
}
