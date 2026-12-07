<?php

namespace App\Http\Controllers;

use App\Services\AuditLogger;
use App\Services\NotificationService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class SupportChatbotController extends Controller
{
    private const FAQ_BASE = [
        [
            'topic' => 'registrasi',
            'keywords' => ['daftar', 'registrasi', 'verifikasi', 'email', 'alumni', 'ktm', 'ijazah'],
            'answer' => 'Mahasiswa aktif mendaftar menggunakan email kampus @umrah.ac.id, sedangkan calon Mentor Alumni dapat mendaftar dengan email pribadi aktif. Setelah verifikasi email, calon Mentor mengunggah KTM/Surat Aktif atau Ijazah/SKL untuk diperiksa Mentor Verifier (maksimal 3 kali pengajuan).',
        ],
        [
            'topic' => 'topup',
            'keywords' => ['topup', 'top-up', 'koin', 'promo', 'bayar', 'paket', 'kedaluwarsa'],
            'answer' => 'Anda dapat mengisi Koin Utama melalui menu Dompet dengan memilih paket yang tersedia. Bonus Koin Promo berlaku 90 hari dan otomatis diprioritaskan saat pembayaran booking. Koin promo tidak dapat dicairkan menjadi uang tunai.',
        ],
        [
            'topic' => 'booking',
            'keywords' => ['pesan', 'booking', 'jadwal', 'batal', 'refund', 'tolak', 'konfirmasi'],
            'answer' => 'Pilih Mentor dan slot waktu pada halaman Cari Mentor untuk mengirim pengajuan. Pembatalan oleh Mentee >= 24 jam sebelum sesi mengembalikan 100% koin, 6–24 jam mengembalikan 50%, dan < 6 jam tidak mengembalikan koin. Jika Mentor menolak atau tidak merespons hingga sesi dimulai, koin kembali 100%.',
        ],
        [
            'topic' => 'checkin_otp',
            'keywords' => ['otp', 'check-in', 'checkin', 'meet', 'zoom', 'tautan', 'mulai'],
            'answer' => 'Setelah Mentor mengonfirmasi dengan tautan Google Meet atau Zoom, Mentor dan Mentee menekan tombol "Saya Sudah Hadir" sejak 15 menit sebelum sesi dimulai. Setelah Mentor check-in atau saat sesi dimulai, Mentor menayangkan kode OTP 6 digit untuk diserahkan ke Mentee. Mentee memasukkan OTP tersebut guna menyelesaikan sesi (maksimal 5 kali salah sebelum kasus masuk peninjauan admin).',
        ],
        [
            'topic' => 'sengketa',
            'keywords' => ['sengketa', 'banding', 'hadir', 'no-show', 'lapor', 'masalah', 'bukti'],
            'answer' => 'Jika terjadi kendala kehadiran atau pelaksanaan sesi, klik Ajukan Pengaduan Konflik / Lapor Mentor Tidak Hadir dan unggah bukti pendukung (PDF/JPG/PNG maksimal 5 MB). Trust & Safety Admin akan meninjau dan menetapkan putusan maksimal dalam 3 hari kerja.',
        ],
        [
            'topic' => 'payout',
            'keywords' => ['payout', 'cair', 'tarik', 'rekening', 'biaya', 'penghasilan', 'komisi'],
            'answer' => 'Penghasilan sesi Mentor berasal dari porsi Koin Utama setelah potongan komisi platform 20%. Penarikan dana ke rekening bank tersedia di menu Dompet Mentor dan akan diproses oleh Finance Admin (dikenai biaya administrasi 5%).',
        ],
    ];

    public function __construct(
        private AuditLogger $audit,
        private NotificationService $notify,
    ) {
    }

    public function history(Request $request): JsonResponse
    {
        if (! Schema::hasTable('chatbot_messages')) {
            return response()->json(['messages' => []]);
        }

        $rows = DB::table('chatbot_messages')
            ->where('user_id', (int) $request->user()->id)
            ->orderByDesc('id')
            ->limit(100)
            ->get()
            ->reverse()
            ->values()
            ->map(fn ($m) => [
                'id' => (int) $m->id,
                'sender' => $m->sender,
                'topic' => $m->topic,
                'body' => $m->body,
                'can_escalate' => (bool) $m->can_escalate,
                'created_at' => $m->created_at ? Carbon::parse($m->created_at)->utc()->toIso8601String() : null,
            ]);

        return response()->json(['messages' => $rows]);
    }

    public function ask(Request $request): JsonResponse
    {
        $data = $request->validate([
            'question' => ['required', 'string', 'min:2', 'max:500'],
        ]);

        $rawQuestion = trim($data['question']);
        $q = mb_strtolower($rawQuestion);

        $topic = 'umum';
        $answer = 'Maaf, saya belum menemukan jawaban spesifik untuk pertanyaan tersebut di panduan umum. Kamu bisa mencoba kata kunci seperti pendaftaran, top-up koin, pembatalan, check-in OTP, sengketa, atau pencairan dana Mentor—atau kirim Tiket Bantuan ke Admin.';
        $canEscalate = true;

        $privateTriggers = ['saldo saya', 'cek saldo', 'status topup saya', 'status payout saya', 'transaksi saya', 'rekening saya'];
        $matchedPrivate = false;
        foreach ($privateTriggers as $trigger) {
            if (str_contains($q, $trigger)) {
                $topic = 'privasi';
                $answer = 'Untuk menjaga keamanan data, asisten panduan hanya menjawab pertanyaan umum seputar cara penggunaan platform dan tidak dapat melihat saldo atau status transaksi pribadi Anda. Silakan buka halaman Dompet / Jadwal Sesi, atau buat Tiket Bantuan agar diperiksa langsung oleh Admin.';
                $matchedPrivate = true;
                break;
            }
        }

        if (! $matchedPrivate) {
            $best = null;
            $bestHits = 0;
            foreach (self::FAQ_BASE as $entry) {
                $hits = 0;
                foreach ($entry['keywords'] as $kw) {
                    if (str_contains($q, $kw)) {
                        $hits++;
                    }
                }
                if ($hits > $bestHits) {
                    $bestHits = $hits;
                    $best = $entry;
                }
            }

            if ($best && $bestHits > 0) {
                $topic = $best['topic'];
                $answer = $best['answer'];
            }
        }

        $userMessageId = null;
        $botMessageId = null;
        if (Schema::hasTable('chatbot_messages')) {
            $now = now();
            $uid = (int) $request->user()->id;
            $userMessageId = (int) DB::table('chatbot_messages')->insertGetId([
                'user_id' => $uid,
                'sender' => 'user',
                'topic' => null,
                'body' => $rawQuestion,
                'can_escalate' => false,
                'created_at' => $now,
            ]);
            $botMessageId = (int) DB::table('chatbot_messages')->insertGetId([
                'user_id' => $uid,
                'sender' => 'bot',
                'topic' => $topic,
                'body' => $answer,
                'can_escalate' => $canEscalate,
                'created_at' => $now,
            ]);
        }

        return response()->json([
            'topic' => $topic,
            'answer' => $answer,
            'can_escalate' => $canEscalate,
            'user_message_id' => $userMessageId,
            'bot_message_id' => $botMessageId,
        ]);
    }

    public function myTickets(Request $request): JsonResponse
    {
        $rows = DB::table('support_tickets')
            ->where('user_id', $request->user()->id)
            ->orderByDesc('id')
            ->limit(25)
            ->get();

        return response()->json(['tickets' => $rows]);
    }

    public function storeTicket(Request $request): JsonResponse
    {
        $data = $request->validate([
            'subject' => ['required', 'string', 'min:4', 'max:160'],
            'transcript' => ['nullable', 'string', 'max:4000'],
        ]);

        $transcript = trim((string) ($data['transcript'] ?? ''));

        if ($transcript !== '' && mb_strlen($transcript) < 10) {
            return response()->json([
                'message' => 'Transkrip percakapan minimal 10 karakter.',
                'errors' => ['transcript' => ['Transkrip percakapan minimal 10 karakter.']],
            ], 422);
        }

        if ($transcript === '' && Schema::hasTable('chatbot_messages')) {
            $history = DB::table('chatbot_messages')
                ->where('user_id', (int) $request->user()->id)
                ->orderByDesc('id')
                ->limit(30)
                ->get()
                ->reverse()
                ->values();

            if ($history->isNotEmpty()) {
                $built = $history
                    ->map(fn ($m) => ($m->sender === 'user' ? 'Pengguna' : 'Asisten').': '.$m->body)
                    ->implode("\n\n");
                $transcript = mb_substr($built, 0, 4000);
            }
        }

        if (mb_strlen($transcript) < 10) {
            return response()->json([
                'message' => 'Transkrip percakapan wajib diisi (minimal 10 karakter) atau ajukan pertanyaan ke asisten terlebih dahulu.',
                'errors' => ['transcript' => ['Transkrip percakapan minimal 10 karakter.']],
            ], 422);
        }

        $now = now();
        $id = DB::table('support_tickets')->insertGetId([
            'user_id' => $request->user()->id,
            'subject' => trim($data['subject']),
            'transcript' => $transcript,
            'status' => 'terbuka',
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $this->audit->record($request->user(), 'tiket.buat', 'support_ticket', $id, [
            'subject' => trim($data['subject']),
        ]);

        $this->notify->sendToRole(
            'admin_sengketa',
            'tiket_baru',
            'Tiket bantuan baru',
            $request->user()->name.' mengirim tiket bantuan: '.trim($data['subject']),
            ['ticket_id' => $id]
        );

        return response()->json([
            'message' => 'Tiket bantuan terkirim ke Trust & Safety Admin.',
            'ticket' => DB::table('support_tickets')->find($id),
        ], 201);
    }

    public function adminTickets(Request $request): JsonResponse
    {
        $data = $request->validate([
            'status' => ['nullable', 'in:terbuka,ditangani,selesai,semua'],
        ]);

        $q = DB::table('support_tickets')
            ->join('users', 'users.id', '=', 'support_tickets.user_id')
            ->orderByRaw("CASE support_tickets.status WHEN 'terbuka' THEN 0 WHEN 'ditangani' THEN 1 ELSE 2 END")
            ->orderByDesc('support_tickets.id');

        $status = $data['status'] ?? 'terbuka';
        if ($status !== 'semua') {
            $q->where('support_tickets.status', $status);
        }

        $rows = $q->limit(50)->get([
            'support_tickets.*',
            'users.name as user_name',
            'users.email as user_email',
            'users.role as user_role',
            'users.prodi as user_prodi',
        ]);

        return response()->json(['data' => $rows]);
    }

    public function replyTicket(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'reply' => ['required', 'string', 'min:5', 'max:2000'],
            'status' => ['required', 'in:ditangani,selesai'],
        ]);

        $ticket = DB::table('support_tickets')->find($id);
        if (! $ticket) {
            return response()->json(['message' => 'Tiket bantuan tidak ditemukan.'], 404);
        }

        $now = now();
        DB::table('support_tickets')->where('id', $id)->update([
            'status' => $data['status'],
            'admin_reply' => trim($data['reply']),
            'handled_by' => $request->user()->id,
            'handled_at' => $now,
            'updated_at' => $now,
        ]);

        $this->audit->record($request->user(), 'tiket.balas', 'support_ticket', $id, [
            'status' => $data['status'],
        ]);

        $this->notify->send(
            (int) $ticket->user_id,
            'tiket_dibalas',
            'Tanggapan tiket bantuan',
            'Admin menanggapi tiket "'.$ticket->subject.'": '.mb_substr(trim($data['reply']), 0, 160),
            ['ticket_id' => $id]
        );

        return response()->json([
            'message' => 'Tanggapan tiket bantuan berhasil dikirim.',
            'ticket' => DB::table('support_tickets')->find($id),
        ]);
    }
}
