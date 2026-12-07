<?php

namespace App\Http\Controllers;

use App\Models\VerificationSubmission;
use App\Services\AuditLogger;
use App\Services\NotificationService;
use App\Support\EncryptedDocument;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AdminAccountReviewController extends Controller
{
    public function __construct(private AuditLogger $audit, private NotificationService $notify)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'status' => ['nullable', 'in:terbuka,selesai,semua'],
        ]);

        $status = $data['status'] ?? 'terbuka';

        $q = DB::table('account_reviews as ar')
            ->join('users as u', 'u.id', '=', 'ar.user_id')
            ->orderByRaw("CASE WHEN ar.status = 'terbuka' THEN 0 ELSE 1 END")
            ->orderByDesc('ar.id')
            ->select([
                'ar.*',
                'u.name as user_name',
                'u.email as user_email',
                'u.role as user_role',
                'u.campus as user_campus',
                'u.prodi as user_prodi',
                'u.avatar_id as user_avatar_id',
                'u.account_status as user_account_status',
            ]);

        if ($status !== 'semua') {
            $q->where('ar.status', $status);
        }

        $rows = $q->limit(50)->get();
        $userIds = $rows->pluck('user_id')->unique()->all();

        $violationsByUser = empty($userIds)
            ? collect()
            : DB::table('mentor_violations')
                ->whereIn('mentor_id', $userIds)
                ->orderByDesc('id')
                ->get(['id', 'mentor_id', 'booking_id', 'type', 'note', 'created_at'])
                ->groupBy('mentor_id');

        $hiddenReviewsByUser = empty($userIds)
            ? collect()
            : DB::table('reviews')
                ->whereIn('mentee_id', $userIds)
                ->where('status', 'disembunyikan')
                ->selectRaw('mentee_id, COUNT(*) as c')
                ->groupBy('mentee_id')
                ->pluck('c', 'mentee_id');

        $openDisputesByUser = empty($userIds)
            ? collect()
            : DB::table('disputes as d')
                ->join('bookings as b', 'b.id', '=', 'd.booking_id')
                ->where('d.status', '!=', 'diputus')
                ->where(fn ($w) => $w->whereIn('b.mentor_id', $userIds)->orWhereIn('b.mentee_id', $userIds))
                ->get(['d.id', 'b.mentor_id', 'b.mentee_id']);

        $hasSubmissionByUser = empty($userIds)
            ? collect()
            : VerificationSubmission::whereIn('mentor_id', $userIds)
                ->select('mentor_id')
                ->distinct()
                ->pluck('mentor_id')
                ->flip();

        return response()->json([
            'data' => $rows->map(function ($r) use ($violationsByUser, $hiddenReviewsByUser, $openDisputesByUser, $hasSubmissionByUser) {
                $uid = (int) $r->user_id;
                $allViolations = $violationsByUser->get($uid, collect());
                $vList = $allViolations->take(10)->values();
                $openDisputeCount = $openDisputesByUser->filter(fn ($d) => (int) $d->mentor_id === $uid || (int) $d->mentee_id === $uid)->count();

                return [
                    'id' => (int) $r->id,
                    'trigger_type' => $r->trigger_type,
                    'status' => $r->status,
                    'summary' => $r->summary,
                    'decision' => $r->decision,
                    'decision_note' => $r->decision_note,
                    'reviewed_at' => $this->iso($r->reviewed_at),
                    'created_at' => $this->iso($r->created_at),
                    'user' => [
                        'id' => $uid,
                        'name' => $r->user_name,
                        'email' => $r->user_email,
                        'role' => $r->user_role,
                        'campus' => $r->user_campus,
                        'prodi' => $r->user_prodi,
                        'avatar_id' => $r->user_avatar_id,
                        'account_status' => $r->user_account_status,
                    ],
                    'stats' => [
                        'violations_count' => $allViolations->count(),
                        'hidden_reviews_count' => (int) ($hiddenReviewsByUser[$uid] ?? 0),
                        'open_disputes_count' => $openDisputeCount,
                    ],
                    'violations' => $vList->map(fn ($v) => [
                        'id' => (int) $v->id,
                        'booking_id' => $v->booking_id ? (int) $v->booking_id : null,
                        'type' => $v->type,
                        'note' => $v->note,
                        'created_at' => $this->iso($v->created_at),
                    ])->all(),
                    'has_verification_document' => $r->status === 'terbuka' && $hasSubmissionByUser->has($uid),
                ];
            })->values(),
        ]);
    }

    public function document(Request $request, int $id)
    {
        $ar = DB::table('account_reviews')->find($id);
        if (! $ar) {
            return response()->json(['message' => 'Peninjauan akun tidak ditemukan.'], 404);
        }

        if ($ar->status !== 'terbuka') {
            return response()->json(['message' => 'Dokumen verifikasi hanya dapat dilihat selama peninjauan akun berstatus terbuka.'], 403);
        }

        $sub = VerificationSubmission::where('mentor_id', $ar->user_id)->latest('id')->first();
        if (! $sub || ! $sub->document_path || ! EncryptedDocument::exists($sub->document_path)) {
            return response()->json(['message' => 'Dokumen verifikasi tidak ditemukan untuk pengguna ini.'], 404);
        }

        $this->audit->record($request->user(), 'account_review.lihat_dokumen', 'account_review', $id, [
            'user_id' => (int) $ar->user_id,
            'submission_id' => (int) $sub->id,
        ]);

        return EncryptedDocument::decryptResponse($sub->document_path);
    }

    public function decide(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'decision' => ['required', 'in:tidak_ada_tindakan,peringatan,rekomendasi_tangguhkan,rekomendasi_blokir'],
            'note' => ['required', 'string', 'min:10', 'max:2000'],
        ], [
            'note.required' => 'Catatan peninjauan wajib diisi.',
            'note.min' => 'Catatan peninjauan minimal 10 karakter.',
        ]);

        $outcome = DB::transaction(function () use ($request, $id, $data) {
            $ar = DB::table('account_reviews')->where('id', $id)->lockForUpdate()->first();
            if (! $ar) {
                return 404;
            }
            if ($ar->status !== 'terbuka') {
                return 409;
            }

            $now = now();
            DB::table('account_reviews')->where('id', $id)->update([
                'status' => 'selesai',
                'decision' => $data['decision'],
                'decision_note' => $data['note'],
                'reviewed_by' => $request->user()->id,
                'reviewed_at' => $now,
                'updated_at' => $now,
            ]);

            $this->audit->record($request->user(), 'account_review.selesai', 'account_review', $id, [
                'user_id' => (int) $ar->user_id,
                'trigger_type' => $ar->trigger_type,
                'decision' => $data['decision'],
                'note' => mb_substr($data['note'], 0, 500),
            ]);

            if ($data['decision'] === 'peringatan') {
                $this->notify->send(
                    (int) $ar->user_id,
                    'peringatan_akun',
                    'Peringatan kepatuhan akun',
                    'Trust & Safety Admin menerbitkan peringatan terkait '.$ar->trigger_type.': '.mb_substr($data['note'], 0, 200),
                    ['account_review_id' => $id]
                );
            } elseif (in_array($data['decision'], ['rekomendasi_tangguhkan', 'rekomendasi_blokir'], true)) {
                $this->notify->sendToRole(
                    'super_admin',
                    'rekomendasi_akun',
                    'Rekomendasi tindakan akun',
                    'Trust & Safety Admin merekomendasikan '.str_replace('_', ' ', $data['decision']).' untuk pengguna #'.$ar->user_id.'.',
                    ['account_review_id' => $id, 'user_id' => (int) $ar->user_id, 'decision' => $data['decision']]
                );
            }

            return DB::table('account_reviews')->find($id);
        });

        if ($outcome === 404) {
            return response()->json(['message' => 'Peninjauan akun tidak ditemukan.'], 404);
        }
        if ($outcome === 409) {
            return response()->json(['message' => 'Peninjauan akun ini sudah diselesaikan.'], 409);
        }

        return response()->json([
            'message' => 'Peninjauan akun diselesaikan.',
            'account_review' => $outcome,
        ]);
    }

    private function iso($value): ?string
    {
        return $value ? \Carbon\Carbon::parse($value)->utc()->toIso8601String() : null;
    }
}
