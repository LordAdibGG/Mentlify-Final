<?php

namespace App\Http\Controllers;

use App\Exceptions\BookingException;
use App\Models\Booking;
use App\Services\DisputeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class DisputeController extends Controller
{
    public function __construct(private DisputeService $disputes)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $uid = $request->user()->id;

        $q = DB::table('disputes')
            ->join('bookings', 'bookings.id', '=', 'disputes.booking_id')
            ->where(fn ($w) => $w->where('bookings.mentee_id', $uid)->orWhere('bookings.mentor_id', $uid))
            ->orderByDesc('disputes.id')
            ->select('disputes.*');

        $page = $q->paginate(20);
        $page->getCollection()->transform(fn ($d) => $this->disputes->present($d));

        return response()->json($page);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $uid = $request->user()->id;
        $d = DB::table('disputes')->find($id);
        $b = $d ? Booking::with(['mentor:id,name', 'mentee:id,name', 'topic'])->find($d->booking_id) : null;

        if (! $d || ! $b || ! in_array($uid, [(int) $b->mentee_id, (int) $b->mentor_id], true)) {
            return response()->json(['message' => 'Sengketa tidak ditemukan.'], 404);
        }

        return response()->json([
            'dispute' => $this->disputes->present($d) + [
                'your_role' => (int) $b->mentee_id === (int) $uid ? 'mentee' : 'mentor',
                'booking' => [
                    'id' => $b->id,
                    'start_at' => $b->start_at->format('Y-m-d\TH:i:s\Z'),
                    'end_at' => $b->end_at->format('Y-m-d\TH:i:s\Z'),
                    'mentor' => ['id' => $b->mentor_id, 'name' => $b->mentor?->name],
                    'mentee' => ['id' => $b->mentee_id, 'name' => $b->mentee?->name],
                    'topic' => $b->topic?->name,
                    'status' => $b->status,
                ],
                'notes' => $this->notes($id),
            ],
        ]);
    }

    public function note(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'body' => ['required', 'string', 'min:5', 'max:2000'],
            'attachment' => ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png', 'max:5120'],
        ], [
            'attachment.mimes' => 'Bukti harus berformat PDF, JPG, atau PNG.',
            'attachment.max' => 'Ukuran bukti maksimal 5 MB.',
        ]);

        $path = null;
        $name = null;
        if ($request->hasFile('attachment')) {
            $file = $request->file('attachment');
            $path = $file->store('disputes/'.$id);
            $rawName = basename((string) $file->getClientOriginalName());
            $name = mb_substr((string) preg_replace('/[\r\n\x00-\x1F\/\\\\]+/', '_', $rawName), 0, 255) ?: 'bukti-sengketa';
        }

        try {
            $this->disputes->addNote($request->user(), $id, $data['body'], $path, $name);
        } catch (BookingException $e) {
            if ($path) {
                Storage::delete($path);
            }

            return response()->json(['message' => $e->getMessage(), 'code' => $e->errorCode], $e->status);
        }

        return response()->json([
            'message' => 'Klarifikasi terkirim. Hitungan SLA tidak berhenti.',
            'notes' => $this->notes($id),
        ], 201);
    }

    public function attachment(Request $request, int $id, int $noteId)
    {
        $uid = $request->user()->id;
        $d = DB::table('disputes')->find($id);
        $b = $d ? Booking::find($d->booking_id) : null;

        if (! $d || ! $b || ! in_array($uid, [(int) $b->mentee_id, (int) $b->mentor_id], true)) {
            return response()->json(['message' => 'Sengketa tidak ditemukan.'], 404);
        }

        $note = DB::table('dispute_notes')->where('dispute_id', $id)->find($noteId);
        if (! $note || ! $note->attachment_path || ! Storage::exists($note->attachment_path)) {
            return response()->json(['message' => 'Lampiran tidak ditemukan.'], 404);
        }

        return Storage::response($note->attachment_path, $note->attachment_name ?: 'bukti-sengketa', [
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function notes(int $id): array
    {
        return DB::table('dispute_notes')->where('dispute_id', $id)->orderBy('id')->get()
            ->map(fn ($n) => [
                'id' => (int) $n->id,
                'author_role' => $n->author_role,
                'kind' => $n->kind,
                'body' => $n->body,
                'has_attachment' => (bool) $n->attachment_path,
                'attachment_name' => $n->attachment_name,
                'created_at' => $this->disputes->iso($n->created_at),
            ])->all();
    }
}
