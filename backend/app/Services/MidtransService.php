<?php

namespace App\Services;

use App\Models\Topup;
use App\Models\User;
use Illuminate\Support\Facades\Http;

class MidtransService
{
    public function isEnabled(): bool
    {
        return (bool) config('mentlify.midtrans.enabled', false)
            && $this->serverKey() !== '';
    }

    public function isProduction(): bool
    {
        return (bool) config('mentlify.midtrans.is_production', false);
    }

    public function serverKey(): string
    {
        return trim((string) config('mentlify.midtrans.server_key', ''));
    }

    public function clientKey(): string
    {
        return trim((string) config('mentlify.midtrans.client_key', ''));
    }

    public function snapBaseUrl(): string
    {
        return $this->isProduction()
            ? 'https://app.midtrans.com'
            : 'https://app.sandbox.midtrans.com';
    }

    public function apiBaseUrl(): string
    {
        return $this->isProduction()
            ? 'https://api.midtrans.com'
            : 'https://api.sandbox.midtrans.com';
    }

    public function createSnapTransaction(Topup $topup, User $user): ?array
    {
        if (! $this->isEnabled()) {
            return null;
        }

        try {
            $payload = [
                'transaction_details' => [
                    'order_id' => (string) $topup->order_no,
                    'gross_amount' => (int) $topup->amount_idr,
                ],
                'item_details' => [
                    [
                        'id' => (string) $topup->package_id,
                        'price' => (int) $topup->amount_idr,
                        'quantity' => 1,
                        'name' => mb_substr('Paket Koin Mentlify '.$topup->package_id, 0, 50),
                    ],
                ],
                'customer_details' => [
                    'first_name' => mb_substr((string) $user->name, 0, 50),
                    'email' => (string) $user->email,
                ],
                'expiry' => [
                    'unit' => 'hours',
                    'duration' => max(1, (int) config('mentlify.topup_expiry_hours', 24)),
                ],
            ];

            $res = $this->http()
                ->withBasicAuth($this->serverKey(), '')
                ->acceptJson()
                ->timeout(12)
                ->post($this->snapBaseUrl().'/snap/v1/transactions', $payload);

            if (! $res->successful()) {
                report(new \RuntimeException('Midtrans Snap gagal: HTTP '.$res->status().' '.$res->body()));

                return null;
            }

            $token = (string) $res->json('token', '');
            $redirectUrl = (string) $res->json('redirect_url', '');
            if ($token === '' && $redirectUrl === '') {
                return null;
            }

            return [
                'snap_token' => $token !== '' ? $token : null,
                'payment_url' => $redirectUrl !== '' ? $redirectUrl : null,
            ];
        } catch (\Throwable $e) {
            report($e);

            return null;
        }
    }

    public function verifyWebhookSignature(string $orderId, string $statusCode, string $grossAmount, string $signatureKey): bool
    {
        $serverKey = $this->serverKey();
        if ($serverKey === '' || $signatureKey === '') {
            return false;
        }

        $expected = hash('sha512', $orderId.$statusCode.$grossAmount.$serverKey);

        return hash_equals($expected, strtolower(trim($signatureKey)));
    }

    public function fetchTransactionStatus(string $orderNo): ?array
    {
        if (! $this->isEnabled() || trim($orderNo) === '') {
            return null;
        }

        try {
            $res = $this->http()
                ->withBasicAuth($this->serverKey(), '')
                ->acceptJson()
                ->timeout(8)
                ->get($this->apiBaseUrl().'/v2/'.rawurlencode($orderNo).'/status');

            if (! $res->successful()) {
                return null;
            }

            $data = $res->json();

            return is_array($data) ? $data : null;
        } catch (\Throwable $e) {
            report($e);

            return null;
        }
    }

    private function http(): \Illuminate\Http\Client\PendingRequest
    {
        if (ini_get('curl.cainfo') || ini_get('openssl.cafile')) {
            return Http::withOptions([]);
        }

        foreach ([
            base_path('vendor/composer/ca-bundle/res/cacert.pem'),
            dirname(PHP_BINARY).'/extras/ssl/cacert.pem',
            'C:/xampp/apache/bin/curl-ca-bundle.crt',
            'C:/xampp/php/extras/ssl/cacert.pem',
            'D:/laragon/etc/ssl/cacert.pem',
        ] as $path) {
            if (is_file($path) && is_readable($path)) {
                return Http::withOptions(['verify' => $path]);
            }
        }

        return Http::withOptions([]);
    }
}
