<?php

namespace App\Http\Controllers;

use App\Services\GamificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MenteeProfileController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        $user = $request->user();
        $profile = $user->menteeProfile;

        if (! $profile) {
            return response()->json(['message' => 'Akun ini belum memiliki profil mentee.'], 404);
        }

        return response()->json([
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role,
                'campus' => $user->campus,
                'prodi' => $user->prodi,
                'avatar_id' => $user->avatar_id,
            ],
            'profile' => $profile->load('topics'),
        ]);
    }

    public function update(Request $request, GamificationService $game): JsonResponse
    {
        $user = $request->user();
        $profile = $user->menteeProfile;

        if (! $profile) {
            return response()->json(['message' => 'Akun ini belum memiliki profil mentee.'], 404);
        }

        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'prodi' => ['sometimes', 'nullable', 'string', 'max:120'],
            'avatar_id' => ['sometimes', 'nullable', 'integer', 'between:1,12'],
            'bio' => ['sometimes', 'nullable', 'string', 'max:500'],
        ]);

        $userFields = array_intersect_key($data, array_flip(['name', 'avatar_id']));
        if (array_key_exists('prodi', $data)) {
            $cleanProdi = $data['prodi'] !== null ? trim((string) $data['prodi']) : '';
            $userFields['prodi'] = $cleanProdi !== '' ? $cleanProdi : null;
        }
        if (! empty($userFields)) {
            $user->update($userFields);
        }

        if (array_key_exists('bio', $data)) {
            $profile->update(['bio' => $data['bio']]);
        }

        $freshUser = $user->fresh();
        $game->syncMissions($freshUser);

        return response()->json([
            'message' => 'Profil mentee diperbarui.',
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
