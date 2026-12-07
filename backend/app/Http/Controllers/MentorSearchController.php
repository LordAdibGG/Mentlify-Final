<?php

namespace App\Http\Controllers;

use App\Models\MentorProfile;
use App\Services\BadgeService;
use App\Services\SlotService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;

class MentorSearchController extends Controller
{
    public function __construct(private SlotService $slots, private BadgeService $badges)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'q' => ['nullable', 'string', 'max:100'],
            'topic' => ['nullable', 'string', 'max:100'],
            'day' => ['nullable', 'integer', 'between:1,7'],
            'max_rate' => ['nullable', 'integer', 'min:5', 'max:100'],
            'sort' => ['nullable', 'in:kecocokan,rating,tarif'],
            'all' => ['nullable', 'boolean'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'between:1,50'],
        ]);

        $user = $request->user();

        $query = $this->approvedMentors()->with(['user:id,name,campus,prodi,avatar_id', 'topics', 'availabilities']);

        if (! empty($data['q'])) {
            $q = '%'.$data['q'].'%';
            $query->where(function ($w) use ($q) {
                $w->whereHas('user', fn ($u) => $u->where('name', 'like', $q))
                    ->orWhereHas('topics', fn ($t) => $t->where('name', 'like', $q))
                    ->orWhere('bio', 'like', $q);
            });
        }

        if (! empty($data['topic'])) {
            $topic = $data['topic'];
            $query->whereHas('topics', fn ($t) => $t->where(fn ($x) => $x->where('name', $topic)->orWhere('category', $topic)));
        }

        if (! empty($data['day'])) {
            $day = (int) $data['day'];
            $query->whereHas('availabilities', fn ($a) => $a->where('day_of_week', $day));
        }

        if (! empty($data['max_rate'])) {
            $query->where('rate_per_session', '<=', (int) $data['max_rate']);
        }

        $menteeTopicIds = $this->menteeTopicIds($request);
        $menteeSlots = $this->slots->menteeSlots($user->id);
        $filterByTopic = ! empty($menteeTopicIds) && ! $request->boolean('all');

        $items = $query->get()

            ->reject(fn ($m) => (int) $m->user_id === (int) $user->id)
            ->map(fn ($m) => ['mentor' => $m, 'slots' => $this->upcomingSlots($m)])

            ->filter(fn ($x) => $x['slots']->isNotEmpty())

            ->filter(fn ($x) => ! $filterByTopic || $x['mentor']->topics->whereIn('id', $menteeTopicIds)->isNotEmpty())
            ->values();

        $badgeMap = $this->badges->forMentors($items->map(fn ($x) => (int) $x['mentor']->user_id)->all());

        $items = $items->map(fn ($x) => $this->payload(
            $x['mentor'],
            $x['slots'],
            $this->score($x['mentor'], $menteeTopicIds, $this->scheduleCount($x['slots'], $menteeSlots)),
            $badgeMap[(int) $x['mentor']->user_id] ?? []
        ));

        $sort = $data['sort'] ?? 'kecocokan';

        $items = match ($sort) {
            'rating' => $items->sort(fn ($a, $b) => [$b['rating_avg'], $b['rating_count']] <=> [$a['rating_avg'], $a['rating_count']]),
            'tarif' => $items->sort(fn ($a, $b) => [$a['rate_per_session'], $b['match']] <=> [$b['rate_per_session'], $a['match']]),
            default => $items->sort(fn ($a, $b) => [$b['match'], $b['rating_avg']] <=> [$a['match'], $a['rating_avg']]),
        };

        $perPage = (int) ($data['per_page'] ?? config('mentlify.recommendation.per_page'));
        $page = (int) ($data['page'] ?? 1);

        $paginator = new LengthAwarePaginator(
            $items->values()->forPage($page, $perPage)->values(),
            $items->count(),
            $perPage,
            $page,
            ['path' => $request->url(), 'query' => $request->query()]
        );

        $body = $paginator->toArray();

        if ($items->isEmpty()) {
            $body['message'] = 'Belum ada mentor yang cocok. Coba perluas pilihan topik atau jadwal.';
        }

        return response()->json($body);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $mentor = $this->approvedMentors()
            ->with(['user:id,name,campus,prodi,avatar_id', 'topics', 'availabilities'])
            ->find($id);

        if (! $mentor) {
            return response()->json(['message' => 'Mentor tidak ditemukan.'], 404);
        }

        $slots = $this->upcomingSlots($mentor);
        $score = $this->score(
            $mentor,
            $this->menteeTopicIds($request),
            $this->scheduleCount($slots, $this->slots->menteeSlots($request->user()->id))
        );

        return response()->json([
            'mentor' => $this->payload($mentor, $slots, $score, $this->badges->forMentor((int) $mentor->user_id)),
        ]);
    }

    public function savedMentors(Request $request): JsonResponse
    {
        if (! \Illuminate\Support\Facades\Schema::hasTable('saved_mentors')) {
            return response()->json(['mentor_ids' => []]);
        }

        $ids = \Illuminate\Support\Facades\DB::table('saved_mentors')
            ->where('user_id', (int) $request->user()->id)
            ->orderByDesc('id')
            ->pluck('mentor_id')
            ->map(fn ($id) => (int) $id)
            ->values();

        return response()->json(['mentor_ids' => $ids]);
    }

    public function toggleSavedMentor(Request $request, int $id): JsonResponse
    {
        $exists = $this->approvedMentors()->where('user_id', $id)->exists();
        if (! $exists) {
            return response()->json(['message' => 'Mentor tidak ditemukan.'], 404);
        }

        $uid = (int) $request->user()->id;
        $db = \Illuminate\Support\Facades\DB::table('saved_mentors');
        $already = $db->where('user_id', $uid)->where('mentor_id', $id)->exists();

        if ($already) {
            \Illuminate\Support\Facades\DB::table('saved_mentors')
                ->where('user_id', $uid)
                ->where('mentor_id', $id)
                ->delete();
            $saved = false;
        } else {
            \Illuminate\Support\Facades\DB::table('saved_mentors')->insertOrIgnore([
                'user_id' => $uid,
                'mentor_id' => $id,
                'created_at' => now(),
            ]);
            $saved = true;
        }

        $ids = \Illuminate\Support\Facades\DB::table('saved_mentors')
            ->where('user_id', $uid)
            ->orderByDesc('id')
            ->pluck('mentor_id')
            ->map(fn ($mid) => (int) $mid)
            ->values();

        return response()->json([
            'message' => $saved ? 'Mentor disimpan ke daftar favorit.' : 'Mentor dihapus dari daftar favorit.',
            'saved' => $saved,
            'mentor_id' => $id,
            'mentor_ids' => $ids,
        ]);
    }

    private function approvedMentors()
    {
        return MentorProfile::query()
            ->where('verification_status', 'disetujui')
            ->whereHas('user', fn ($u) => $u->where('account_status', 'active'));
    }

    private function menteeTopicIds(Request $request): array
    {
        return $request->user()->menteeProfile?->topics()->pluck('topics.id')->all() ?? [];
    }

    private function upcomingSlots(MentorProfile $m): Collection
    {
        return $this->slots->mentorSlots($m);
    }

    private function scheduleCount(Collection $mentorSlots, Collection $menteeSlots): int
    {
        if ($menteeSlots->isEmpty()) {
            return $mentorSlots->count();
        }

        return $this->slots->intersect($mentorSlots, $menteeSlots)->count();
    }

    private function score(MentorProfile $m, array $menteeTopicIds, int $slotCount): int
    {
        $w = config('mentlify.match_weights');

        if (empty($menteeTopicIds)) {
            $topik = 0.5;
        } else {
            $shared = $m->topics->whereIn('id', $menteeTopicIds)->count();
            $topik = $shared / count($menteeTopicIds);
        }

        $full = max(1, (int) config('mentlify.recommendation.full_schedule_slots'));
        $jadwal = min($slotCount, $full) / $full;

        $rating = (($m->rating_avg * $m->rating_count) + (4.0 * 3)) / ($m->rating_count + 3) / 5;

        $tarif = 1 - (min(max($m->rate_per_session, 5), 100) - 5) / 95;

        $score = $topik * $w['topik']
            + $jadwal * $w['jadwal']
            + $rating * $w['rating']
            + $tarif * $w['tarif'];

        return (int) round($score * 100);
    }

    private function payload(MentorProfile $m, Collection $upcoming, int $match, array $badges = []): array
    {
        $weekly = $m->availabilities
            ->filter(fn ($a) => ! isset($a->is_active) || (bool) $a->is_active)
            ->sortBy([['day_of_week', 'asc'], ['start_time', 'asc']])
            ->values()
            ->map(fn ($a) => [
                'day_of_week' => $a->day_of_week,
                'start_time' => substr($a->start_time, 0, 5),
                'end_time' => substr($a->end_time, 0, 5),
                'timezone' => $a->timezone,
            ]);

        $isNew = $m->rating_count < (int) config('mentlify.recommendation.new_mentor_reviews');

        return [
            'id' => $m->user_id,
            'name' => $m->user->name,
            'campus' => $m->user->campus,
            'prodi' => $m->user->prodi,
            'avatar_id' => $m->user->avatar_id,
            'mentor_type' => $m->mentor_type,
            'bio' => $m->bio,
            'rate_per_session' => $m->rate_per_session,
            'rating_avg' => (float) $m->rating_avg,
            'rating_count' => $m->rating_count,
            'is_new' => $isNew,
            'label' => $isNew ? 'Mentor Baru' : null,
            'completed_sessions' => $m->completed_sessions,
            'badges' => $badges,
            'match' => $match,
            'topics' => $m->topics->map(fn ($t) => ['id' => $t->id, 'name' => $t->name, 'category' => $t->category])->values(),
            'days' => $weekly->pluck('day_of_week')->unique()->values(),
            'slots' => $weekly,

            'available_slots_count' => $upcoming->count(),
            'next_slots' => $upcoming->take(5)->map(fn ($s) => $s->format('Y-m-d\TH:i:s\Z'))->values(),
        ];
    }
}
