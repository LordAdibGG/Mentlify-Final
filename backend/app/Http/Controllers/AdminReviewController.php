<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\HandlesRuleErrors;
use App\Services\ReviewService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AdminReviewController extends Controller
{
    use HandlesRuleErrors;

    public function __construct(private ReviewService $reviews)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'status' => ['nullable', 'in:tampil,disembunyikan'],
            'reported' => ['nullable', 'boolean'],
            'q' => ['nullable', 'string', 'max:100'],
            'mentor_id' => ['nullable', 'integer'],
            'rating' => ['nullable', 'integer', 'between:1,5'],
        ]);

        $q = DB::table('reviews')
            ->orderByRaw('CASE WHEN reported_at IS NOT NULL THEN 0 ELSE 1 END')
            ->orderByDesc('id');

        foreach (['status', 'mentor_id', 'rating'] as $f) {
            if (! empty($data[$f])) {
                $q->where($f, $data[$f]);
            }
        }

        if ($request->boolean('reported')) {
            $q->whereNotNull('reported_at');
        }

        if (! empty($data['q'])) {
            $term = trim($data['q']);
            $like = '%'.str_replace(['%', '_'], ['\\%', '\\_'], $term).'%';
            $matchingUsers = DB::table('users')->where('name', 'like', $like)->pluck('id');
            $cleanId = ctype_digit(ltrim($term, '#')) ? (int) ltrim($term, '#') : null;

            $q->where(function ($w) use ($like, $matchingUsers, $cleanId) {
                $w->where('comment', 'like', $like);
                if ($matchingUsers->isNotEmpty()) {
                    $w->orWhereIn('mentee_id', $matchingUsers)->orWhereIn('mentor_id', $matchingUsers);
                }
                if ($cleanId !== null) {
                    $w->orWhere('booking_id', $cleanId);
                }
            });
        }

        $page = $q->paginate(20);
        $userIds = collect($page->items())->flatMap(fn ($r) => [$r->mentor_id, $r->mentee_id, $r->reported_by])->filter()->unique();
        $names = $userIds->isEmpty() ? collect() : DB::table('users')->whereIn('id', $userIds)->pluck('name', 'id');

        $menteeIds = collect($page->items())->pluck('mentee_id')->unique();
        $hiddenCounts = $menteeIds->isEmpty()
            ? collect()
            : DB::table('reviews')
                ->whereIn('mentee_id', $menteeIds)
                ->where('status', 'disembunyikan')
                ->selectRaw('mentee_id, COUNT(*) as c')
                ->groupBy('mentee_id')
                ->pluck('c', 'mentee_id');

        $openAccountReviews = $menteeIds->isEmpty()
            ? collect()
            : DB::table('account_reviews')
                ->whereIn('user_id', $menteeIds)
                ->where('trigger_type', 'ulasan_melanggar')
                ->where('status', 'terbuka')
                ->pluck('user_id')
                ->flip();

        return response()->json([
            'data' => collect($page->items())->map(fn ($r) => $this->reviews->present($r, false) + [
                'mentor' => ['id' => (int) $r->mentor_id, 'name' => $names[$r->mentor_id] ?? null],
                'mentee' => ['id' => (int) $r->mentee_id, 'name' => $names[$r->mentee_id] ?? null],
                'reporter' => $r->reported_by ? ['id' => (int) $r->reported_by, 'name' => $names[$r->reported_by] ?? null] : null,
                'mentee_hidden_count' => (int) ($hiddenCounts[$r->mentee_id] ?? 0),
                'has_open_account_review' => $openAccountReviews->has($r->mentee_id),
                'moderation_note' => $r->moderation_note,
            ])->values(),
            'meta' => $this->pageMeta($page),
        ]);
    }

    public function hide(Request $request, int $id): JsonResponse
    {
        $data = $request->validate(['note' => ['required', 'string', 'min:5', 'max:500']]);

        return $this->run(fn () => response()->json([
            'message' => 'Ulasan disembunyikan.',
            'review' => $this->reviews->present($this->reviews->moderate($request->user(), $id, 'disembunyikan', $data['note']), false),
        ]));
    }

    public function restore(Request $request, int $id): JsonResponse
    {
        $data = $request->validate(['note' => ['nullable', 'string', 'max:500']]);

        return $this->run(fn () => response()->json([
            'message' => 'Ulasan ditampilkan kembali.',
            'review' => $this->reviews->present($this->reviews->moderate($request->user(), $id, 'tampil', $data['note'] ?? null), false),
        ]));
    }
}
