<?php

namespace App\Http\Controllers;

use App\Models\MenteeAvailability;
use App\Services\GamificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class MenteeAvailabilityController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $this->requireWallet($request);

        return response()->json(
            MenteeAvailability::where('mentee_id', $request->user()->id)
                ->orderBy('day_of_week')->orderBy('start_time')->get()
        );
    }

    public function store(Request $request): JsonResponse
    {
        $this->requireWallet($request);

        $data = $request->validate([
            'day_of_week' => ['required', 'integer', 'between:1,7'],
            'start_time' => ['required', 'regex:/^([01]\d|2[0-3]):00$/'],
            'end_time' => ['required', 'regex:/^(0[1-9]|1\d|2[0-3]|24):00$/'],
            'timezone' => ['required', 'in:WIB,WITA,WIT'],
        ], [
            'start_time.regex' => 'Jam mulai harus berformat HH:00 (menit harus 00).',
            'end_time.regex' => 'Jam selesai harus berformat HH:00 (menit harus 00), maksimal 24:00.',
        ]);

        if (strcmp($data['end_time'], $data['start_time']) <= 0) {
            throw ValidationException::withMessages([
                'end_time' => 'Jam selesai harus setelah jam mulai dan tidak melewati tengah malam.',
            ]);
        }

        $menteeId = $request->user()->id;

        if (MenteeAvailability::where('mentee_id', $menteeId)->where('timezone', '!=', $data['timezone'])->exists()) {
            throw ValidationException::withMessages(['timezone' => 'Semua jadwal harus memakai zona waktu yang sama.']);
        }

        $start = $data['start_time'].':00';
        $end = $data['end_time'].':00';

        $overlap = MenteeAvailability::where('mentee_id', $menteeId)
            ->where('day_of_week', $data['day_of_week'])
            ->where('start_time', '<', $end)
            ->where('end_time', '>', $start)
            ->exists();

        if ($overlap) {
            throw ValidationException::withMessages(['start_time' => 'Jadwal bertumpuk dengan slot yang sudah ada di hari yang sama.']);
        }

        $slot = MenteeAvailability::create([
            'mentee_id' => $menteeId,
            'day_of_week' => $data['day_of_week'],
            'start_time' => $start,
            'end_time' => $end,
            'timezone' => $data['timezone'],
        ]);

        app(GamificationService::class)->syncMissions($request->user());

        return response()->json(['message' => 'Jadwal luang ditambahkan.', 'availability' => $slot], 201);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $this->requireWallet($request);

        MenteeAvailability::where('mentee_id', $request->user()->id)->findOrFail($id)->delete();

        return response()->json(['message' => 'Jadwal luang dihapus.']);
    }

    private function requireWallet(Request $request): void
    {
        abort_unless($request->user()->menteeProfile()->exists(), 403, 'Akun ini belum punya profil mentee.');
    }
}
