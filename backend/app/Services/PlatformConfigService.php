<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Throwable;

class PlatformConfigService
{
    private const CACHE_KEY = 'mentlify:platform_config_v1';
    public function current(): array
    {
        return [
            'kurs_per_koin' => (int) config('mentlify.kurs_per_koin', 1000),
            'tarif_minimum' => (int) config('mentlify.tarif_minimum', 5),
            'tarif_maksimum' => (int) config('mentlify.tarif_maksimum', 100),
            'commission_percent' => (int) config('mentlify.commission_percent', 20),
            'full_refund_hours' => (int) config('mentlify.cancellation.full_refund_hours', 24),
            'mentor_violation_hours' => (int) config('mentlify.cancellation.mentor_violation_hours', 6),
            'sla_working_days' => (int) config('mentlify.dispute.sla_working_days', 3),
            'payout_min_coins' => (int) config('mentlify.payout.min_coins', 100),
            'payout_fee_percent' => (int) config('mentlify.payout.fee_percent', 5),
            'promo_bonus_days' => (int) config('mentlify.promo_bonus_days', 90),
            'topup_expiry_hours' => (int) config('mentlify.topup_expiry_hours', 24),
            'min_lead_hours' => (int) config('mentlify.recommendation.min_lead_hours', 3),
            'checkin_open_minutes' => (int) config('mentlify.session.checkin_open_minutes', 15),
            'match_weights' => [
                'topik' => (float) config('mentlify.match_weights.topik', 0.40),
                'jadwal' => (float) config('mentlify.match_weights.jadwal', 0.30),
                'rating' => (float) config('mentlify.match_weights.rating', 0.20),
                'tarif' => (float) config('mentlify.match_weights.tarif', 0.10),
            ],
        ];
    }

    public function saveSettings(array $input): array
    {
        $now = now();
        $entries = [
            'kurs_per_koin' => (int) $input['kurs_per_koin'],
            'tarif_minimum' => (int) $input['tarif_minimum'],
            'tarif_maksimum' => (int) $input['tarif_maksimum'],
            'commission_percent' => (int) $input['commission_percent'],
            'full_refund_hours' => (int) $input['full_refund_hours'],
            'mentor_violation_hours' => (int) $input['mentor_violation_hours'],
            'sla_working_days' => (int) $input['sla_working_days'],
            'match_weights' => [
                'topik' => round((float) $input['match_weights']['topik'], 2),
                'jadwal' => round((float) $input['match_weights']['jadwal'], 2),
                'rating' => round((float) $input['match_weights']['rating'], 2),
                'tarif' => round((float) $input['match_weights']['tarif'], 2),
            ],
        ];

        foreach (['payout_min_coins', 'payout_fee_percent', 'promo_bonus_days', 'topup_expiry_hours'] as $optKey) {
            if (isset($input[$optKey])) {
                $entries[$optKey] = (int) $input[$optKey];
            }
        }

        DB::transaction(function () use ($entries, $now) {
            foreach ($entries as $key => $val) {
                DB::table('platform_settings')->updateOrInsert(
                    ['key' => $key],
                    ['value' => json_encode($val), 'updated_at' => $now, 'created_at' => $now]
                );
            }
        });

        $this->applyOverrides(true);

        return $this->current();
    }

    public function ensurePackagesSeeded(): void
    {
        if (! Schema::hasTable('topup_packages')) {
            return;
        }

        if (DB::table('topup_packages')->count() > 0) {
            return;
        }

        $now = now();
        $order = 1;
        foreach ((array) config('mentlify.packages', []) as $code => $pkg) {
            DB::table('topup_packages')->insert([
                'code' => (string) $code,
                'harga' => (int) ($pkg['harga'] ?? 0),
                'utama' => (int) ($pkg['utama'] ?? 0),
                'bonus' => (int) ($pkg['bonus'] ?? 0),
                'label' => $pkg['label'] ?? null,
                'active' => true,
                'sort_order' => $order++,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }
    }

    public function applyOverrides(bool $forceRefresh = false): void
    {
        try {
            $loadFromDb = static function (): array {
                $settings = Schema::hasTable('platform_settings')
                    ? DB::table('platform_settings')->pluck('value', 'key')->all()
                    : [];

                $packages = [];
                if (Schema::hasTable('topup_packages')) {
                    $activeRows = DB::table('topup_packages')
                        ->where('active', true)
                        ->orderBy('sort_order')
                        ->orderBy('code')
                        ->get();

                    if ($activeRows->isNotEmpty() || DB::table('topup_packages')->exists()) {
                        foreach ($activeRows as $row) {
                            $packages[$row->code] = [
                                'harga' => (int) $row->harga,
                                'utama' => (int) $row->utama,
                                'bonus' => (int) $row->bonus,
                                'label' => $row->label,
                            ];
                        }
                    }
                }

                return ['settings' => $settings, 'packages' => $packages];
            };

            if ($forceRefresh) {
                Cache::forget(self::CACHE_KEY);
            }

            $snapshot = app()->runningUnitTests()
                ? $loadFromDb()
                : Cache::remember(self::CACHE_KEY, 300, $loadFromDb);

            foreach ($snapshot['settings'] as $key => $raw) {
                $decoded = json_decode((string) $raw, true);
                match ($key) {
                    'kurs_per_koin' => config(['mentlify.kurs_per_koin' => (int) $decoded]),
                    'tarif_minimum' => config(['mentlify.tarif_minimum' => (int) $decoded]),
                    'tarif_maksimum' => config(['mentlify.tarif_maksimum' => (int) $decoded]),
                    'commission_percent' => config(['mentlify.commission_percent' => (int) $decoded]),
                    'full_refund_hours' => config(['mentlify.cancellation.full_refund_hours' => (int) $decoded]),
                    'mentor_violation_hours' => config(['mentlify.cancellation.mentor_violation_hours' => (int) $decoded]),
                    'sla_working_days' => config(['mentlify.dispute.sla_working_days' => (int) $decoded]),
                    'payout_min_coins' => config(['mentlify.payout.min_coins' => (int) $decoded]),
                    'payout_fee_percent' => config(['mentlify.payout.fee_percent' => (int) $decoded]),
                    'promo_bonus_days' => config(['mentlify.promo_bonus_days' => (int) $decoded]),
                    'topup_expiry_hours' => config(['mentlify.topup_expiry_hours' => (int) $decoded]),
                    'match_weights' => is_array($decoded) ? config(['mentlify.match_weights' => $decoded]) : null,
                    default => null,
                };
            }

            if (! empty($snapshot['packages'])) {
                config(['mentlify.packages' => $snapshot['packages']]);
            }
        } catch (Throwable) {
        }
    }
}
