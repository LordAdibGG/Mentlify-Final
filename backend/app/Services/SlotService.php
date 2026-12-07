<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\MenteeAvailability;
use App\Models\MentorProfile;
use Carbon\Carbon;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class SlotService
{
    public const TIMEZONES = [
        'WIB' => 'Asia/Jakarta',
        'WITA' => 'Asia/Makassar',
        'WIT' => 'Asia/Jayapura',
    ];

    public function mentorTimezone(MentorProfile $m): string
    {
        $code = $m->availabilities->first()?->timezone
            ?? DB::table('availabilities')->where('mentor_id', $m->user_id)->value('timezone')
            ?? 'WIB';

        return self::TIMEZONES[$code] ?? 'Asia/Jakarta';
    }

    public function mentorSlots(MentorProfile $m): Collection
    {
        $slots = $this->expand($m->availabilities);
        $tz = $this->mentorTimezone($m);

        $blockIntervals = DB::table('date_blocks')
            ->where('mentor_id', $m->user_id)
            ->where('date', '>=', now()->subDays(2)->toDateString())
            ->get(['date', 'start_time', 'end_time'])
            ->map(function ($b) use ($tz) {
                $d = substr((string) $b->date, 0, 10);
                if (! empty($b->start_time) && ! empty($b->end_time)) {
                    $st = substr((string) $b->start_time, 0, 5);
                    $et = substr((string) $b->end_time, 0, 5);
                    $from = Carbon::parse($d.' '.$st, $tz)->utc()->timestamp;
                    $to = $et === '24:00'
                        ? Carbon::parse($d, $tz)->addDay()->startOfDay()->utc()->timestamp
                        : Carbon::parse($d.' '.$et, $tz)->utc()->timestamp;
                } else {
                    $from = Carbon::parse($d, $tz)->startOfDay()->utc()->timestamp;
                    $to = Carbon::parse($d, $tz)->addDay()->startOfDay()->utc()->timestamp;
                }

                return [$from, $to];
            })
            ->all();

        $booked = Booking::where('mentor_id', $m->user_id)
            ->where('active_slot', 1)
            ->where('start_at', '>=', now()->utc()->subHours(2))
            ->pluck('start_at')
            ->map(fn ($d) => $d->timestamp)
            ->all();

        return $slots
            ->reject(function ($x) use ($blockIntervals, $booked) {
                $ts = $x['start']->timestamp;
                if (in_array($ts, $booked, true)) {
                    return true;
                }
                foreach ($blockIntervals as [$from, $to]) {
                    if ($ts >= $from && $ts < $to) {
                        return true;
                    }
                }

                return false;
            })
            ->map(fn ($x) => $x['start'])
            ->sortBy(fn ($s) => $s->timestamp)
            ->values();
    }

    public function menteeSlots(int $userId): Collection
    {
        $rows = MenteeAvailability::where('mentee_id', $userId)->get();

        return $this->expand($rows)
            ->map(fn ($x) => $x['start'])
            ->sortBy(fn ($s) => $s->timestamp)
            ->values();
    }

    public function intersect(Collection $mentorSlots, Collection $menteeSlots): Collection
    {
        $set = $menteeSlots->map(fn ($s) => $s->timestamp)->flip();

        return $mentorSlots->filter(fn ($s) => $set->has($s->timestamp))->values();
    }

    private function expand(iterable $availabilities): Collection
    {
        $cfg = config('mentlify.recommendation');
        $minStart = now()->addHours((int) $cfg['min_lead_hours'])->utc();
        $maxStart = now()->addDays((int) $cfg['horizon_days'])->utc();

        $out = collect();

        foreach ($availabilities as $a) {
            if (isset($a->is_active) && ! (bool) $a->is_active) {
                continue;
            }
            $tz = self::TIMEZONES[$a->timezone] ?? 'Asia/Jakarta';

            [$sh, $sm] = array_map('intval', explode(':', substr($a->start_time, 0, 5)));
            [$eh, $em] = array_map('intval', explode(':', substr($a->end_time, 0, 5)));

            $startMin = (int) (ceil(($sh * 60 + $sm) / 60) * 60);
            $endMin = $eh * 60 + $em;

            for ($d = 0; $d <= (int) $cfg['horizon_days'] + 1; $d++) {
                $day = now($tz)->startOfDay()->addDays($d);

                if ($day->dayOfWeekIso !== (int) $a->day_of_week) {
                    continue;
                }

                for ($t = $startMin; $t + 60 <= $endMin; $t += 60) {
                    $start = $day->copy()->addMinutes($t)->utc();

                    if ($start->gte($minStart) && $start->lt($maxStart)) {
                        $out->push(['start' => $start, 'local_date' => $day->toDateString()]);
                    }
                }
            }
        }

        return $out;
    }
}
