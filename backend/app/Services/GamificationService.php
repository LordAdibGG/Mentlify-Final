<?php

namespace App\Services;

use App\Exceptions\BookingException;
use App\Models\MenteeProfile;
use App\Models\PromoLot;
use App\Models\User;
use App\Models\WalletTransaction;
use Carbon\Carbon;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class GamificationService
{
    public function today(): string
    {
        return Carbon::now((string) config('mentlify.dispute.timezone'))->toDateString();
    }

    public function level(int $xp): int
    {
        return intdiv($xp, (int) config('mentlify.gamification.xp_per_level')) + 1;
    }

    public function stats(int $userId): array
    {
        $p = MenteeProfile::find($userId);
        $per = (int) config('mentlify.gamification.xp_per_level');
        $xp = (int) ($p->xp ?? 0);

        $last = $p ? substr((string) $p->getRawOriginal('last_active_on'), 0, 10) : '';
        $today = $this->today();
        $yesterday = Carbon::parse($today)->subDay()->toDateString();
        $streak = ($last === $today || $last === $yesterday) ? (int) $p->streak_count : 0;

        return [
            'xp' => $xp,
            'level' => $this->level($xp),
            'xp_in_level' => $xp % $per,
            'xp_per_level' => $per,
            'streak' => $streak,
            'coins_total' => $p ? (int) ($p->main_balance + $p->promo_balance) : 0,
        ];
    }

    private function addXp(MenteeProfile $p, int $xp): void
    {
        $p->xp = (int) $p->xp + $xp;
        $p->level = $this->level((int) $p->xp);
    }

    private function touchStreak(MenteeProfile $p): void
    {
        $today = $this->today();
        $last = substr((string) $p->getRawOriginal('last_active_on'), 0, 10);

        if ($last === $today) {
            return;
        }

        $yesterday = Carbon::parse($today)->subDay()->toDateString();
        $p->streak_count = $last === $yesterday ? (int) $p->streak_count + 1 : 1;
        $p->last_active_on = $today;
    }

    public function daily(User $user, ?string $faculty): array
    {
        $limit = (int) config('mentlify.gamification.daily_quiz_limit');
        $today = $this->today();

        $done = DB::table('quiz_attempts')->where('user_id', $user->id)->where('answered_on', $today)->count();
        $left = max(0, $limit - $done);

        $q = DB::table('question_bank')
            ->whereNotIn('id', DB::table('quiz_attempts')->where('user_id', $user->id)->where('answered_on', $today)->select('question_id'));

        if ($faculty) {
            $q->where('faculty', $faculty);
        }

        $items = $left > 0 ? $q->inRandomOrder()->limit($left)->get() : collect();

        return [
            'answered_today' => $done,
            'daily_limit' => $limit,
            'questions' => $items->map(fn ($r) => [
                'id' => (int) $r->id,
                'faculty' => $r->faculty,
                'topic' => $r->topic,
                'question' => $r->question,
                'options' => json_decode((string) $r->options, true) ?: [],
                'xp' => (int) $r->xp,
            ])->values()->all(),
        ];
    }

    public function answer(User $user, int $questionId, int $selected): array
    {
        $today = $this->today();
        $limit = (int) config('mentlify.gamification.daily_quiz_limit');

        try {
            return DB::transaction(function () use ($user, $questionId, $selected, $today, $limit) {
                $p = MenteeProfile::lockForUpdate()->find($user->id);

                if (! $p) {
                    throw new BookingException('Akun ini belum punya profil mentee.', 403, 'tanpa_profil');
                }

                $q = DB::table('question_bank')->find($questionId);

                if (! $q) {
                    throw new BookingException('Soal tidak ditemukan.', 404, 'tidak_ada');
                }

                if (DB::table('quiz_attempts')->where('user_id', $user->id)->where('question_id', $questionId)->where('answered_on', $today)->exists()) {
                    throw new BookingException('Soal ini sudah kamu jawab hari ini.', 409, 'sudah_dijawab');
                }

                $done = DB::table('quiz_attempts')->where('user_id', $user->id)->where('answered_on', $today)->count();

                if ($done >= $limit) {
                    throw new BookingException('Batas kuis harian ('.$limit.' soal) sudah tercapai.', 422, 'batas_harian');
                }

                $options = json_decode((string) $q->options, true) ?: [];

                if ($selected < 0 || $selected >= count($options)) {
                    throw new BookingException('Pilihan jawaban tidak valid.', 422, 'pilihan_salah');
                }

                $correct = $selected === (int) $q->correct_index;
                $xp = $correct ? (int) $q->xp : 0;

                DB::table('quiz_attempts')->insert([
                    'user_id' => $user->id,
                    'question_id' => $questionId,
                    'selected_index' => $selected,
                    'correct' => $correct,
                    'xp_awarded' => $xp,
                    'answered_on' => $today,
                    'created_at' => now(),
                ]);

                $this->touchStreak($p);
                $this->addXp($p, $xp);
                $p->save();

                return [
                    'correct' => $correct,
                    'correct_index' => (int) $q->correct_index,
                    'explanation' => $q->explanation,
                    'xp_awarded' => $xp,
                    'stats' => $this->stats($user->id),
                ];
            });
        } catch (UniqueConstraintViolationException) {
            throw new BookingException('Soal ini sudah kamu jawab hari ini.', 409, 'sudah_dijawab');
        }
    }

    private function missionCatalogFor(User $user): array
    {
        return $user->role === 'mentor'
            ? (array) config('mentlify.mentor_missions', [])
            : (array) config('mentlify.missions', []);
    }

    public function syncMissions(User $user): void
    {
        $catalog = $this->missionCatalogFor($user);
        if (empty($catalog)) {
            return;
        }

        $awardedCodes = DB::table('xp_events')
            ->where('user_id', $user->id)
            ->where('source', 'misi')
            ->pluck('ref')
            ->all();

        foreach ($catalog as $code => $m) {
            if (in_array($code, $awardedCodes, true)) {
                continue;
            }

            if (! $this->missionDone((int) $user->id, $code)) {
                continue;
            }

            $xp = (int) ($m['xp'] ?? 0);
            $coins = $user->role === 'mentee' ? (int) ($m['coins'] ?? 0) : 0;

            try {
                DB::transaction(function () use ($user, $code, $m, $xp, $coins) {
                    DB::table('xp_events')->insert([
                        'user_id' => $user->id,
                        'source' => 'misi',
                        'ref' => $code,
                        'xp' => $xp,
                        'created_at' => now(),
                    ]);

                    if ($user->role !== 'mentee') {
                        return;
                    }

                    $p = MenteeProfile::lockForUpdate()->find($user->id);
                    if (! $p) {
                        return;
                    }

                    if ($xp > 0) {
                        $this->addXp($p, $xp);
                    }

                    if ($coins > 0) {
                        PromoLot::create([
                            'user_id' => $user->id,
                            'source' => 'reward_misi',
                            'amount' => $coins,
                            'remaining' => $coins,
                            'expires_at' => now()->addDays((int) config('mentlify.promo_bonus_days', 90)),
                        ]);

                        $p->promo_balance += $coins;
                    }

                    $p->save();

                    if ($coins > 0) {
                        WalletTransaction::create([
                            'user_id' => $user->id,
                            'type' => 'bonus_promo',
                            'balance_type' => 'promo',
                            'amount' => $coins,
                            'balance_after' => $p->main_balance + $p->promo_balance,
                            'reference_type' => 'misi',
                            'note' => 'Reward misi: '.$m['title'],
                        ]);
                    }
                });
            } catch (UniqueConstraintViolationException) {

            }
        }
    }

    public function missions(User $user): array
    {
        $this->syncMissions($user);

        $catalog = $this->missionCatalogFor($user);
        $awarded = DB::table('xp_events')->where('user_id', $user->id)->where('source', 'misi')->pluck('ref')->all();
        $list = [];

        foreach ($catalog as $code => $m) {
            $done = in_array($code, $awarded, true) || $this->missionDone((int) $user->id, $code);
            $list[] = [
                'code' => $code,
                'title' => $m['title'],
                'xp' => (int) ($m['xp'] ?? 0),
                'coins' => $user->role === 'mentee' ? (int) ($m['coins'] ?? 0) : 0,
                'completed' => $done,
                'claimed' => $done,
                'auto_completed' => true,
            ];
        }

        if ($user->role === 'mentor') {
            $doneCount = count(array_filter($list, fn ($m) => $m['completed']));

            return [
                'role' => 'mentor',
                'missions' => $list,
                'chest' => null,
                'stats' => [
                    'completed' => $doneCount,
                    'total' => count($list),
                ],
            ];
        }

        $all = count($awarded) >= count($catalog);
        $chestOpened = DB::table('xp_events')->where('user_id', $user->id)->where('source', 'peti')->exists();

        return [
            'role' => 'mentee',
            'missions' => $list,
            'chest' => [
                'bonus_xp' => (int) config('mentlify.gamification.chest_bonus_xp'),
                'available' => $all && ! $chestOpened,
                'opened' => $chestOpened,
            ],
            'stats' => $this->stats((int) $user->id),
        ];
    }

    public function claimMission(User $user, string $code): array
    {
        throw new BookingException('Misi diselesaikan secara otomatis saat syarat terpenuhi.', 422, 'misi_otomatis');
    }

    public function openChest(User $user): array
    {
        $this->syncMissions($user);

        $catalog = $this->missionCatalogFor($user);
        $completed = DB::table('xp_events')
            ->where('user_id', $user->id)
            ->where('source', 'misi')
            ->whereIn('ref', array_keys($catalog))
            ->count();

        if ($completed < count($catalog)) {
            throw new BookingException('Selesaikan semua misi dulu untuk membuka peti poin.', 422, 'misi_belum_lengkap');
        }

        return $this->grant($user, 'peti', 'peti', (int) config('mentlify.gamification.chest_bonus_xp'));
    }

    private function grant(User $user, string $source, string $ref, int $xp): array
    {
        try {
            return DB::transaction(function () use ($user, $source, $ref, $xp) {
                $p = MenteeProfile::lockForUpdate()->find($user->id);

                if (! $p) {
                    throw new BookingException('Akun ini belum punya profil mentee.', 403, 'tanpa_profil');
                }

                DB::table('xp_events')->insert([
                    'user_id' => $user->id,
                    'source' => $source,
                    'ref' => $ref,
                    'xp' => $xp,
                    'created_at' => now(),
                ]);

                $this->addXp($p, $xp);
                $p->save();

                return ['xp_awarded' => $xp, 'stats' => $this->stats((int) $user->id)];
            });
        } catch (UniqueConstraintViolationException) {
            throw new BookingException('Sudah diklaim.', 409, 'sudah_diklaim');
        }
    }

    private function missionDone(int $userId, string $code): bool
    {
        return match ($code) {
            'profil' => $this->menteeProfileComplete($userId),
            'jadwal' => $this->hasMenteeSchedule($userId),
            'sesi_perdana' => DB::table('bookings')->where('mentee_id', $userId)->exists()
                || DB::table('wallet_transactions')->where('user_id', $userId)->where('type', 'top_up')->exists(),
            'profil_mentor' => $this->mentorProfileComplete($userId),
            'jadwal_mentor' => DB::table('availabilities')->where('mentor_id', $userId)->exists(),
            'buat_soal' => DB::table('question_bank')->where('mentor_id', $userId)->exists(),
            default => false,
        };
    }

    private function menteeProfileComplete(int $userId): bool
    {
        $user = DB::table('users')->select('avatar_id')->find($userId);
        $profile = DB::table('mentee_profiles')->select('bio')->where('user_id', $userId)->first();

        return $user !== null
            && $user->avatar_id !== null
            && $profile !== null
            && trim((string) $profile->bio) !== ''
            && DB::table('mentee_topic')->where('mentee_id', $userId)->exists();
    }

    private function mentorProfileComplete(int $userId): bool
    {
        $user = DB::table('users')->select('avatar_id')->find($userId);
        $profile = DB::table('mentor_profiles')->select('bio')->where('user_id', $userId)->first();

        return $user !== null
            && $user->avatar_id !== null
            && $profile !== null
            && trim((string) $profile->bio) !== ''
            && DB::table('mentor_topic')->where('mentor_id', $userId)->exists();
    }

    private function hasMenteeSchedule(int $userId): bool
    {
        if (! Schema::hasTable('mentee_availabilities')) {
            return false;
        }

        $col = Schema::hasColumn('mentee_availabilities', 'mentee_id') ? 'mentee_id' : 'user_id';

        return DB::table('mentee_availabilities')->where($col, $userId)->exists();
    }
}
