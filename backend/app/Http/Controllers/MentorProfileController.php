<?php

namespace App\Http\Controllers;

use App\Services\BadgeService;
use App\Services\GamificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MentorProfileController extends Controller
{
    public function show(Request $request, BadgeService $badges): JsonResponse
    {
        $user = $request->user();
        $profile = $user->mentorProfile->load(['topics', 'user:id,name,email,campus,prodi,avatar_id']);
        $arr = $profile->toArray();
        $arr['badges'] = $badges->forMentor((int) $user->id);
        $minRate = max(1, (int) config('mentlify.tarif_minimum', 5));
        $arr['rate_limits'] = [
            'min' => $minRate,
            'max' => max($minRate, (int) config('mentlify.tarif_maksimum', 100)),
        ];

        return response()->json($arr);
    }

    public function update(Request $request, GamificationService $game): JsonResponse
    {
        $minRate = max(1, (int) config('mentlify.tarif_minimum', 5));
        $maxRate = max($minRate, (int) config('mentlify.tarif_maksimum', 100));

        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'prodi' => ['sometimes', 'nullable', 'string', 'max:120'],
            'avatar_id' => ['sometimes', 'nullable', 'integer', 'between:1,12'],
            'mentor_type' => ['sometimes', 'in:mahasiswa,alumni'],
            'rate_per_session' => ['sometimes', 'integer', 'between:'.$minRate.','.$maxRate],
            'bio' => ['sometimes', 'nullable', 'string', 'max:500'],
        ]);

        $user = $request->user();
        $userFields = array_intersect_key($data, array_flip(['name', 'avatar_id']));
        if (array_key_exists('prodi', $data)) {
            $cleanProdi = $data['prodi'] !== null ? trim((string) $data['prodi']) : '';
            $userFields['prodi'] = $cleanProdi !== '' ? $cleanProdi : null;
        }
        if (! empty($userFields)) {
            $user->update($userFields);
        }

        $profileFields = array_intersect_key($data, array_flip(['mentor_type', 'rate_per_session', 'bio']));
        $profile = $user->mentorProfile;
        if (! empty($profileFields)) {
            $profile->update($profileFields);
        }

        $freshUser = $user->fresh();
        $game->syncMissions($freshUser);

        return response()->json([
            'message' => 'Profil mentor diperbarui.',
            'user' => [
                'id' => $freshUser->id,
                'name' => $freshUser->name,
                'email' => $freshUser->email,
                'role' => $freshUser->role,
                'campus' => $freshUser->campus,
                'prodi' => $freshUser->prodi,
                'avatar_id' => $freshUser->avatar_id,
            ],
            'profile' => $profile->fresh()->load('topics'),
        ]);
    }
}
