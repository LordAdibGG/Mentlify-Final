<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Services\AuditLogger;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AuditLogController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'action' => ['nullable', 'string', 'max:100'],
            'target_type' => ['nullable', 'string', 'max:100'],
            'actor_role' => ['nullable', 'string', 'max:50'],
            'actor_id' => ['nullable', 'integer', 'min:1'],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
            'q' => ['nullable', 'string', 'max:100'],
        ]);

        $q = AuditLog::query()->orderByDesc('id');

        if (! empty($data['action'])) {
            $q->where('action', $data['action']);
        }

        if (! empty($data['target_type'])) {
            $q->where('target_type', $data['target_type']);
        }

        if (! empty($data['actor_role'])) {
            $q->where('actor_role', $data['actor_role']);
        }

        if (! empty($data['actor_id'])) {
            $q->where('actor_id', (int) $data['actor_id']);
        }

        if (! empty($data['date_from'])) {
            $startUtc = Carbon::createFromFormat('Y-m-d H:i:s', $data['date_from'].' 00:00:00', 'Asia/Jakarta')->utc();
            $q->where('created_at', '>=', $startUtc->format('Y-m-d H:i:s'));
        }

        if (! empty($data['date_to'])) {
            $endUtc = Carbon::createFromFormat('Y-m-d H:i:s', $data['date_to'].' 23:59:59', 'Asia/Jakarta')->utc();
            $q->where('created_at', '<=', $endUtc->format('Y-m-d H:i:s'));
        }

        if (! empty($data['q'])) {
            $like = '%'.str_replace(['%', '_'], ['\\%', '\\_'], $data['q']).'%';
            $matchingIds = DB::table('users')
                ->where('name', 'like', $like)
                ->orWhere('email', 'like', $like)
                ->pluck('id');

            $q->where(function ($w) use ($like, $matchingIds) {
                $w->where('action', 'like', $like)
                    ->orWhere('target_type', 'like', $like)
                    ->orWhere('meta', 'like', $like);
                if ($matchingIds->isNotEmpty()) {
                    $w->orWhereIn('actor_id', $matchingIds);
                }
            });
        }

        $page = $q->paginate(50);
        $actorIds = collect($page->items())->pluck('actor_id')->filter()->unique()->values();
        $actors = $actorIds->isEmpty()
            ? collect()
            : DB::table('users')->whereIn('id', $actorIds)->get(['id', 'name', 'email'])->keyBy('id');

        $page->setCollection(
            $page->getCollection()->map(function ($row) use ($actors) {
                $actor = $row->actor_id ? $actors->get($row->actor_id) : null;
                $arr = $row->toArray();
                $arr['actor_name'] = $actor?->name ?? ($row->actor_id ? 'Pengguna #'.$row->actor_id : 'Sistem');
                $arr['actor_email'] = $actor?->email ?? null;
                $decoded = is_array($row->meta) ? $row->meta : json_decode((string) $row->meta, true);
                $arr['meta_data'] = is_array($decoded) ? $decoded : [];

                return $arr;
            })
        );

        $payload = $page->toArray();
        $payload['filters'] = [
            'actions' => DB::table('audit_logs')->select('action')->distinct()->orderBy('action')->pluck('action'),
            'target_types' => DB::table('audit_logs')->whereNotNull('target_type')->select('target_type')->distinct()->orderBy('target_type')->pluck('target_type'),
            'actor_roles' => DB::table('audit_logs')->whereNotNull('actor_role')->select('actor_role')->distinct()->orderBy('actor_role')->pluck('actor_role'),
        ];

        return response()->json($payload);
    }

    public function verify(AuditLogger $audit): JsonResponse
    {
        return response()->json($audit->verify());
    }
}
