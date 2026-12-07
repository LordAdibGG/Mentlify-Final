<?php

namespace App\Services;

class OtpService
{
    public function generate(): string
    {
        return str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    }

    public function encrypt(string $otp): string
    {
        $iv = random_bytes(12);
        $tag = '';
        $cipher = openssl_encrypt($otp, 'aes-256-gcm', $this->key(), OPENSSL_RAW_DATA, $iv, $tag, '', 16);

        return base64_encode($iv.$tag.$cipher);
    }

    public function decrypt(string $payload): ?string
    {
        $raw = base64_decode($payload, true);

        if ($raw === false || strlen($raw) < 29) {
            return null;
        }

        $plain = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', $this->key(), OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16));

        return $plain === false ? null : $plain;
    }

    public function matches(?string $payload, string $input): bool
    {
        if ($payload === null || $payload === '') {
            return false;
        }

        $plain = $this->decrypt($payload);

        return $plain !== null && hash_equals($plain, $input);
    }

    private function key(): string
    {
        return hash('sha256', 'mentlify-otp|'.config('app.key'), true);
    }
}
