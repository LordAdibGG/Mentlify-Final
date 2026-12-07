<?php

namespace App\Http\Controllers;

use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class HolidayController extends Controller
{
    public function __construct(private AuditLogger $audit)
    {
    }

    public function index(): JsonResponse
    {
        $holidays = DB::table('holidays')
            ->orderBy('date')
            ->get(['id', 'date', 'name'])
            ->map(fn ($h) => [
                'id' => (int) $h->id,
                'date' => substr((string) $h->date, 0, 10),
                'name' => $h->name,
            ]);

        return response()->json([
            'holidays' => $holidays,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'date' => ['required', 'date_format:Y-m-d', 'unique:holidays,date'],
            'name' => ['required', 'string', 'max:120'],
        ], [
            'date.unique' => 'Tanggal itu sudah ada di tabel libur.',
        ]);

        $id = DB::table('holidays')->insertGetId($data + ['created_at' => now(), 'updated_at' => now()]);
        $this->audit->record($request->user(), 'libur.tambah', 'holiday', $id, $data);

        return response()->json(['message' => 'Hari libur ditambahkan.', 'holiday' => ['id' => $id] + $data], 201);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $h = DB::table('holidays')->find($id);

        if (! $h) {
            return response()->json(['message' => 'Hari libur tidak ditemukan.'], 404);
        }

        DB::table('holidays')->where('id', $id)->delete();
        $this->audit->record($request->user(), 'libur.hapus', 'holiday', $id, ['date' => substr((string) $h->date, 0, 10), 'name' => $h->name]);

        return response()->json(['message' => 'Hari libur dihapus.']);
    }
}
