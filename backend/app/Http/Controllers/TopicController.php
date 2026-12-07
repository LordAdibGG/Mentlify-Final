<?php

namespace App\Http\Controllers;

use App\Models\Topic;
use App\Models\User;
use App\Services\GamificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TopicController extends Controller
{

    public function index(): JsonResponse
    {
        return response()->json(
            Topic::orderBy('category')->orderBy('name')->get(['id', 'name', 'category'])
        );
    }

    public function mine(Request $request): JsonResponse
    {
        $profile = $this->profileFor($request->user(), (string) $request->query('mode', ''));

        if (! $profile) {
            return $this->noProfile();
        }

        return response()->json($profile->topics()->orderBy('name')->get());
    }

    public function syncMine(Request $request): JsonResponse
    {
        $mode = (string) $request->input('mode', '');
        $profile = $this->profileFor($request->user(), $mode);

        if (! $profile) {
            return $this->noProfile();
        }

        $data = $request->validate([
            'topic_ids' => ['present', 'array', 'max:10'],
            'topic_ids.*' => ['integer', 'distinct', 'exists:topics,id'],
            'mode' => ['nullable', 'in:mentee,mentor'],
        ], [
            'topic_ids.max' => 'Maksimal 10 topik yang dapat dipilih.',
        ]);

        $profile->topics()->sync($data['topic_ids']);
        if ($mode === '' && $request->user()->role === 'mentor' && $request->user()->menteeProfile) {
            $request->user()->menteeProfile->topics()->sync($data['topic_ids']);
        }
        app(GamificationService::class)->syncMissions($request->user());

        return response()->json([
            'message' => 'Topik tersimpan.',
            'topics' => $profile->topics()->orderBy('name')->get(),
        ]);
    }

    private function profileFor(User $user, string $mode = '')
    {
        if ($user->role === 'mentor' && $mode === 'mentee' && $user->menteeProfile) {
            return $user->menteeProfile;
        }

        return match ($user->role) {
            'mentor' => $user->mentorProfile,
            'mentee' => $user->menteeProfile,
            default => null,
        };
    }

    private function noProfile(): JsonResponse
    {
        return response()->json(['message' => 'Akun ini tidak memiliki profil topik.'], 403);
    }
}
