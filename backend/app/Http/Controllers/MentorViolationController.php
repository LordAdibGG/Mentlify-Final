<?php

namespace App\Http\Controllers;

use App\Services\DisputeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class MentorViolationController extends Controller
{
    public function index(Request $request, DisputeService $disputes): JsonResponse
    {
        $rows = DB::table('mentor_violations')->where('mentor_id', $request->user()->id)->orderByDesc('id')->get();

        return response()->json([
            'total' => $rows->count(),
            'violations' => $rows->map(fn ($v) => [
                'id' => (int) $v->id,
                'type' => $v->type,
                'booking_id' => $v->booking_id ? (int) $v->booking_id : null,
                'note' => $v->note,
                'created_at' => $disputes->iso($v->created_at),
            ])->values(),
        ]);
    }
}
