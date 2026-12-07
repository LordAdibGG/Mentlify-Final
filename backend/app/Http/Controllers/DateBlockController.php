<?php

namespace App\Http\Controllers;

use App\Models\Booking;
use App\Models\DateBlock;
use App\Models\MentorProfile;
use App\Services\SlotService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class DateBlockController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return response()->json(
            DateBlock::where('mentor_id', $request->user()->id)
                ->where('date', '>=', now()->subDay()->toDateString())
                ->orderBy('date')
                ->orderByRaw('CASE WHEN start_time IS NULL THEN 0 ELSE 1 END')
                ->orderBy('start_time')
                ->get()
        );
    }

    public function store(Request $request, SlotService $slots): JsonResponse
    {
        $data = $request->validate([
            'date' => ['required', 'date_format:Y-m-d', 'after_or_equal:today', 'before_or_equal:'.now()->addYear()->toDateString()],
            'start_time' => ['nullable', 'required_with:end_time', 'regex:/^([01]\d|2[0-3]):00$/'],
            'end_time' => ['nullable', 'required_with:start_time', 'regex:/^(0[1-9]|1\d|2[0-3]|24):00$/'],
            'reason' => ['nullable', 'string', 'max:200'],
        ], [
            'date.after_or_equal' => 'Tanggal blokir tidak boleh di masa lalu.',
            'date.before_or_equal' => 'Tanggal blokir maksimal satu tahun ke depan.',
            'start_time.regex' => 'Jam mulai harus berformat HH:00 (menit 00).',
            'end_time.regex' => 'Jam selesai harus berformat HH:00 (maksimal 24:00).',
        ]);

        $hasRange = ! empty($data['start_time']) && ! empty($data['end_time']);
        if ($hasRange && strcmp($data['end_time'], $data['start_time']) <= 0) {
            throw ValidationException::withMessages([
                'end_time' => 'Jam selesai harus setelah jam mulai pada hari yang sama.',
            ]);
        }

        $mentorId = $request->user()->id;
        $existing = DateBlock::where('mentor_id', $mentorId)
            ->where('date', $data['date'])
            ->get();

        if (! $hasRange) {
            if ($existing->isNotEmpty()) {
                throw ValidationException::withMessages([
                    'date' => $existing->contains(fn ($b) => $b->start_time === null)
                        ? 'Tanggal ini sudah diblokir.'
                        : 'Sudah ada blokir rentang jam di tanggal ini. Hapus dulu jika ingin memblokir sepanjang hari.',
                ]);
            }
        } else {
            $newStart = $data['start_time'].':00';
            $newEnd = $data['end_time'].':00';

            foreach ($existing as $item) {
                if ($item->start_time === null || $item->end_time === null) {
                    throw ValidationException::withMessages([
                        'date' => 'Tanggal ini sudah diblokir sepanjang hari.',
                    ]);
                }

                if ($item->start_time < $newEnd && $item->end_time > $newStart) {
                    throw ValidationException::withMessages([
                        'start_time' => 'Rentang jam bertumpuk dengan blokir yang sudah ada pada tanggal ini.',
                    ]);
                }
            }
        }

        $tz = $slots->mentorTimezone(MentorProfile::with('availabilities')->findOrFail($mentorId));
        if ($hasRange) {
            $from = Carbon::parse($data['date'].' '.$data['start_time'], $tz)->utc();
            $to = $data['end_time'] === '24:00'
                ? Carbon::parse($data['date'], $tz)->addDay()->startOfDay()->utc()
                : Carbon::parse($data['date'].' '.$data['end_time'], $tz)->utc();
        } else {
            $from = Carbon::parse($data['date'], $tz)->startOfDay()->utc();
            $to = $from->copy()->addDay();
        }

        // Sesuai SRS MATCH-02 / MATCH-04: blokir hanya menutup penawaran slot ke depan,
        // tidak membatalkan booking yang sudah ada; tampilkan jumlah booking terdampak sebagai peringatan.
        $affectedCount = Booking::where('mentor_id', $mentorId)
            ->whereIn('status', Booking::ACTIVE)
            ->where('start_at', '<', $to)
            ->where('end_at', '>', $from)
            ->count();

        $block = DateBlock::create([
            'mentor_id' => $mentorId,
            'date' => $data['date'],
            'start_time' => $hasRange ? $data['start_time'].':00' : null,
            'end_time' => $hasRange ? $data['end_time'].':00' : null,
            'reason' => $data['reason'] ?? null,
        ]);

        return response()->json([
            'message' => $hasRange ? 'Rentang jam pada tanggal tersebut diblokir.' : 'Tanggal diblokir.',
            'date_block' => $block,
            'affected_active_bookings' => $affectedCount,
            'warning' => $affectedCount > 0
                ? 'Terdapat '.$affectedCount.' booking aktif pada jadwal ini. Blokir tidak membatalkan sesi yang sudah ada—batalkan manual di Jadwal Sesi jika berhalangan.'
                : null,
        ], 201);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        DateBlock::where('mentor_id', $request->user()->id)->findOrFail($id)->delete();

        return response()->json(['message' => 'Blokir tanggal dihapus.']);
    }
}
