<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\HandlesRuleErrors;
use App\Models\User;
use App\Services\AccountService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class AdminUserController extends Controller
{
    use HandlesRuleErrors;

    public function __construct(private AccountService $accounts)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'role' => ['nullable', 'in:mentee,mentor'],
            'status' => ['nullable', 'in:pending,active,suspended,blocked,deleted'],
            'q' => ['nullable', 'string', 'max:100'],
        ]);

        $q = User::whereIn('role', ['mentee', 'mentor'])->orderByDesc('id');

        if (! empty($data['role'])) {
            $q->where('role', $data['role']);
        }

        if (! empty($data['status'])) {
            $q->where('account_status', $data['status']);
        }

        if (! empty($data['q'])) {
            $like = '%'.str_replace(['%', '_'], ['\\%', '\\_'], $data['q']).'%';
            $q->where(fn ($w) => $w
                ->where('name', 'like', $like)
                ->orWhere('email', 'like', $like)
                ->orWhere('prodi', 'like', $like)
                ->orWhere('campus', 'like', $like)
                ->orWhere('role', 'like', $like));
        }

        $page = $q->paginate(20);
        $ids = collect($page->items())->pluck('id');

        $violations = $ids->isEmpty()
            ? collect()
            : DB::table('mentor_violations')->whereIn('mentor_id', $ids)
                ->selectRaw('mentor_id, COUNT(*) AS n')->groupBy('mentor_id')->pluck('n', 'mentor_id');

        $violations30d = $ids->isEmpty()
            ? collect()
            : DB::table('mentor_violations')
                ->whereIn('mentor_id', $ids)
                ->where('created_at', '>=', now()->subDays(30))
                ->selectRaw('mentor_id, COUNT(*) AS n')
                ->groupBy('mentor_id')
                ->pluck('n', 'mentor_id');

        $latestReviews = collect();
        if ($ids->isNotEmpty() && Schema::hasTable('account_reviews')) {
            $reviews = DB::table('account_reviews')
                ->whereIn('user_id', $ids)
                ->orderByDesc('id')
                ->get(['id', 'user_id', 'trigger_type', 'status', 'summary', 'decision', 'reviewed_at']);
            foreach ($reviews as $rev) {
                if (! $latestReviews->has($rev->user_id)) {
                    $latestReviews->put($rev->user_id, [
                        'id' => (int) $rev->id,
                        'trigger_type' => $rev->trigger_type,
                        'status' => $rev->status,
                        'summary' => $rev->summary,
                        'decision' => $rev->decision,
                    ]);
                }
            }
        }

        return response()->json([
            'data' => collect($page->items())->map(fn (User $u) => $this->present($u) + [
                'violations' => (int) ($violations[$u->id] ?? 0),
                'violations_30d' => (int) ($violations30d[$u->id] ?? 0),
                'account_review' => $latestReviews->get($u->id),
            ])->values(),
            'meta' => $this->pageMeta($page),
        ]);
    }

    public function show(int $id): JsonResponse
    {
        $u = User::whereIn('role', ['mentee', 'mentor'])->find($id);

        if (! $u) {
            return response()->json(['message' => 'Pengguna tidak ditemukan.'], 404);
        }

        $mentor = DB::table('mentor_profiles')->where('user_id', $id)->first();

        return response()->json([
            'user' => $this->present($u) + [
                'mentor' => $mentor ? [
                    'verification_status' => $mentor->verification_status,
                    'rating_avg' => (float) $mentor->rating_avg,
                    'rating_count' => (int) $mentor->rating_count,
                    'completed_sessions' => (int) $mentor->completed_sessions,
                ] : null,
                'bookings_as_mentee' => DB::table('bookings')->where('mentee_id', $id)->count(),
                'bookings_as_mentor' => DB::table('bookings')->where('mentor_id', $id)->count(),
                'active_bookings' => DB::table('bookings')
                    ->where(fn ($q) => $q->where('mentee_id', $id)->orWhere('mentor_id', $id))
                    ->whereIn('status', \App\Models\Booking::ACTIVE)->count(),
                'violations' => DB::table('mentor_violations')->where('mentor_id', $id)->orderByDesc('id')->limit(10)
                    ->get(['id', 'type', 'booking_id', 'note', 'created_at']),
            ],
        ]);
    }

    public function status(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'status' => ['required', 'in:active,suspended,blocked'],
            'reason' => ['nullable', 'string', 'max:500'],
            'balance_disposition' => ['nullable', 'string', 'max:500'],
        ]);

        return $this->run(function () use ($request, $id, $data) {
            $r = $this->accounts->setStatus(
                $request->user(),
                $id,
                $data['status'],
                $data['reason'] ?? null,
                $data['balance_disposition'] ?? null
            );

            return response()->json([
                'message' => 'Status akun diubah menjadi '.$data['status'].'.',
                'user' => $this->present($r['user']),
                'previous_status' => $r['from'],
                'cancelled_bookings' => $r['cancelled_bookings'] ?? 0,
                'active_bookings' => $r['active_bookings'],
            ]);
        });
    }

    private function present(User $u): array
    {
        return [
            'id' => (int) $u->id,
            'name' => $u->name,
            'email' => $u->email,
            'role' => $u->role,
            'campus' => $u->campus,
            'prodi' => $u->prodi,
            'account_status' => $u->account_status,
            'created_at' => $u->created_at?->utc()->toIso8601String(),
        ];
    }
}
