<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class BadgeService
{
    private const DEFAULTS = [
        [
            'code' => 'mentor_aktif',
            'name' => 'Mentor Aktif',
            'description' => 'Menyelesaikan minimal 1 sesi bimbingan bersama Mentee.',
            'icon' => 'sparkles',
            'min_sessions' => 1,
            'min_rating' => 0,
            'min_rating_count' => 0,
        ],
        [
            'code' => 'mentor_terpercaya',
            'name' => 'Mentor Terpercaya',
            'description' => 'Minimal 10 sesi selesai dengan rata-rata rating minimal 4,5 dari minimal 5 ulasan.',
            'icon' => 'shield',
            'min_sessions' => 10,
            'min_rating' => 4.50,
            'min_rating_count' => 5,
        ],
        [
            'code' => 'mentor_berpengalaman',
            'name' => 'Mentor Berpengalaman',
            'description' => 'Telah membimbing minimal 50 sesi selesai di Mentlify.',
            'icon' => 'trophy',
            'min_sessions' => 50,
            'min_rating' => 0,
            'min_rating_count' => 0,
        ],
    ];

    public function ensureDefinitions(): void
    {
        if (! Schema::hasTable('badge_definitions')) {
            return;
        }

        $now = now();
        foreach (self::DEFAULTS as $def) {
            DB::table('badge_definitions')->updateOrInsert(
                ['code' => $def['code']],
                $def + ['active' => true, 'created_at' => $now, 'updated_at' => $now]
            );
        }
    }

    public function evaluate(int $mentorId): array
    {
        if (! Schema::hasTable('badge_definitions') || ! Schema::hasTable('mentor_badges')) {
            return [];
        }

        $this->ensureDefinitions();

        $profile = DB::table('mentor_profiles')->where('user_id', $mentorId)->first([
            'completed_sessions',
            'rating_avg',
            'rating_count',
        ]);

        if (! $profile) {
            return [];
        }

        $defs = DB::table('badge_definitions')->where('active', true)->get();
        $earned = DB::table('mentor_badges')->where('mentor_id', $mentorId)->pluck('badge_code')->all();
        $now = now();

        foreach ($defs as $def) {
            if (in_array($def->code, $earned, true)) {
                continue;
            }

            $ok = (int) $profile->completed_sessions >= (int) $def->min_sessions
                && (int) $profile->rating_count >= (int) $def->min_rating_count
                && (float) $profile->rating_avg >= (float) $def->min_rating;

            if ($ok) {
                DB::table('mentor_badges')->insertOrIgnore([
                    'mentor_id' => $mentorId,
                    'badge_code' => $def->code,
                    'awarded_at' => $now,
                ]);
            }
        }

        return $this->forMentor($mentorId);
    }

    public function forMentor(int $mentorId): array
    {
        return $this->forMentors([$mentorId])[$mentorId] ?? [];
    }

    public function forMentors(array $mentorIds): array
    {
        if (empty($mentorIds) || ! Schema::hasTable('mentor_badges') || ! Schema::hasTable('badge_definitions')) {
            return [];
        }

        $rows = DB::table('mentor_badges')
            ->join('badge_definitions', 'badge_definitions.code', '=', 'mentor_badges.badge_code')
            ->whereIn('mentor_badges.mentor_id', array_values(array_unique($mentorIds)))
            ->orderBy('mentor_badges.awarded_at')
            ->get([
                'mentor_badges.mentor_id',
                'badge_definitions.code',
                'badge_definitions.name',
                'badge_definitions.description',
                'badge_definitions.icon',
                'mentor_badges.awarded_at',
            ]);

        $grouped = [];
        foreach ($rows as $row) {
            $mid = (int) $row->mentor_id;
            $grouped[$mid][] = [
                'code' => $row->code,
                'name' => $row->name,
                'description' => $row->description,
                'icon' => $row->icon,
                'awarded_at' => $row->awarded_at,
            ];
        }

        return $grouped;
    }
}
