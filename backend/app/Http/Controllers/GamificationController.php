<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\HandlesRuleErrors;
use App\Services\BadgeService;
use App\Services\GamificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class GamificationController extends Controller
{
    use HandlesRuleErrors;

    public function __construct(private GamificationService $game, private BadgeService $badges)
    {
    }

    public function stats(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user->role === 'mentor') {
            return response()->json($this->game->missions($user) + [
                'badges' => $this->badges->forMentor((int) $user->id),
            ]);
        }

        return response()->json(['stats' => $this->game->stats((int) $user->id)]);
    }

    public function daily(Request $request): JsonResponse
    {
        $data = $request->validate(['faculty' => ['nullable', 'in:FTKK,FEBM,FIKP,FKIP,FISIP,FK']]);

        return response()->json($this->game->daily($request->user(), $data['faculty'] ?? null) + [
            'stats' => $this->game->stats((int) $request->user()->id),
        ]);
    }

    public function answer(Request $request): JsonResponse
    {
        $data = $request->validate([
            'question_id' => ['required', 'integer'],
            'selected' => ['required', 'integer', 'between:0,3'],
        ]);

        return $this->run(fn () => response()->json($this->game->answer($request->user(), (int) $data['question_id'], (int) $data['selected'])));
    }

    public function missions(Request $request): JsonResponse
    {
        $user = $request->user();
        $res = $this->game->missions($user);
        if ($user->role === 'mentor') {
            $res['badges'] = $this->badges->forMentor((int) $user->id);
        }

        return response()->json($res);
    }

    public function claim(Request $request, string $code): JsonResponse
    {
        return $this->run(fn () => response()->json($this->game->claimMission($request->user(), $code)));
    }

    public function chest(Request $request): JsonResponse
    {
        return $this->run(fn () => response()->json($this->game->openChest($request->user())));
    }
}
