<?php

namespace App\Http\Controllers;

use App\Models\Booking;
use App\Services\AuditLogger;
use App\Services\FirebaseService;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;

class ChatController extends Controller
{
    public function __construct(
        private AuditLogger $audit,
        private NotificationService $notify,
        private FirebaseService $firebase,
    ) {
    }

    public function conversations(Request $request): JsonResponse
    {
        $uid = (int) $request->user()->id;

        $bookings = Booking::with(['mentor:id,name,prodi,avatar_id', 'mentee:id,name,prodi,avatar_id', 'topic:id,name'])
            ->where(fn ($q) => $q->where('mentee_id', $uid)->orWhere('mentor_id', $uid))
            ->where('status', '!=', 'menunggu')
            ->orderByDesc('updated_at')
            ->limit(40)
            ->get();

        $ids = $bookings->pluck('id')->all();
        $lastMessageIds = empty($ids)
            ? collect()
            : DB::table('chat_messages')
                ->whereIn('booking_id', $ids)
                ->selectRaw('MAX(id) AS max_id')
                ->groupBy('booking_id')
                ->pluck('max_id');

        $lastMessages = $lastMessageIds->isEmpty()
            ? collect()
            : DB::table('chat_messages')
                ->whereIn('id', $lastMessageIds->all())
                ->get()
                ->keyBy('booking_id');

        $unreadCounts = empty($ids)
            ? collect()
            : DB::table('chat_messages')
                ->whereIn('booking_id', $ids)
                ->where('sender_id', '!=', $uid)
                ->whereNull('read_at')
                ->selectRaw('booking_id, COUNT(*) AS n')
                ->groupBy('booking_id')
                ->pluck('n', 'booking_id');

        $openMinutes = (int) config('mentlify.session.checkin_open_minutes', 15);
        $now = now();
        $list = $bookings->map(function (Booking $b) use ($uid, $lastMessages, $unreadCounts, $openMinutes, $now) {
            [$canSend, $lockReason] = $this->resolveWritable($b);
            $isMentee = (int) $b->mentee_id === $uid;
            $other = $isMentee ? $b->mentor : $b->mentee;
            $last = $lastMessages->get($b->id);
            $meetingOpen = $b->start_at && $now->gte($b->start_at->copy()->subMinutes($openMinutes));

            return [
                'booking_id' => (int) $b->id,
                'code' => '#BK-'.str_pad((string) $b->id, 4, '0', STR_PAD_LEFT),
                'my_role' => $isMentee ? 'mentee' : 'mentor',
                'status' => $b->status,
                'topic' => $b->topic?->name ?? 'Bimbingan Umum',
                'start_at' => $b->start_at?->utc()->toIso8601String(),
                'end_at' => $b->end_at?->utc()->toIso8601String(),
                'meeting_url' => (in_array($b->status, ['dikonfirmasi', 'berlangsung'], true) && $meetingOpen) ? $b->meeting_url : null,
                'other' => [
                    'id' => (int) ($other?->id ?? 0),
                    'name' => $other?->name ?? 'Pengguna',
                    'prodi' => $other?->prodi,
                    'avatar_id' => $other?->avatar_id,
                ],
                'can_send' => $canSend,
                'lock_reason' => $lockReason,
                'unread_count' => (int) ($unreadCounts[$b->id] ?? 0),
                'last_message' => $last ? [
                    'body' => $last->body ?: ($last->attachment_name ? '[Lampiran] '.$last->attachment_name : ''),
                    'created_at' => $last->created_at,
                ] : null,
            ];
        })->values();

        return response()->json(['conversations' => $list]);
    }

    public function messages(Request $request, int $id): JsonResponse
    {
        [$b, $isAdmin] = $this->authorizeAccess($request, $id);
        if (! $b) {
            return response()->json(['message' => 'Percakapan tidak ditemukan atau tidak memiliki akses.'], 403);
        }

        if ($isAdmin) {
            $this->audit->record($request->user(), 'obrolan.akses_admin', 'booking', (int) $b->id, [
                'booking_status' => $b->status,
            ]);
        } elseif ($request->user()->account_status !== 'suspended') {
            DB::table('chat_messages')
                ->where('booking_id', $b->id)
                ->where('sender_id', '!=', (int) $request->user()->id)
                ->whereNull('read_at')
                ->update(['read_at' => now()]);
        }

        [$canSend, $lockReason] = $this->resolveWritable($b);
        $uid = (int) $request->user()->id;

        $rows = DB::table('chat_messages')
            ->where('booking_id', $b->id)
            ->orderBy('id')
            ->get()
            ->map(fn ($m) => $this->presentMessage($m, $uid));

        return response()->json([
            'booking_id' => (int) $b->id,
            'status' => $b->status,
            'can_send' => $isAdmin ? false : $canSend,
            'lock_reason' => $isAdmin ? 'Mode peninjauan hanya-baca Admin.' : $lockReason,
            'messages' => $rows,
        ]);
    }

    public function send(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        $b = Booking::where(fn ($q) => $q->where('mentee_id', $user->id)->orWhere('mentor_id', $user->id))
            ->find($id);

        if (! $b) {
            return response()->json(['message' => 'Booking tidak ditemukan.'], 404);
        }

        [$canSend, $lockReason] = $this->resolveWritable($b);
        if (! $canSend) {
            return response()->json(['message' => $lockReason ?: 'Obrolan bersifat hanya-baca.'], 409);
        }

        $data = $request->validate([
            'body' => ['nullable', 'string', 'max:2000'],
            'attachment' => ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png', 'max:5120'],
        ], [
            'body.max' => 'Pesan maksimal 2.000 karakter.',
            'attachment.mimes' => 'Berkas harus berformat PDF, JPG, atau PNG.',
            'attachment.max' => 'Ukuran berkas maksimal 5 MB.',
        ]);

        $bodyText = trim((string) ($data['body'] ?? ''));
        if ($bodyText === '' && ! $request->hasFile('attachment')) {
            return response()->json(['message' => 'Tuliskan pesan atau lampirkan berkas terlebih dahulu.'], 422);
        }

        $attPath = null;
        $attName = null;
        $attMime = null;
        $attSize = null;
        if ($request->hasFile('attachment')) {
            $file = $request->file('attachment');
            $attPath = $file->store('chat/'.$b->id);
            $rawName = basename((string) $file->getClientOriginalName());
            $attName = mb_substr((string) preg_replace('/[\r\n\x00-\x1F\/\\\\]+/', '_', $rawName), 0, 180) ?: 'lampiran';
            $attMime = (string) ($file->getMimeType() ?: 'application/octet-stream');
            $attSize = $file->getSize();
        }

        $now = now();
        $senderRole = (int) $b->mentee_id === (int) $user->id ? 'mentee' : 'mentor';
        $msgId = DB::table('chat_messages')->insertGetId([
            'booking_id' => $b->id,
            'sender_id' => $user->id,
            'sender_role' => $senderRole,
            'body' => $bodyText !== '' ? $bodyText : null,
            'attachment_path' => $attPath,
            'attachment_name' => $attName,
            'attachment_mime' => $attMime,
            'attachment_size' => $attSize,
            'read_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $recipientId = $senderRole === 'mentee' ? (int) $b->mentor_id : (int) $b->mentee_id;
        $this->notify->send(
            $recipientId,
            'pesan_baru',
            'Pesan baru di obrolan sesi',
            $user->name.' mengirim pesan pada sesi #'.$b->id.'.',
            ['booking_id' => (int) $b->id]
        );

        $saved = DB::table('chat_messages')->find($msgId);
        $presented = $this->presentMessage($saved, (int) $user->id);

        try {
            $this->firebase->mirrorChatMessage((int) $b->id, $presented);
        } catch (\Throwable $e) {
            report($e);
        }

        return response()->json([
            'message' => $presented,
        ], 201);
    }

    public function attachment(Request $request, int $id, int $msgId): Response
    {
        [$b, $isAdmin] = $this->authorizeAccess($request, $id);
        abort_unless((bool) $b, 403, 'Tidak memiliki akses ke berkas obrolan.');

        $msg = DB::table('chat_messages')->where('booking_id', $b->id)->where('id', $msgId)->first();
        abort_unless((bool) ($msg && $msg->attachment_path && Storage::exists($msg->attachment_path)), 404, 'Berkas tidak ditemukan.');

        if ($isAdmin) {
            $this->audit->record($request->user(), 'obrolan.lampiran_admin', 'chat_message', $msgId, ['booking_id' => $b->id]);
        }

        return Storage::response($msg->attachment_path, $msg->attachment_name ?: 'lampiran', [
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function authorizeAccess(Request $request, int $bookingId): array
    {
        $user = $request->user();
        $b = Booking::find($bookingId);
        if (! $b) {
            return [null, false];
        }

        if ((int) $b->mentee_id === (int) $user->id || (int) $b->mentor_id === (int) $user->id) {
            return [$b, false];
        }

        if (in_array($user->role, ['admin_sengketa', 'super_admin'], true)) {
            $inDispute = in_array($b->status, [Booking::STATUS_PENINJAUAN, 'refund_sengketa', 'dibatalkan_admin', 'selesai_admin'], true)
                || DB::table('disputes')->where('booking_id', $b->id)->exists();
            if ($inDispute) {
                return [$b, true];
            }
        }

        return [null, false];
    }

    private function resolveWritable(Booking $b): array
    {
        if ($b->status === 'menunggu') {
            return [false, 'Obrolan terbuka setelah Mentor mengonfirmasi booking.'];
        }

        if (in_array($b->status, ['ditolak', 'kedaluwarsa', 'dibatalkan_mentee', 'dibatalkan_mentor', 'dibatalkan_sistem', 'dibatalkan_admin', 'refund_sengketa'], true)) {
            return [false, 'Percakapan dikunci karena sesi dibatalkan atau berakhir.'];
        }

        if (in_array($b->status, ['selesai', 'selesai_admin'], true) && $b->completed_at) {
            if (now()->gt($b->completed_at->copy()->addDays(7))) {
                return [false, 'Percakapan dikunci 7 hari setelah sesi selesai.'];
            }
        }

        return [true, null];
    }

    private function presentMessage(object $m, int $viewerId): array
    {
        return [
            'id' => (int) $m->id,
            'booking_id' => (int) $m->booking_id,
            'sender_id' => $m->sender_id ? (int) $m->sender_id : null,
            'sender_role' => $m->sender_role,
            'is_mine' => (int) ($m->sender_id ?? 0) === $viewerId,
            'body' => $m->body,
            'has_attachment' => ! empty($m->attachment_path),
            'attachment_name' => $m->attachment_name,
            'attachment_size' => $m->attachment_size ? (int) $m->attachment_size : null,
            'read' => ! empty($m->read_at),
            'created_at' => $m->created_at,
        ];
    }
}
