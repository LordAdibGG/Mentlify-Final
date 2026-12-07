<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\EmailVerification;
use App\Models\MentorProfile;
use App\Models\Topup;
use App\Models\User;
use App\Models\VerificationSubmission;
use App\Notifications\VerifyEmailNotification;
use App\Services\PayoutService;
use App\Services\RefreshTokenService;
use App\Support\EncryptedDocument;
use Database\Seeders\AdminSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AuditSecurityFixesTest extends TestCase
{
    use RefreshDatabase;

    private function makeUser(string $email, string $role, string $password = 'Passw0rdA'): User
    {
        $u = new User();
        $u->name = ucfirst(explode('@', $email)[0]).' User';
        $u->email = strtolower($email);
        $u->password = $password;
        $u->campus = 'UMRAH';
        $u->role = $role;
        $u->account_status = 'active';
        $u->email_verified_at = now();
        $u->save();
        $u->menteeProfile()->firstOrCreate([]);

        return $u;
    }

    public function test_c01_admin_dinonaktifkan_berstatus_blocked_dan_tidak_bisa_login_atau_unduh_berkas(): void
    {
        Storage::fake();

        $super = $this->makeUser('super.sec@umrah.ac.id', 'super_admin');
        $verif = $this->makeUser('verif.sec@umrah.ac.id', 'admin_verifikator');
        $calon = $this->makeUser('calon.sec@student.umrah.ac.id', 'mentee');
        $calon->mentorProfile()->firstOrCreate([]);

        $path = EncryptedDocument::storeUploaded(
            UploadedFile::fake()->createWithContent('ktm.pdf', '%PDF-1.4 SECRET-KTM'),
            'verification/'.$calon->id
        );
        $sub = VerificationSubmission::create([
            'mentor_id' => $calon->id,
            'document_type' => 'ktm',
            'document_path' => $path,
            'status' => 'menunggu',
        ]);

        // Super admin menonaktifkan verifikator -> wajib menjadi 'blocked'
        Sanctum::actingAs($super);
        $this->postJson('/api/admin/admins/'.$verif->id.'/toggle')
            ->assertOk()
            ->assertJsonPath('account_status', 'blocked');

        // Admin nonaktif ditolak login (403)
        $this->postJson('/api/login', [
            'email' => $verif->email,
            'password' => 'Passw0rdA',
        ])->assertForbidden();

        // Bahkan jika status admin terlanjur 'suspended', middleware tetap menolak GET / signed-url untuk role admin
        $verif->account_status = 'suspended';
        $verif->save();

        Sanctum::actingAs($verif->fresh());
        $this->getJson('/api/admin/verifications')->assertForbidden();
        $this->postJson('/api/files/signed-url', ['type' => 'verification', 'id' => $sub->id])
            ->assertForbidden();
    }

    public function test_c02_midtrans_capture_fraud_deny_ditolak_sebagai_expired_bukan_lunas(): void
    {
        config([
            'mentlify.midtrans.enabled' => true,
            'mentlify.midtrans.server_key' => 'SB-Mid-server-TESTKEY',
            'mentlify.midtrans.client_key' => 'SB-Mid-client-TESTKEY',
        ]);

        $mentee = $this->makeUser('mentee.fraud@student.umrah.ac.id', 'mentee');
        $topup = Topup::create([
            'user_id' => $mentee->id,
            'order_no' => 'ORD-FRAUD-001',
            'package_id' => 'P50',
            'amount_idr' => 50000,
            'coins_main' => 50,
            'coins_bonus' => 5,
            'status' => 'pending',
            'payment_provider' => 'midtrans',
            'expires_at' => now()->addHours(24),
        ]);

        $gross = '50000.00';
        $statusCode = '200';
        $sig = hash('sha512', $topup->order_no.$statusCode.$gross.'SB-Mid-server-TESTKEY');

        $this->postJson('/api/webhooks/midtrans', [
            'order_id' => $topup->order_no,
            'status_code' => $statusCode,
            'gross_amount' => $gross,
            'signature_key' => $sig,
            'transaction_status' => 'capture',
            'fraud_status' => 'deny',
            'transaction_id' => 'midtrans-tx-deny-1',
        ])->assertOk()->assertJsonPath('status', 'expired');

        $this->assertSame('expired', $topup->fresh()->status);
        $this->assertSame(0, (int) $mentee->menteeProfile->fresh()->main_balance);
    }

    public function test_c03_admin_seeder_tidak_menimpa_password_atau_status_admin_yang_sudah_ada(): void
    {
        $existing = $this->makeUser('super.custom@umrah.ac.id', 'super_admin', 'MyCustomStr0ngPass');
        $existing->account_status = 'blocked';
        $existing->save();

        $this->seed(AdminSeeder::class);

        $reloaded = $existing->fresh();
        $this->assertSame('super.custom@umrah.ac.id', $reloaded->email);
        $this->assertSame('blocked', $reloaded->account_status);
        $this->assertTrue(Hash::check('MyCustomStr0ngPass', $reloaded->password));
    }

    public function test_h02_ubah_password_mencabut_token_dan_refresh_token_perangkat_lain(): void
    {
        $user = $this->makeUser('ganti.pw@student.umrah.ac.id', 'mentee', 'OldPassw0rd1');

        $otherToken = $user->createToken('device-b')->plainTextToken;
        $otherTokenId = (int) explode('|', $otherToken)[0];
        $oldRefresh = app(RefreshTokenService::class)->issue($user)['refresh_token'];

        $current = $user->createToken('device-a');
        $res = $this->withHeader('Authorization', 'Bearer '.$current->plainTextToken)
            ->putJson('/api/me/password', [
                'current_password' => 'OldPassw0rd1',
                'password' => 'NewPassw0rd2',
                'password_confirmation' => 'NewPassw0rd2',
            ])
            ->assertOk();

        $this->assertNotEmpty($res->json('refresh_token'));
        $this->assertDatabaseMissing('personal_access_tokens', ['id' => $otherTokenId]);
        $this->assertDatabaseHas('personal_access_tokens', ['id' => $current->accessToken->id]);

        // Refresh token lama perangkat lain sudah dicabut
        $this->postJson('/api/refresh', ['refresh_token' => $oldRefresh])
            ->assertUnauthorized();
    }

    public function test_h03_tautan_verifikasi_email_menggunakan_config_app_url_bukan_host_header(): void
    {
        Notification::fake();
        config(['app.url' => 'https://api.mentlify.umrah.ac.id']);

        $user = $this->makeUser('host.inj@student.umrah.ac.id', 'mentee');
        $url = EmailVerification::sendTo($user);

        $this->assertStringStartsWith('https://api.mentlify.umrah.ac.id/api/email/verify/', $url);
        Notification::assertSentTo($user, VerifyEmailNotification::class);
    }

    public function test_h04_simulate_pay_ditolak_404_ketika_midtrans_aktif(): void
    {
        config([
            'mentlify.midtrans.enabled' => true,
            'mentlify.midtrans.server_key' => 'SB-Mid-server-TESTKEY',
            'mentlify.midtrans.client_key' => 'SB-Mid-client-TESTKEY',
        ]);

        $mentee = $this->makeUser('mentee.sim@student.umrah.ac.id', 'mentee');
        $topup = Topup::create([
            'user_id' => $mentee->id,
            'order_no' => 'ORD-SIM-001',
            'package_id' => 'P50',
            'amount_idr' => 50000,
            'coins_main' => 50,
            'coins_bonus' => 5,
            'status' => 'pending',
            'payment_provider' => 'midtrans',
            'expires_at' => now()->addHours(24),
        ]);

        Sanctum::actingAs($mentee);
        $this->postJson('/api/wallet/topups/'.$topup->id.'/simulate-pay')->assertNotFound();
    }

    public function test_m02_conversations_menyembunyikan_meeting_url_sebelum_jendela_checkin(): void
    {
        $mentee = $this->makeUser('mentee.chat@student.umrah.ac.id', 'mentee');
        $mentor = $this->makeUser('mentor.chat@student.umrah.ac.id', 'mentor');

        Booking::create([
            'mentee_id' => $mentee->id,
            'mentor_id' => $mentor->id,
            'start_at' => now()->addHours(5),
            'end_at' => now()->addHours(6),
            'price' => 20,
            'status' => 'dikonfirmasi',
            'meeting_url' => 'https://meet.google.com/secret-link',
            'active_slot' => 1,
        ]);

        Sanctum::actingAs($mentee);
        $conv = $this->getJson('/api/chat/conversations')->assertOk()->json('conversations.0');
        $this->assertNull($conv['meeting_url']);
    }

    public function test_m05_store_admin_mewajibkan_password_kuat_dan_m09_ubah_nama_rekening_reset_verifikasi(): void
    {
        $super = $this->makeUser('super.pw@umrah.ac.id', 'super_admin');
        Sanctum::actingAs($super);

        $this->postJson('/api/admin/admins', [
            'name' => 'Admin Lemah',
            'email' => 'lemah@umrah.ac.id',
            'role' => 'admin_keuangan',
            'password' => '12345678',
        ])->assertUnprocessable()->assertJsonValidationErrors(['password']);

        // M-09: ubah nama pemilik rekening mereset is_verified
        $mentor = $this->makeUser('mentor.bank@student.umrah.ac.id', 'mentor');
        $mp = new MentorProfile();
        $mp->user_id = $mentor->id;
        $mp->mentor_type = 'mahasiswa';
        $mp->verification_status = 'disetujui';
        $mp->save();

        $svc = app(PayoutService::class);
        $svc->saveBankAccount($mentor, 'bank', 'BCA', 'Nama Asli', '1234567890');
        DB::table('mentor_bank_accounts')->where('mentor_id', $mentor->id)->update(['is_verified' => true, 'verified_at' => now()]);

        $res = $svc->saveBankAccount($mentor, 'bank', 'BCA', 'Nama Diubah', '1234567890');
        $this->assertFalse($res['bank_account']['is_verified']);
    }
}
