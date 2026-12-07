<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;

class FirebaseService
{
    private const OAUTH_SCOPES = 'https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/devstorage.read_write';

    public function isEnabled(): bool
    {
        if (! (bool) config('firebase.enabled', false)) {
            return false;
        }

        $creds = $this->loadCredentials();

        return $creds !== null && $this->projectId($creds) !== '';
    }

    public function isFcmEnabled(): bool
    {
        return $this->isEnabled() && (bool) config('firebase.fcm_enabled', true);
    }

    public function isFirestoreEnabled(): bool
    {
        return $this->isEnabled() && (bool) config('firebase.firestore_enabled', true);
    }

    public function isStorageEnabled(): bool
    {
        return $this->isEnabled()
            && (bool) config('firebase.storage_enabled', false)
            && $this->storageBucket() !== '';
    }

    public function sendFcmToUser(int $userId, string $title, string $body, array $data = []): int
    {
        if (! $this->isFcmEnabled() || ! Schema::hasTable('fcm_tokens')) {
            return 0;
        }

        $tokens = DB::table('fcm_tokens')
            ->where('user_id', $userId)
            ->get(['id', 'token']);

        if ($tokens->isEmpty()) {
            return 0;
        }

        $accessToken = $this->accessToken();
        $projectId = $this->projectId();
        if (! $accessToken || $projectId === '') {
            return 0;
        }

        $stringData = [];
        foreach ($data as $k => $v) {
            if ($v === null) {
                continue;
            }
            $stringData[(string) $k] = is_scalar($v) ? (string) $v : (string) json_encode($v);
        }

        $sent = 0;
        $endpoint = "https://fcm.googleapis.com/v1/projects/{$projectId}/messages:send";

        foreach ($tokens as $row) {
            try {
                $payload = [
                    'message' => [
                        'token' => (string) $row->token,
                        'notification' => [
                            'title' => $title,
                            'body' => $body,
                        ],
                        'data' => $stringData,
                    ],
                ];

                $res = $this->http()
                    ->withToken($accessToken)
                    ->timeout(6)
                    ->post($endpoint, $payload);

                if ($res->successful()) {
                    $sent++;
                    DB::table('fcm_tokens')->where('id', $row->id)->update(['last_used_at' => now()]);
                } elseif (in_array($res->status(), [400, 404], true)) {
                    $bodyText = $res->body();
                    if (str_contains($bodyText, 'UNREGISTERED') || str_contains($bodyText, 'INVALID_ARGUMENT')) {
                        DB::table('fcm_tokens')->where('id', $row->id)->delete();
                    }
                }
            } catch (\Throwable $e) {
                report($e);
            }
        }

        return $sent;
    }

    public function mirrorChatMessage(int $bookingId, array $message): bool
    {
        if (! $this->isFirestoreEnabled() || empty($message['id'])) {
            return false;
        }

        $accessToken = $this->accessToken();
        $projectId = $this->projectId();
        if (! $accessToken || $projectId === '') {
            return false;
        }

        try {
            $base = "https://firestore.googleapis.com/v1/projects/{$projectId}/databases/(default)/documents";
            $msgDocUrl = "{$base}/bookings/{$bookingId}/messages/{$message['id']}";

            $res = $this->http()
                ->withToken($accessToken)
                ->timeout(6)
                ->patch($msgDocUrl, [
                    'fields' => $this->toFirestoreFields([
                        'id' => (int) $message['id'],
                        'booking_id' => $bookingId,
                        'sender_id' => $message['sender_id'] ?? null,
                        'sender_role' => (string) ($message['sender_role'] ?? ''),
                        'body' => $message['body'] ?? '',
                        'has_attachment' => (bool) ($message['has_attachment'] ?? false),
                        'attachment_name' => $message['attachment_name'] ?? '',
                        'created_at' => (string) ($message['created_at'] ?? now()->utc()->toIso8601String()),
                    ]),
                ]);

            $this->http()
                ->withToken($accessToken)
                ->timeout(6)
                ->patch("{$base}/bookings/{$bookingId}", [
                    'fields' => $this->toFirestoreFields([
                        'booking_id' => $bookingId,
                        'last_message_id' => (int) $message['id'],
                        'updated_at' => now()->utc()->toIso8601String(),
                    ]),
                ]);

            return $res->successful();
        } catch (\Throwable $e) {
            report($e);

            return false;
        }
    }

    public function mirrorNotification(int $userId, int $notificationId, string $type, string $title, string $body, array $data = []): bool
    {
        if (! $this->isFirestoreEnabled()) {
            return false;
        }

        $accessToken = $this->accessToken();
        $projectId = $this->projectId();
        if (! $accessToken || $projectId === '') {
            return false;
        }

        try {
            $base = "https://firestore.googleapis.com/v1/projects/{$projectId}/databases/(default)/documents";
            $docUrl = "{$base}/users/{$userId}/notifications/{$notificationId}";

            $res = $this->http()
                ->withToken($accessToken)
                ->timeout(6)
                ->patch($docUrl, [
                    'fields' => $this->toFirestoreFields([
                        'id' => $notificationId,
                        'type' => $type,
                        'title' => $title,
                        'body' => $body,
                        'data_json' => $data ? (string) json_encode($data) : '',
                        'read' => false,
                        'created_at' => now()->utc()->toIso8601String(),
                    ]),
                ]);

            return $res->successful();
        } catch (\Throwable $e) {
            report($e);

            return false;
        }
    }

    public function uploadStorageObject(string $objectPath, string $bytes, string $contentType = 'application/octet-stream'): bool
    {
        if (! $this->isStorageEnabled()) {
            return false;
        }

        $accessToken = $this->accessToken();
        $bucket = $this->storageBucket();
        if (! $accessToken || $bucket === '') {
            return false;
        }

        try {
            $encodedName = rawurlencode(ltrim($objectPath, '/'));
            $url = "https://storage.googleapis.com/upload/storage/v1/b/{$bucket}/o?uploadType=media&name={$encodedName}";

            $res = $this->http()
                ->withToken($accessToken)
                ->timeout(15)
                ->withBody($bytes, $contentType)
                ->post($url);

            return $res->successful();
        } catch (\Throwable $e) {
            report($e);

            return false;
        }
    }

    public function downloadStorageObject(string $objectPath): ?string
    {
        if (! $this->isStorageEnabled()) {
            return null;
        }

        $accessToken = $this->accessToken();
        $bucket = $this->storageBucket();
        if (! $accessToken || $bucket === '') {
            return null;
        }

        try {
            $encodedName = rawurlencode(ltrim($objectPath, '/'));
            $url = "https://storage.googleapis.com/storage/v1/b/{$bucket}/o/{$encodedName}?alt=media";

            $res = $this->http()
                ->withToken($accessToken)
                ->timeout(15)
                ->get($url);

            return $res->successful() ? $res->body() : null;
        } catch (\Throwable $e) {
            report($e);

            return null;
        }
    }

    public function deleteStorageObject(string $objectPath): bool
    {
        if (! $this->isStorageEnabled()) {
            return false;
        }

        $accessToken = $this->accessToken();
        $bucket = $this->storageBucket();
        if (! $accessToken || $bucket === '') {
            return false;
        }

        try {
            $encodedName = rawurlencode(ltrim($objectPath, '/'));
            $url = "https://storage.googleapis.com/storage/v1/b/{$bucket}/o/{$encodedName}";

            $res = $this->http()->withToken($accessToken)->timeout(10)->delete($url);

            return $res->successful() || $res->status() === 404;
        } catch (\Throwable $e) {
            report($e);

            return false;
        }
    }

    public function accessToken(): ?string
    {
        $creds = $this->loadCredentials();
        if (! $creds) {
            return null;
        }

        $clientEmail = (string) ($creds['client_email'] ?? '');
        $privateKey = (string) ($creds['private_key'] ?? '');
        $tokenUri = (string) ($creds['token_uri'] ?? 'https://oauth2.googleapis.com/token');

        if ($clientEmail === '' || $privateKey === '') {
            return null;
        }

        $cacheKey = 'mentlify:firebase:oauth:'.sha1($clientEmail);
        $cached = Cache::get($cacheKey);
        if (is_string($cached) && $cached !== '') {
            return $cached;
        }

        $now = time();
        $header = $this->base64UrlEncode((string) json_encode(['alg' => 'RS256', 'typ' => 'JWT']));
        $claim = $this->base64UrlEncode((string) json_encode([
            'iss' => $clientEmail,
            'scope' => self::OAUTH_SCOPES,
            'aud' => $tokenUri,
            'iat' => $now,
            'exp' => $now + 3600,
        ]));

        $signingInput = $header.'.'.$claim;
        $signature = '';
        $signed = @openssl_sign($signingInput, $signature, $privateKey, OPENSSL_ALGO_SHA256);
        if (! $signed) {
            return null;
        }

        $jwt = $signingInput.'.'.$this->base64UrlEncode($signature);

        $res = $this->http()
            ->asForm()
            ->timeout(8)
            ->post($tokenUri, [
                'grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer',
                'assertion' => $jwt,
            ]);

        if (! $res->successful()) {
            return null;
        }

        $token = $res->json('access_token') ?: null;
        if (is_string($token) && $token !== '') {
            Cache::put($cacheKey, $token, 3000);
        }

        return $token;
    }

    private function loadCredentials(): ?array
    {
        $configured = (string) config('firebase.credentials', '');
        if ($configured === '') {
            return null;
        }

        $raw = null;
        if (str_starts_with(trim($configured), '{')) {
            $raw = $configured;
        } else {
            $path = preg_match('/^([A-Za-z]:[\\\\\/]|\/)/', $configured)
                ? $configured
                : base_path($configured);

            if (is_file($path) && is_readable($path)) {
                $raw = file_get_contents($path);
            }
        }

        if (! $raw) {
            return null;
        }

        $decoded = json_decode($raw, true);

        return is_array($decoded) && ! empty($decoded['client_email']) && ! empty($decoded['private_key'])
            ? $decoded
            : null;
    }

    private function projectId(?array $creds = null): string
    {
        $configured = (string) config('firebase.project_id', '');
        if ($configured !== '') {
            return $configured;
        }

        $creds ??= $this->loadCredentials();

        return trim((string) ($creds['project_id'] ?? ''));
    }

    private function storageBucket(): string
    {
        $bucket = (string) config('firebase.storage_bucket', '');
        if ($bucket !== '') {
            return preg_replace('#^gs://#', '', $bucket);
        }

        $projectId = $this->projectId();

        return $projectId !== '' ? $projectId.'.firebasestorage.app' : '';
    }

    private function toFirestoreFields(array $values): array
    {
        $fields = [];
        foreach ($values as $key => $val) {
            if ($val === null) {
                $fields[$key] = ['nullValue' => null];
            } elseif (is_bool($val)) {
                $fields[$key] = ['booleanValue' => $val];
            } elseif (is_int($val)) {
                $fields[$key] = ['integerValue' => (string) $val];
            } elseif (is_float($val)) {
                $fields[$key] = ['doubleValue' => $val];
            } else {
                $fields[$key] = ['stringValue' => (string) $val];
            }
        }

        return $fields;
    }

    private function base64UrlEncode(string $data): string
    {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }

    private function http(): \Illuminate\Http\Client\PendingRequest
    {
        $caBundle = $this->resolveCaBundle();

        return $caBundle ? Http::withOptions(['verify' => $caBundle]) : Http::withOptions([]);
    }

    private function resolveCaBundle(): ?string
    {
        if (ini_get('curl.cainfo') || ini_get('openssl.cafile')) {
            return null;
        }

        $candidates = [
            base_path('vendor/composer/ca-bundle/res/cacert.pem'),
            dirname(PHP_BINARY).'/extras/ssl/cacert.pem',
            'C:/xampp/apache/bin/curl-ca-bundle.crt',
            'C:/xampp/php/extras/ssl/cacert.pem',
            'D:/laragon/etc/ssl/cacert.pem',
        ];

        foreach ($candidates as $path) {
            if (is_file($path) && is_readable($path)) {
                return $path;
            }
        }

        return null;
    }
}
