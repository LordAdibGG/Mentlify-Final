<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\HandlesRuleErrors;
use App\Services\ReviewService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ReviewController extends Controller
{
    use HandlesRuleErrors;

    public function __construct(private ReviewService $reviews)
    {
    }

    public function store(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'rating' => ['required', 'integer', 'between:1,5'],
            'comment' => ['nullable', 'string', 'max:'.(int) config('mentlify.review.comment_max')],
        ]);

        return $this->run(function () use ($request, $id, $data) {
            $r = $this->reviews->create($request->user(), $id, (int) $data['rating'], $data['comment'] ?? null);

            return response()->json(['message' => 'Terima kasih, ulasanmu tersimpan.', 'review' => $this->reviews->present($r)], 201);
        });
    }

    public function forMentor(int $id): JsonResponse
    {
        $m = DB::table('mentor_profiles')->where('user_id', $id)->where('verification_status', 'disetujui')->first();

        if (! $m) {
            return response()->json(['message' => 'Mentor tidak ditemukan.'], 404);
        }

        return $this->listFor($id, $m);
    }

    public function mine(Request $request): JsonResponse
    {
        $m = DB::table('mentor_profiles')->where('user_id', $request->user()->id)->first();

        return $this->listFor((int) $request->user()->id, $m);
    }

    public function report(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'reason' => ['nullable', 'string', 'max:300'],
        ]);

        $r = DB::table('reviews')->where('id', $id)->where('mentor_id', $request->user()->id)->first();
        if (! $r) {
            return response()->json(['message' => 'Ulasan tidak ditemukan.'], 404);
        }

        if ($r->reported_at !== null) {
            return response()->json(['message' => 'Ulasan ini sudah dilaporkan sebelumnya.'], 409);
        }

        DB::table('reviews')->where('id', $id)->update([
            'reported_by' => $request->user()->id,
            'reported_at' => now(),
            'report_reason' => isset($data['reason']) && trim($data['reason']) !== '' ? trim($data['reason']) : 'Dilaporkan oleh mentor.',
            'updated_at' => now(),
        ]);

        return response()->json(['message' => 'Ulasan dilaporkan ke Trust & Safety Admin.']);
    }

    public function mineMentee(Request $request): JsonResponse
    {
        $page = DB::table('reviews as r')
            ->join('users as m', 'm.id', '=', 'r.mentor_id')
            ->where('r.mentee_id', $request->user()->id)
            ->orderByDesc('r.id')
            ->select([
                'r.id',
                'r.booking_id',
                'r.mentor_id',
                'm.name as mentor_name',
                'r.rating',
                'r.comment',
                'r.status',
                'r.created_at',
            ])
            ->paginate(20);

        return response()->json([
            'data' => collect($page->items())->map(fn ($r) => [
                'id' => (int) $r->id,
                'booking_id' => (int) $r->booking_id,
                'mentor' => ['id' => (int) $r->mentor_id, 'name' => $r->mentor_name],
                'rating' => (int) $r->rating,
                'comment' => $r->comment,
                'status' => $r->status,
                'created_at' => $r->created_at ? \Carbon\Carbon::parse($r->created_at)->utc()->toIso8601String() : null,
            ])->values(),
            'meta' => $this->pageMeta($page),
        ]);
    }

    private function listFor(int $mentorId, $m): JsonResponse
    {
        $page = DB::table('reviews')->where('mentor_id', $mentorId)->where('status', 'tampil')->orderByDesc('id')->paginate(20);
        $rawDist = DB::table('reviews')
            ->where('mentor_id', $mentorId)
            ->where('status', 'tampil')
            ->selectRaw('rating, COUNT(*) as c')
            ->groupBy('rating')
            ->pluck('c', 'rating');
        $dist = collect([5, 4, 3, 2, 1])->mapWithKeys(fn ($s) => [(string) $s => (int) ($rawDist[$s] ?? 0)])->all();

        return response()->json([
            'summary' => [
                'rating_avg' => (float) ($m->rating_avg ?? 0),
                'rating_count' => (int) ($m->rating_count ?? 0),
                'is_new' => (int) ($m->rating_count ?? 0) < (int) config('mentlify.recommendation.new_mentor_reviews'),
                'distribution' => $dist,
            ],
            'data' => collect($page->items())->map(fn ($r) => $this->reviews->present($r))->values(),
            'meta' => $this->pageMeta($page),
        ]);
    }
}
