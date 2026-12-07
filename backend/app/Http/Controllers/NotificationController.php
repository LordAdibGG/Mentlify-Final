<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\HandlesRuleErrors;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class NotificationController extends Controller
{
    use HandlesRuleErrors;

    public function index(Request $request): JsonResponse
    {
        $uid = $request->user()->id;
        $q = DB::table('app_notifications')->where('user_id', $uid)->orderByDesc('id');

        if ($request->boolean('unread')) {
            $q->whereNull('read_at');
        }

        $page = $q->paginate(20);

        return response()->json([
            'unread_count' => DB::table('app_notifications')->where('user_id', $uid)->whereNull('read_at')->count(),
            'data' => collect($page->items())->map(fn ($n) => $this->present($n))->values(),
            'meta' => $this->pageMeta($page),
        ]);
    }

    public function read(Request $request, int $id): JsonResponse
    {
        $n = DB::table('app_notifications')->where('user_id', $request->user()->id)->find($id);

        if (! $n) {
            return response()->json(['message' => 'Notifikasi tidak ditemukan.'], 404);
        }

        if (! $n->read_at) {
            DB::table('app_notifications')->where('id', $id)->update(['read_at' => now()]);
        }

        return response()->json(['notification' => $this->present(DB::table('app_notifications')->find($id))]);
    }

    public function readAll(Request $request): JsonResponse
    {
        $n = DB::table('app_notifications')->where('user_id', $request->user()->id)->whereNull('read_at')->update(['read_at' => now()]);

        return response()->json(['message' => 'Semua notifikasi ditandai sudah dibaca.', 'updated' => $n]);
    }

    public function registerFcmToken(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string', 'min:20', 'max:4096'],
            'device_label' => ['nullable', 'string', 'max:120'],
        ]);

        if (! Schema::hasTable('fcm_tokens')) {
            return response()->json(['message' => 'Penyimpanan token push belum tersedia.'], 503);
        }

        $plain = trim($data['token']);
        $hash = hash('sha256', $plain);
        $now = now();

        DB::table('fcm_tokens')->updateOrInsert(
            ['token_hash' => $hash],
            [
                'user_id' => (int) $request->user()->id,
                'token' => $plain,
                'device_label' => isset($data['device_label']) ? trim((string) $data['device_label']) : null,
                'last_used_at' => $now,
                'updated_at' => $now,
                'created_at' => $now,
            ]
        );

        return response()->json(['message' => 'Token push notification berhasil didaftarkan.'], 201);
    }

    public function unregisterFcmToken(Request $request): JsonResponse
    {
        if (! Schema::hasTable('fcm_tokens')) {
            return response()->json(['message' => 'Token push notification dihapus.']);
        }

        $token = trim((string) $request->input('token', ''));
        $q = DB::table('fcm_tokens')->where('user_id', (int) $request->user()->id);
        if ($token !== '') {
            $q->where('token_hash', hash('sha256', $token));
        }
        $q->delete();

        return response()->json(['message' => 'Token push notification berhasil dihapus.']);
    }

    public function preferences(Request $request): JsonResponse
    {
        return response()->json([
            'preferences' => self::mergePreferences($request->user()->notification_preferences),
        ]);
    }

    public function updatePreferences(Request $request): JsonResponse
    {
        $data = $request->validate([
            'emailAktif' => ['required', 'boolean'],
            'pushAktif' => ['required', 'boolean'],
            'email' => ['required', 'array'],
            'email.statusSesi' => ['required', 'boolean'],
            'email.pengingatSesi' => ['required', 'boolean'],
            'email.ringkasanMingguan' => ['required', 'boolean'],
            'push' => ['required', 'array'],
            'push.pengingatSatuJam' => ['required', 'boolean'],
            'push.pesanBaru' => ['required', 'boolean'],
            'push.misiStreak' => ['required', 'boolean'],
        ]);

        $merged = self::mergePreferences($data);
        $user = $request->user();
        $user->notification_preferences = $merged;
        $user->save();

        return response()->json([
            'message' => 'Preferensi notifikasi berhasil disimpan ke akun Anda.',
            'preferences' => $merged,
        ]);
    }

    public static function mergePreferences(?array $saved): array
    {
        $defaults = [
            'emailAktif' => true,
            'pushAktif' => true,
            'email' => [
                'statusSesi' => true,
                'pengingatSesi' => true,
                'ringkasanMingguan' => false,
            ],
            'push' => [
                'pengingatSatuJam' => true,
                'pesanBaru' => true,
                'misiStreak' => false,
            ],
        ];

        if (! is_array($saved)) {
            return $defaults;
        }

        return [
            'emailAktif' => array_key_exists('emailAktif', $saved) ? (bool) $saved['emailAktif'] : $defaults['emailAktif'],
            'pushAktif' => array_key_exists('pushAktif', $saved) ? (bool) $saved['pushAktif'] : $defaults['pushAktif'],
            'email' => [
                'statusSesi' => array_key_exists('statusSesi', $saved['email'] ?? []) ? (bool) $saved['email']['statusSesi'] : $defaults['email']['statusSesi'],
                'pengingatSesi' => array_key_exists('pengingatSesi', $saved['email'] ?? []) ? (bool) $saved['email']['pengingatSesi'] : $defaults['email']['pengingatSesi'],
                'ringkasanMingguan' => array_key_exists('ringkasanMingguan', $saved['email'] ?? []) ? (bool) $saved['email']['ringkasanMingguan'] : $defaults['email']['ringkasanMingguan'],
            ],
            'push' => [
                'pengingatSatuJam' => array_key_exists('pengingatSatuJam', $saved['push'] ?? []) ? (bool) $saved['push']['pengingatSatuJam'] : $defaults['push']['pengingatSatuJam'],
                'pesanBaru' => array_key_exists('pesanBaru', $saved['push'] ?? []) ? (bool) $saved['push']['pesanBaru'] : $defaults['push']['pesanBaru'],
                'misiStreak' => array_key_exists('misiStreak', $saved['push'] ?? []) ? (bool) $saved['push']['misiStreak'] : $defaults['push']['misiStreak'],
            ],
        ];
    }

    private function present(object $n): array
    {
        return [
            'id' => (int) $n->id,
            'type' => $n->type,
            'title' => $n->title,
            'body' => $n->body,
            'data' => $n->data ? json_decode($n->data, true) : null,
            'read' => $n->read_at !== null,
            'created_at' => \Carbon\Carbon::parse($n->created_at)->utc()->toIso8601String(),
        ];
    }
}
