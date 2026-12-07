<?php

namespace Tests\Feature;

use App\Models\Availability;
use App\Models\MentorProfile;
use App\Models\Topup;
use App\Models\Topic;
use App\Models\User;
use App\Models\VerificationSubmission;
use App\Services\FirebaseService;
use App\Services\NotificationService;
use App\Support\EncryptedDocument;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class FirebaseAndMidtransIntegrationTest extends TestCase
{
    use RefreshDatabase;

    private function makeUser(string $email, string $role, bool $withWallet = true): User
    {
        $u = new User();
        $u->name = ucfirst(explode('@', $email)[0]).' Tester';
        $u->email = $email;
        $u->password = 'Passw0rdA';
        $u->campus = 'UMRAH';
        $u->role = $role;
        $u->account_status = 'active';
        $u->email_verified_at = now();
        $u->save();

        if ($withWallet) {
            $u->menteeProfile()->firstOrCreate([]);
        }

        return $u;
    }

    private function makeMentor(string $email, int $rate = 20): User
    {
        $u = $this->makeUser($email, 'mentor');
        $p = new MentorProfile();
        $p->user_id = $u->id;
        $p->mentor_type = 'mahasiswa';
        $p->verification_status = 'disetujui';
        $p->rate_per_session = $rate;
        $p->save();

        $topic = Topic::firstOrCreate(['name' => 'Basis Data'], ['category' => 'Teknik Informatika']);
        $p->topics()->sync([$topic->id]);

        foreach (range(1, 7) as $day) {
            Availability::create([
                'mentor_id' => $u->id,
                'day_of_week' => $day,
                'start_time' => '00:00:00',
                'end_time' => '24:00:00',
                'timezone' => 'WIB',
            ]);
        }

        return $u;
    }

    private function configureFakeFirebase(bool $enableStorage = false): void
    {
        Cache::flush();

        $opts = [
            'private_key_bits' => 2048,
            'private_key_type' => OPENSSL_KEYTYPE_RSA,
        ];

        $candidates = [
            dirname(PHP_BINARY).'/extras/ssl/openssl.cnf',
            dirname(PHP_BINARY).'/openssl.cnf',
            'C:/xampp/php/extras/ssl/openssl.cnf',
            'C:/xampp/apache/conf/openssl.cnf',
        ];
        foreach ($candidates as $cnf) {
            if (is_file($cnf)) {
                $opts['config'] = $cnf;
                break;
            }
        }

        $key = openssl_pkey_new($opts);
        $this->assertNotFalse($key, 'OpenSSL keypair gagal dibuat pada environment pengujian.');
        $pem = '';
        openssl_pkey_export($key, $pem, null, $opts);

        $creds = json_encode([
            'type' => 'service_account',
            'project_id' => 'mentlify-test-project',
            'client_email' => 'firebase-adminsdk@mentlify-test-project.iam.gserviceaccount.com',
            'private_key' => $pem,
            'token_uri' => 'https://oauth2.googleapis.com/token',
        ]);

        config([
            'firebase.enabled' => true,
            'firebase.project_id' => 'mentlify-test-project',
            'firebase.credentials' => $creds,
            'firebase.fcm_enabled' => true,
            'firebase.firestore_enabled' => true,
            'firebase.storage_enabled' => $enableStorage,
            'firebase.storage_bucket' => 'mentlify-test-project.firebasestorage.app',
        ]);
    }

    public function test_fcm_token_register_push_cleanup_dan_firestore_mirror_notifikasi(): void
    {
        $this->configureFakeFirebase(false);

        $user = $this->makeUser('fcm.user@umrah.ac.id', 'mentee');
        Sanctum::actingAs($user);

        $goodToken = str_repeat('a', 40);
        $staleToken = str_repeat('b', 40);

        $this->postJson('/api/notifications/fcm-token', [
            'token' => $goodToken,
            'device_label' => 'Chrome Desktop',
        ])->assertCreated();

        $this->postJson('/api/notifications/fcm-token', [
            'token' => $staleToken,
            'device_label' => 'Old Browser',
        ])->assertCreated();

        $this->assertSame(2, DB::table('fcm_tokens')->where('user_id', $user->id)->count());

        Http::fake([
            'https://oauth2.googleapis.com/token' => Http::response(['access_token' => 'fake-google-token', 'expires_in' => 3600], 200),
            'https://firestore.googleapis.com/*' => Http::response(['name' => 'projects/mentlify-test-project/databases/(default)/documents/ok'], 200),
            'https://fcm.googleapis.com/*' => function ($request) use ($staleToken) {
                $body = $request->data();
                if (($body['message']['token'] ?? '') === $staleToken) {
                    return Http::response(['error' => ['status' => 'NOT_FOUND', 'details' => [['errorCode' => 'UNREGISTERED']]]], 404);
                }

                return Http::response(['name' => 'projects/mentlify-test-project/messages/1'], 200);
            },
        ]);

        app(NotificationService::class)->send(
            (int) $user->id,
            'booking_dikonfirmasi',
            'Booking dikonfirmasi',
            'Mentor sudah mengonfirmasi jadwal sesi.',
            ['booking_id' => 99]
        );

        // Stale UNREGISTERED token otomatis dihapus, token aktif tetap tersimpan
        $this->assertSame(1, DB::table('fcm_tokens')->where('user_id', $user->id)->count());
        $this->assertTrue(DB::table('fcm_tokens')->where('token_hash', hash('sha256', $goodToken))->exists());

        Http::assertSent(fn ($req) => str_contains($req->url(), 'firestore.googleapis.com')
            && str_contains($req->url(), "/users/{$user->id}/notifications/"));
        Http::assertSent(fn ($req) => str_contains($req->url(), 'fcm.googleapis.com/v1/projects/mentlify-test-project/messages:send'));

        // Unregister token
        $this->deleteJson('/api/notifications/fcm-token', ['token' => $goodToken])->assertOk();
        $this->assertSame(0, DB::table('fcm_tokens')->where('user_id', $user->id)->count());
    }

    public function test_chat_send_melakukan_mirror_realtime_ke_firestore(): void
    {
        $this->configureFakeFirebase(false);

        Http::fake([
            'https://oauth2.googleapis.com/token' => Http::response(['access_token' => 'fake-google-token', 'expires_in' => 3600], 200),
            'https://firestore.googleapis.com/*' => Http::response(['name' => 'ok'], 200),
            'https://fcm.googleapis.com/*' => Http::response(['name' => 'ok'], 200),
        ]);

        $mentor = $this->makeMentor('mentor.fbchat@umrah.ac.id', 20);
        $mentee = $this->makeUser('mentee.fbchat@umrah.ac.id', 'mentee');
        $mp = $mentee->menteeProfile;
        $mp->main_balance = 100;
        $mp->save();

        Sanctum::actingAs($mentee);
        $slot = $this->getJson('/api/mentors/'.$mentor->id)->assertOk()->json('mentor.next_slots')[0];
        $bookingId = $this->postJson('/api/bookings', [
            'mentor_id' => $mentor->id,
            'start_at' => $slot,
        ])->assertCreated()->json('booking.id');

        Sanctum::actingAs($mentor);
        $this->postJson("/api/bookings/{$bookingId}/confirm", [
            'meeting_url' => 'https://meet.google.com/xyz-abcd-efg',
        ])->assertOk();

        Sanctum::actingAs($mentee);
        $msgId = $this->postJson("/api/bookings/{$bookingId}/messages", [
            'body' => 'Halo kak, materi sudah siap.',
        ])->assertCreated()->json('message.id');

        Http::assertSent(fn ($req) => str_contains($req->url(), "/bookings/{$bookingId}/messages/{$msgId}"));
        Http::assertSent(fn ($req) => str_ends_with($req->url(), "/bookings/{$bookingId}"));
    }

    public function test_firebase_storage_upload_dan_download_berkas_terenkripsi_via_signed_url(): void
    {
        Storage::fake('local');
        $this->configureFakeFirebase(true);

        $cloudBucket = [];
        Http::fake([
            'https://oauth2.googleapis.com/token' => Http::response(['access_token' => 'fake-google-token', 'expires_in' => 3600], 200),
            'https://storage.googleapis.com/upload/storage/v1/b/*' => function ($request) use (&$cloudBucket) {
                parse_str((string) parse_url($request->url(), PHP_URL_QUERY), $q);
                $cloudBucket[$q['name'] ?? ''] = $request->body();

                return Http::response(['name' => $q['name'] ?? ''], 200);
            },
            'https://storage.googleapis.com/storage/v1/b/*' => function ($request) use (&$cloudBucket) {
                $path = (string) parse_url($request->url(), PHP_URL_PATH);
                $parts = explode('/o/', $path, 2);
                $objName = isset($parts[1]) ? rawurldecode($parts[1]) : '';
                if (! isset($cloudBucket[$objName])) {
                    return Http::response('Not found', 404);
                }

                return Http::response($cloudBucket[$objName], 200);
            },
        ]);

        $mentor = $this->makeMentor('mentor.fbstore@umrah.ac.id', 20);
        $verifier = $this->makeUser('verif.fbstore@umrah.ac.id', 'admin_verifikator', false);

        $pdfBytes = "%PDF-1.4\nDokumen Cloud Firebase Terenkripsi\n%%EOF";
        $encPath = EncryptedDocument::storeUploaded(
            UploadedFile::fake()->createWithContent('ktm-cloud.pdf', $pdfBytes),
            'verifications/'.$mentor->id
        );

        $this->assertArrayHasKey($encPath, $cloudBucket);
        // Pastikan yang tersimpan di cloud adalah ciphertext terenkripsi, bukan plaintext PDF
        $this->assertNotSame($pdfBytes, $cloudBucket[$encPath]);

        // Hapus salinan lokal untuk membuktikan pembacaan jatuh ke Firebase Storage dan tetap terdekripsi utuh
        Storage::delete($encPath);
        $this->assertFalse(Storage::exists($encPath));

        $sub = VerificationSubmission::create([
            'mentor_id' => $mentor->id,
            'document_type' => 'ktm',
            'document_path' => $encPath,
            'status' => 'menunggu',
        ]);

        Sanctum::actingAs($verifier);
        $signedUrl = $this->postJson('/api/files/signed-url', [
            'type' => 'verification',
            'id' => $sub->id,
        ])->assertOk()->json('url');

        $download = $this->get($signedUrl)->assertOk();
        $this->assertSame($pdfBytes, $download->getContent());
    }

    public function test_midtrans_sandbox_snap_creation_status_sync_dan_webhook_sha512(): void
    {
        $serverKey = 'SB-Mid-server-TestKey12345';
        config([
            'mentlify.midtrans.enabled' => true,
            'mentlify.midtrans.is_production' => false,
            'mentlify.midtrans.server_key' => $serverKey,
            'mentlify.midtrans.client_key' => 'SB-Mid-client-TestKey12345',
        ]);

        Http::fake([
            'https://app.sandbox.midtrans.com/snap/v1/transactions' => Http::response([
                'token' => 'snap-token-sandbox-001',
                'redirect_url' => 'https://app.sandbox.midtrans.com/snap/v4/redirection/snap-token-sandbox-001',
            ], 201),
            'https://api.sandbox.midtrans.com/v2/*/status' => function ($request) {
                $path = (string) parse_url($request->url(), PHP_URL_PATH);
                preg_match('#/v2/([^/]+)/status#', $path, $m);
                $orderNo = $m[1] ?? '';

                return Http::response([
                    'order_id' => $orderNo,
                    'transaction_id' => 'mid-tx-sync-001',
                    'transaction_status' => 'settlement',
                    'fraud_status' => 'accept',
                    'gross_amount' => '25000.00',
                    'status_code' => '200',
                ], 200);
            },
        ]);

        $mentee = $this->makeUser('mentee.midtrans@umrah.ac.id', 'mentee');
        Sanctum::actingAs($mentee);

        // 1. Create topup menghasilkan Snap Token & URL Midtrans Sandbox
        $created = $this->postJson('/api/wallet/topups', ['package_id' => 'P25'])
            ->assertCreated()
            ->json('topup');

        $this->assertSame('midtrans', $created['payment_provider']);
        $this->assertSame('snap-token-sandbox-001', $created['snap_token']);
        $this->assertStringContainsString('sandbox.midtrans.com', $created['payment_url']);
        $this->assertFalse($created['can_simulate_pay']);

        // 2. Webhook dengan signature salah ditolak 401
        $this->postJson('/api/webhooks/midtrans', [
            'order_id' => $created['order_no'],
            'status_code' => '200',
            'gross_amount' => '25000.00',
            'signature_key' => 'salah',
            'transaction_status' => 'settlement',
            'transaction_id' => 'mid-tx-001',
        ])->assertStatus(401);

        // 3. Webhook dengan gross_amount tidak cocok ditolak 422
        $badGross = '99000.00';
        $badSig = hash('sha512', $created['order_no'].'200'.$badGross.$serverKey);
        $this->postJson('/api/webhooks/midtrans', [
            'order_id' => $created['order_no'],
            'status_code' => '200',
            'gross_amount' => $badGross,
            'signature_key' => $badSig,
            'transaction_status' => 'settlement',
            'transaction_id' => 'mid-tx-bad',
        ])->assertStatus(422);

        // 4. Webhook valid memproses topup & idempoten pada pengiriman ganda
        $validGross = '25000.00';
        $validSig = hash('sha512', $created['order_no'].'200'.$validGross.$serverKey);
        $this->postJson('/api/webhooks/midtrans', [
            'order_id' => $created['order_no'],
            'status_code' => '200',
            'gross_amount' => $validGross,
            'signature_key' => $validSig,
            'transaction_status' => 'settlement',
            'fraud_status' => 'accept',
            'transaction_id' => 'mid-tx-001',
        ])->assertOk()->assertJsonPath('status', 'processed');

        $this->assertSame(25, (int) $mentee->menteeProfile->fresh()->main_balance);
        $this->assertSame(2, (int) $mentee->menteeProfile->fresh()->promo_balance);

        // Duplicate webhook idempotency
        $this->postJson('/api/webhooks/midtrans', [
            'order_id' => $created['order_no'],
            'status_code' => '200',
            'gross_amount' => $validGross,
            'signature_key' => $validSig,
            'transaction_status' => 'settlement',
            'transaction_id' => 'mid-tx-001',
        ])->assertOk()->assertJsonPath('status', 'already_processed');

        $this->assertSame(25, (int) $mentee->menteeProfile->fresh()->main_balance);

        // 5. Uji status sync langsung di GET /api/wallet/topups/{id} (tanpa ngrok di localhost!)
        Sanctum::actingAs($mentee);
        $created2 = $this->postJson('/api/wallet/topups', ['package_id' => 'P25'])
            ->assertCreated()
            ->json('topup');

        $synced = $this->getJson('/api/wallet/topups/'.$created2['id'])
            ->assertOk()
            ->json('topup');

        $this->assertSame('success', $synced['status']);
        $this->assertSame(50, (int) $mentee->menteeProfile->fresh()->main_balance);
        $this->assertSame(4, (int) $mentee->menteeProfile->fresh()->promo_balance);
    }
}
