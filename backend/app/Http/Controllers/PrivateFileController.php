<?php

namespace App\Http\Controllers;

use App\Models\Booking;
use App\Models\User;
use App\Models\VerificationSubmission;
use App\Services\AuditLogger;
use App\Support\EncryptedDocument;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Symfony\Component\HttpFoundation\Response;

class PrivateFileController extends Controller
{
    private const ALLOWED_TYPES = [
        'verification',
        'verification_cv',
        'verification_transcript',
        'account_review',
        'dispute_note',
        'chat_message',
    ];

    public function __construct(private AuditLogger $audit)
    {
    }

    public function issueSignedUrl(Request $request): JsonResponse
    {
        $data = $request->validate([
            'type' => ['required', 'in:'.implode(',', self::ALLOWED_TYPES)],
            'id' => ['required', 'integer', 'min:1'],
        ]);

        $type = $data['type'];
        $id = (int) $data['id'];

        $resolved = $this->resolveResource($request->user(), $type, $id);
        if (! $resolved['ok']) {
            return response()->json([
                'message' => $resolved['message'],
                'code' => $resolved['code'],
            ], $resolved['status']);
        }

        $ttlMinutes = max(1, (int) config('mentlify.signed_url_ttl_minutes', 5));
        $expiresAt = now()->addMinutes($ttlMinutes);

        $url = URL::temporarySignedRoute(
            'files.download',
            $expiresAt,
            [
                'type' => $type,
                'id' => $id,
                'uid' => (int) $request->user()->id,
            ],
            false
        );

        return response()->json([
            'url' => $url,
            'expires_at' => $expiresAt->utc()->toIso8601String(),
            'expires_in' => $ttlMinutes * 60,
        ]);
    }

    public function download(Request $request): Response
    {
        if (! $request->hasValidRelativeSignature()) {
            return response()->json([
                'message' => 'Tautan unduhan tidak valid atau sudah kedaluwarsa.',
                'code' => 'signed_url_invalid',
            ], 403);
        }

        $type = (string) $request->query('type', '');
        $id = (int) $request->query('id', 0);
        $uid = (int) $request->query('uid', 0);

        if (! in_array($type, self::ALLOWED_TYPES, true) || $id < 1) {
            return response()->json([
                'message' => 'Parameter berkas tidak valid.',
                'code' => 'signed_url_invalid',
            ], 422);
        }

        $user = $request->user();
        if ($uid !== (int) $user->id) {
            return response()->json([
                'message' => 'Tautan unduhan ini tidak berlaku untuk akun Anda.',
                'code' => 'signed_url_user_mismatch',
            ], 403);
        }

        $resolved = $this->resolveResource($user, $type, $id);
        if (! $resolved['ok']) {
            return response()->json([
                'message' => $resolved['message'],
                'code' => $resolved['code'],
            ], $resolved['status']);
        }

        $this->audit->record(
            $user,
            'berkas.unduh_signed',
            $resolved['target_type'],
            $resolved['target_id'],
            array_merge(['file_type' => $type, 'via' => 'signed_url'], $resolved['meta'])
        );

        if ($resolved['encrypted']) {
            return EncryptedDocument::decryptResponse($resolved['path']);
        }

        return Storage::response(
            $resolved['path'],
            $resolved['filename'],
            [
                'Cache-Control' => 'private, no-store',
                'X-Content-Type-Options' => 'nosniff',
            ]
        );
    }

    private function resolveResource(User $user, string $type, int $id): array
    {
        $uid = (int) $user->id;

        if (in_array($type, ['verification', 'verification_cv', 'verification_transcript'], true)) {
            if (! in_array($user->role, ['admin_verifikator', 'super_admin'], true)) {
                return ['ok' => false, 'status' => 403, 'code' => 'akses_ditolak', 'message' => 'Tidak memiliki akses ke dokumen verifikasi.'];
            }

            $submission = VerificationSubmission::find($id);
            $docPath = match ($type) {
                'verification_cv' => $submission?->cv_path,
                'verification_transcript' => $submission?->transcript_path,
                default => $submission?->document_path,
            };

            if (! $submission || ! $docPath || ! EncryptedDocument::exists($docPath)) {
                return ['ok' => false, 'status' => 404, 'code' => 'berkas_tidak_ada', 'message' => 'Berkas tidak ditemukan.'];
            }

            return [
                'ok' => true,
                'path' => $docPath,
                'filename' => match ($type) {
                    'verification_cv' => 'cv-calon-mentor',
                    'verification_transcript' => 'transkrip-calon-mentor',
                    default => 'dokumen-verifikasi',
                },
                'encrypted' => true,
                'target_type' => 'verification_submission',
                'target_id' => (int) $submission->id,
                'meta' => ['mentor_id' => (int) $submission->mentor_id],
            ];
        }

        if ($type === 'account_review') {
            if (! in_array($user->role, ['admin_sengketa', 'super_admin'], true)) {
                return ['ok' => false, 'status' => 403, 'code' => 'akses_ditolak', 'message' => 'Tidak memiliki akses ke dokumen peninjauan akun.'];
            }

            $ar = DB::table('account_reviews')->find($id);
            if (! $ar) {
                return ['ok' => false, 'status' => 404, 'code' => 'tidak_ada', 'message' => 'Peninjauan akun tidak ditemukan.'];
            }

            if ($ar->status !== 'terbuka') {
                return ['ok' => false, 'status' => 403, 'code' => 'peninjauan_ditutup', 'message' => 'Dokumen verifikasi hanya dapat dilihat selama peninjauan akun berstatus terbuka.'];
            }

            $sub = VerificationSubmission::where('mentor_id', $ar->user_id)->latest('id')->first();
            if (! $sub || ! $sub->document_path || ! EncryptedDocument::exists($sub->document_path)) {
                return ['ok' => false, 'status' => 404, 'code' => 'berkas_tidak_ada', 'message' => 'Dokumen verifikasi tidak ditemukan untuk pengguna ini.'];
            }

            return [
                'ok' => true,
                'path' => $sub->document_path,
                'filename' => 'dokumen-peninjauan',
                'encrypted' => true,
                'target_type' => 'account_review',
                'target_id' => (int) $ar->id,
                'meta' => ['user_id' => (int) $ar->user_id, 'submission_id' => (int) $sub->id],
            ];
        }

        if ($type === 'dispute_note') {
            $note = DB::table('dispute_notes')->find($id);
            if (! $note) {
                return ['ok' => false, 'status' => 404, 'code' => 'berkas_tidak_ada', 'message' => 'Lampiran tidak ditemukan.'];
            }

            $dispute = DB::table('disputes')->find($note->dispute_id);
            $booking = $dispute ? Booking::find($dispute->booking_id) : null;
            if (! $dispute || ! $booking) {
                return ['ok' => false, 'status' => 404, 'code' => 'tidak_ada', 'message' => 'Sengketa tidak ditemukan.'];
            }

            $isParticipant = in_array($uid, [(int) $booking->mentee_id, (int) $booking->mentor_id], true);
            $isDisputeAdmin = in_array($user->role, ['admin_sengketa', 'super_admin'], true);

            if (! $isParticipant && ! $isDisputeAdmin) {
                return ['ok' => false, 'status' => 403, 'code' => 'akses_ditolak', 'message' => 'Tidak memiliki akses ke lampiran sengketa ini.'];
            }

            if (! $note->attachment_path || ! Storage::exists($note->attachment_path)) {
                return ['ok' => false, 'status' => 404, 'code' => 'berkas_tidak_ada', 'message' => 'Lampiran tidak ditemukan.'];
            }

            return [
                'ok' => true,
                'path' => $note->attachment_path,
                'filename' => $note->attachment_name ?: 'bukti-sengketa',
                'encrypted' => false,
                'target_type' => 'dispute_note',
                'target_id' => (int) $note->id,
                'meta' => ['dispute_id' => (int) $dispute->id, 'booking_id' => (int) $booking->id],
            ];
        }

        // chat_message
        $msg = DB::table('chat_messages')->find($id);
        if (! $msg) {
            return ['ok' => false, 'status' => 404, 'code' => 'berkas_tidak_ada', 'message' => 'Berkas obrolan tidak ditemukan.'];
        }

        $booking = Booking::find($msg->booking_id);
        if (! $booking) {
            return ['ok' => false, 'status' => 404, 'code' => 'tidak_ada', 'message' => 'Percakapan tidak ditemukan.'];
        }

        $allowed = in_array($uid, [(int) $booking->mentee_id, (int) $booking->mentor_id], true);
        if (! $allowed && in_array($user->role, ['admin_sengketa', 'super_admin'], true)) {
            $allowed = in_array($booking->status, [Booking::STATUS_PENINJAUAN, 'refund_sengketa', 'dibatalkan_admin', 'selesai_admin'], true)
                || DB::table('disputes')->where('booking_id', $booking->id)->exists();
        }

        if (! $allowed) {
            return ['ok' => false, 'status' => 403, 'code' => 'akses_ditolak', 'message' => 'Tidak memiliki akses ke berkas obrolan.'];
        }

        if (! $msg->attachment_path || ! Storage::exists($msg->attachment_path)) {
            return ['ok' => false, 'status' => 404, 'code' => 'berkas_tidak_ada', 'message' => 'Berkas obrolan tidak ditemukan.'];
        }

        return [
            'ok' => true,
            'path' => $msg->attachment_path,
            'filename' => $msg->attachment_name ?: 'lampiran-obrolan',
            'encrypted' => false,
            'target_type' => 'chat_message',
            'target_id' => (int) $msg->id,
            'meta' => ['booking_id' => (int) $booking->id],
        ];
    }
}
