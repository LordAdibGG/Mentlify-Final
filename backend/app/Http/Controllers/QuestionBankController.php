<?php

namespace App\Http\Controllers;

use App\Exceptions\BookingException;
use App\Http\Controllers\Concerns\HandlesRuleErrors;
use App\Services\GamificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class QuestionBankController extends Controller
{
    use HandlesRuleErrors;

    private function rules(): array
    {
        $g = config('mentlify.gamification');

        return [
            'faculty' => ['required', 'in:FTKK,FEBM,FIKP,FKIP,FISIP,FK'],
            'topic' => ['required', 'string', 'max:255'],
            'question' => ['required', 'string', 'max:1000'],
            'options' => ['required', 'array', 'size:4'],
            'options.*' => ['required', 'string', 'max:200'],
            'correct_index' => ['required', 'integer', 'between:0,3'],
            'explanation' => ['nullable', 'string', 'max:1000'],
            'xp' => ['required', 'integer', 'between:'.(int) $g['xp_min'].','.(int) $g['xp_max']],
        ];
    }

    public function index(Request $request): JsonResponse
    {
        $page = DB::table('question_bank')->where('mentor_id', $request->user()->id)->orderByDesc('id')->paginate(20);

        return response()->json([
            'data' => collect($page->items())->map(fn ($q) => $this->present($q))->values(),
            'mentor_topics' => $this->mentorTopics((int) $request->user()->id),
            'meta' => $this->pageMeta($page),
        ]);
    }

    public function store(Request $request, GamificationService $game): JsonResponse
    {
        $data = $request->validate($this->rules());

        return $this->run(function () use ($request, $data, $game) {
            $this->mustBeApproved($request);
            $data['topic'] = $this->mustMatchMentorTopic((int) $request->user()->id, $data['topic']);

            $id = DB::table('question_bank')->insertGetId($this->row($data) + [
                'mentor_id' => $request->user()->id,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $game->syncMissions($request->user());

            return response()->json(['message' => 'Soal diterbitkan ke bank soal.', 'question' => $this->present(DB::table('question_bank')->find($id))], 201);
        });
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $data = $request->validate($this->rules());

        return $this->run(function () use ($request, $id, $data) {
            $this->mustBeApproved($request);
            $this->mine($request, $id);
            $data['topic'] = $this->mustMatchMentorTopic((int) $request->user()->id, $data['topic']);

            DB::table('question_bank')->where('id', $id)->update($this->row($data) + ['updated_at' => now()]);

            return response()->json(['message' => 'Perubahan soal disimpan.', 'question' => $this->present(DB::table('question_bank')->find($id))]);
        });
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        return $this->run(function () use ($request, $id) {
            $this->mine($request, $id);
            DB::table('question_bank')->where('id', $id)->delete();

            return response()->json(['message' => 'Soal dihapus dari bank soal.']);
        });
    }

    private function mentorTopics(int $mentorId): array
    {
        return DB::table('mentor_topic')
            ->join('topics', 'topics.id', '=', 'mentor_topic.topic_id')
            ->where('mentor_topic.mentor_id', $mentorId)
            ->orderBy('topics.name')
            ->pluck('topics.name')
            ->all();
    }

    private function mustMatchMentorTopic(int $mentorId, string $topic): string
    {
        $allowed = $this->mentorTopics($mentorId);

        if (empty($allowed)) {
            throw new BookingException('Pilih minimal 1 topik keahlian di profilmu sebelum membuat soal.', 422, 'belum_pilih_topik');
        }

        $needle = mb_strtolower(trim($topic));
        foreach ($allowed as $name) {
            if (mb_strtolower(trim($name)) === $needle) {
                return $name;
            }
        }

        throw new BookingException('Topik soal harus sesuai dengan topik keahlian yang kamu pilih di profil.', 422, 'topik_tidak_sesuai');
    }

    private function mustBeApproved(Request $request): void
    {
        $ok = DB::table('mentor_profiles')->where('user_id', $request->user()->id)->where('verification_status', 'disetujui')->exists();

        if (! $ok) {
            throw new BookingException('Hanya mentor yang sudah disetujui yang bisa mengelola bank soal.', 403, 'mentor_belum_disetujui');
        }
    }

    private function mine(Request $request, int $id): object
    {
        $q = DB::table('question_bank')->where('mentor_id', $request->user()->id)->find($id);

        if (! $q) {
            throw new BookingException('Soal tidak ditemukan.', 404, 'tidak_ada');
        }

        return $q;
    }

    private function row(array $d): array
    {
        return [
            'faculty' => $d['faculty'],
            'topic' => $d['topic'],
            'question' => $d['question'],
            'options' => json_encode(array_values($d['options']), JSON_UNESCAPED_UNICODE),
            'correct_index' => (int) $d['correct_index'],
            'explanation' => $d['explanation'] ?? null,
            'xp' => (int) $d['xp'],
        ];
    }

    private function present(object $q): array
    {
        return [
            'id' => (int) $q->id,
            'faculty' => $q->faculty,
            'topic' => $q->topic,
            'question' => $q->question,
            'options' => json_decode((string) $q->options, true) ?: [],
            'correct_index' => (int) $q->correct_index,
            'explanation' => $q->explanation,
            'xp' => (int) $q->xp,
        ];
    }
}
