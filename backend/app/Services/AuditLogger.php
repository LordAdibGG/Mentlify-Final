<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class AuditLogger
{
    public const GENESIS = '0000000000000000000000000000000000000000000000000000000000000000';

    public function record(?User $actor, string $action, ?string $targetType = null, ?int $targetId = null, array $meta = []): AuditLog
    {
        return DB::transaction(function () use ($actor, $action, $targetType, $targetId, $meta) {
            $prev = DB::table('audit_logs')->orderByDesc('id')->lockForUpdate()->first();
            $prevHash = $prev->hash ?? self::GENESIS;

            $role = $actor?->role ?? 'system';
            $actorId = $actor?->id;
            $metaJson = json_encode($meta, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $createdAt = now()->utc()->format('Y-m-d H:i:s');

            $hash = $this->hash($prevHash, $actorId, $role, $action, $targetType, $targetId, $metaJson, $createdAt);

            $id = DB::table('audit_logs')->insertGetId([
                'actor_id' => $actorId,
                'actor_role' => $role,
                'action' => $action,
                'target_type' => $targetType,
                'target_id' => $targetId,
                'meta' => $metaJson,
                'prev_hash' => $prevHash,
                'hash' => $hash,
                'created_at' => $createdAt,
            ]);

            return AuditLog::find($id);
        });
    }

    public function verify(): array
    {
        $expectedPrev = self::GENESIS;
        $checked = 0;

        foreach (DB::table('audit_logs')->orderBy('id')->cursor() as $row) {
            $recomputed = $this->hash(
                $row->prev_hash, $row->actor_id, $row->actor_role, $row->action,
                $row->target_type, $row->target_id, $row->meta, $row->created_at
            );

            if ($row->prev_hash !== $expectedPrev || $recomputed !== $row->hash) {
                return ['valid' => false, 'checked' => $checked, 'broken_at' => (int) $row->id];
            }

            $expectedPrev = $row->hash;
            $checked++;
        }

        return ['valid' => true, 'checked' => $checked, 'broken_at' => null];
    }

    private function hash($prev, $actorId, $role, $action, $targetType, $targetId, $metaJson, $createdAt): string
    {
        return hash('sha256', implode('|', [
            $prev, $actorId ?? '', $role ?? '', $action, $targetType ?? '', $targetId ?? '', $metaJson, $createdAt,
        ]));
    }
}
