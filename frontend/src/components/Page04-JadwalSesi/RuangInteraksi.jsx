import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    AlertTriangle,
    ArrowLeft,
    ArrowUpRight,
    BookOpen,
    CalendarDays,
    CheckCheck,
    Clock,
    FileText,
    Lock,
    Paperclip,
    Search,
    Send,
    ShieldCheck,
    User,
    UserRound,
    Video,
    X,
} from 'lucide-react';
import { tokenStore } from '../../api/client.js';
import {
    fetchMessageAttachmentBlob,
    listBookingMessages,
    listChatConversations,
    sendBookingMessage,
} from '../../api/booking.js';
import { isFirebaseConfigured, subscribeBookingMessages } from '../../lib/firebase.js';

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

const DEMO_CONVERSATIONS = [
    {
        booking_id: 'demo-1',
        code: '#BK-0089',
        my_role: 'mentee',
        status: 'dikonfirmasi',
        topic: 'Kalkulus Dasar',
        meeting_url: 'https://meet.google.com/abc-defg-hij',
        other: { name: 'Farhan Akbar', prodi: 'Pendidikan Matematika' },
        can_send: true,
        lock_reason: null,
        unread_count: 0,
        last_message: { body: 'Silakan pelajari latihan soal sebelum sesi dimulai.', created_at: new Date().toISOString() },
    },
];

const DEMO_MESSAGES = {
    'demo-1': [
        {
            id: 1,
            is_mine: false,
            body: 'Halo! Untuk sesi nanti kita akan membahas konsep integral dan latihan penerapannya.',
            created_at: new Date(Date.now() - 15 * 60000).toISOString(),
            read: true,
        },
        {
            id: 2,
            is_mine: true,
            body: 'Baik Kak, saya sudah menyiapkan beberapa soal yang masih bingung.',
            created_at: new Date(Date.now() - 10 * 60000).toISOString(),
            read: true,
        },
    ],
};

function formatClockWib(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function formatSessionWindow(startIso, endIso) {
    if (!startIso) return 'Sesuai jadwal sesi';
    const s = new Date(startIso);
    const e = endIso ? new Date(endIso) : null;
    if (Number.isNaN(s.getTime())) return '-';
    const dayStr = s.toLocaleDateString('id-ID', {
        timeZone: 'Asia/Jakarta',
        weekday: 'long',
        day: 'numeric',
        month: 'short',
    });
    const startClock = formatClockWib(startIso);
    const endClock = e ? formatClockWib(endIso) : '';
    return endClock ? `${dayStr}, ${startClock} - ${endClock} WIB` : `${dayStr}, ${startClock} WIB`;
}

const STATUS_BADGE_MAP = {
    dikonfirmasi: 'Dikonfirmasi',
    berlangsung: 'Berlangsung',
    peninjauan_admin: 'Peninjauan Admin',
    sengketa: 'Dalam Sengketa',
    selesai: 'Selesai',
    selesai_admin: 'Selesai (Admin)',
    refund_sengketa: 'Sengketa Selesai',
    ditolak: 'Ditolak',
    kedaluwarsa: 'Kedaluwarsa',
    dibatalkan_mentee: 'Dibatalkan',
    dibatalkan_mentor: 'Dibatalkan',
    dibatalkan_sistem: 'Dibatalkan Sistem',
    dibatalkan_admin: 'Dibatalkan Admin',
};

function Avatar({ size = 'md' }) {
    const dims = size === 'lg' ? 'h-16 w-16' : size === 'sm' ? 'h-9 w-9' : 'h-12 w-12';
    const icon = size === 'lg' ? 28 : size === 'sm' ? 16 : 22;
    return (
        <div
            className={`flex shrink-0 items-center justify-center rounded-full border-2 border-accent bg-secondary text-white ${dims}`}
        >
            <User size={icon} />
        </div>
    );
}

function PageHeader({ eyebrow, title, subtitle, onBack }) {
    return (
        <div>
            {onBack && (
                <div className="mb-4">
                    <button
                        type="button"
                        onClick={onBack}
                        className="inline-flex items-center gap-2 rounded-full border border-secondary/40 bg-white px-4 py-2 text-xs font-bold text-secondary shadow-sm transition-all hover:bg-secondary/10"
                    >
                        <ArrowLeft size={14} />
                        Kembali ke Jadwal
                    </button>
                </div>
            )}
            <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-secondary">{eyebrow}</p>
                <h1 className="mt-2 text-3xl font-light text-primary sm:text-4xl">{title}</h1>
                <p className="mt-2 text-sm text-primary/70">{subtitle}</p>
            </div>
        </div>
    );
}

function InfoBox({ icon: Icon, label, value }) {
    return (
        <div className="flex items-center gap-2.5 rounded-xl border border-accent/50 bg-[#F8FAF9] p-3">
            <Icon size={18} className="shrink-0 text-secondary" />
            <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-secondary">{label}</p>
                <p className="truncate text-sm font-semibold text-primary">{value}</p>
            </div>
        </div>
    );
}

function ConvStatus({ status }) {
    const label = STATUS_BADGE_MAP[status] || status;
    if (status === 'dikonfirmasi' || status === 'berlangsung') {
        return <span className="text-xs font-bold text-secondary">{label}</span>;
    }
    if (status === 'sengketa' || status === 'peninjauan_admin') {
        return (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                {label}
            </span>
        );
    }
    return (
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
            {label}
        </span>
    );
}

function RuangTunggu({ role, booking, onBack, onOpenChat, onOpenModal, onOpenAjuBanding, meetLink }) {
    const [clock, setClock] = useState(() => formatClockWib(new Date().toISOString()));

    useEffect(() => {
        const timer = setInterval(() => setClock(formatClockWib(new Date().toISOString())), 15000);
        return () => clearInterval(timer);
    }, []);

    if (!booking) {
        return (
            <div className="space-y-5">
                <PageHeader
                    eyebrow="Ruang Tunggu"
                    title="Ruang Tunggu Sesi"
                    subtitle="Belum ada sesi aktif yang siap dibuka saat ini."
                    onBack={onBack}
                />
                <section className="rounded-2xl border border-dashed border-accent bg-white p-10 text-center shadow-sm space-y-3">
                    <p className="text-base font-bold text-primary">Tidak ada sesi terkonfirmasi yang aktif</p>
                    <p className="text-sm text-primary/70 max-w-md mx-auto">
                        Ruang Tunggu akan menampilkan tautan pertemuan setelah sesi dikonfirmasi oleh Mentor.
                    </p>
                    <button
                        type="button"
                        onClick={onOpenChat}
                        className="inline-flex items-center gap-2 rounded-full bg-secondary px-5 py-2.5 text-sm font-bold text-white hover:brightness-110"
                    >
                        Buka Ruang Obrolan Teks
                    </button>
                </section>
            </div>
        );
    }

    const counterpartName =
        role === 'mentor'
            ? booking?.menteeNama || booking?.other?.name || 'Mentee'
            : booking?.mentorNama || booking?.other?.name || 'Mentor';
    const topicName = booking?.topik || booking?.topic || 'Sesi Bimbingan';
    const timeText = booking?.startAt
        ? formatSessionWindow(new Date(booking.startAt).toISOString(), booking.endAt ? new Date(booking.endAt).toISOString() : null)
        : formatSessionWindow(booking?.start_at, booking?.end_at);
    const activeLink = meetLink || booking?.meetLink || booking?.meeting_url || '';

    return (
        <div className="space-y-5">
            <div className="flex items-center justify-between rounded-full bg-secondary px-5 py-3 text-white shadow-sm">
                <span className="flex items-center gap-2 text-sm font-bold">
                    <span className="relative flex h-3 w-3">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/60" />
                        <span className="relative inline-flex h-3 w-3 rounded-full bg-white" />
                    </span>
                    Ruang Sesi Aktif
                </span>
                <span className="text-xs font-semibold sm:text-sm">Jam Server {clock} WIB</span>
            </div>

            <PageHeader
                eyebrow="Ruang Tunggu"
                title="Ruang Tunggu Sesi"
                subtitle="Pastikan perangkat dan koneksi Anda siap sebelum bergabung."
                onBack={onBack}
            />

            <section className="rounded-2xl border border-accent/70 bg-white p-5 shadow-sm transition-all hover:border-accent">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                    <div className="flex items-center gap-4 lg:w-72">
                        <Avatar size="lg" />
                        <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                                {role === 'mentor' ? 'Mentee Terdaftar' : 'Sesi Bersama Mentor'}
                            </p>
                            <h3 className="truncate text-xl font-extrabold text-primary">{counterpartName}</h3>
                        </div>
                    </div>

                    <div className="grid flex-1 grid-cols-1 gap-3 md:grid-cols-3">
                        <InfoBox icon={BookOpen} label="Topik" value={topicName} />
                        <InfoBox icon={Clock} label="Waktu" value={timeText} />
                        <InfoBox icon={CalendarDays} label="Durasi" value={`${booking?.durationMin ?? 60} Menit`} />
                    </div>
                </div>
            </section>

            <section className="overflow-hidden rounded-2xl border border-accent/70 bg-white shadow-sm">
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.5fr)]">
                    <div className="relative flex min-h-[220px] items-center justify-center overflow-hidden bg-primary">
                        <div className="absolute h-72 w-72 rounded-full bg-white/5" />
                        <div className="absolute h-52 w-52 rounded-full border border-white/10" />
                        <div className="relative flex h-24 w-24 items-center justify-center rounded-3xl bg-accent text-primary shadow-lg">
                            <Video size={42} />
                        </div>
                    </div>

                    <div className="flex flex-col justify-center p-6 sm:p-10">
                        <p className="text-xs font-bold uppercase tracking-[0.2em] text-secondary">
                            Tautan Pertemuan
                        </p>
                        <h2 className="mt-2 text-2xl font-extrabold text-primary sm:text-3xl">
                            Bergabung ke sesi video
                        </h2>
                        <p className="mt-3 text-sm text-primary/70">
                            Tautan pertemuan aktif menjelang waktu sesi dimulai hingga sesi berakhir.
                        </p>

                        <div className="mt-5 flex items-center gap-3 rounded-full border border-accent bg-lightBg px-4 py-2.5">
                            <Lock size={16} className="shrink-0 text-secondary" />
                            <span className="min-w-0 flex-1 truncate text-sm text-primary">
                                {activeLink || 'Tautan belum tersedia'}
                            </span>
                            {activeLink && (
                                <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-primary">
                                    Terverifikasi
                                </span>
                            )}
                        </div>

                        <button
                            type="button"
                            disabled={!activeLink}
                            onClick={() => activeLink && window.open(activeLink, '_blank', 'noopener,noreferrer')}
                            className="mt-3 flex items-center justify-center gap-2 rounded-full bg-secondary px-4 py-4 text-base font-bold text-white shadow-lg transition-all duration-200 hover:brightness-110 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
                        >
                            <Video size={18} />
                            Bergabung ke Video Meet
                            <ArrowUpRight size={18} />
                        </button>
                    </div>
                </div>
            </section>

            <section className="rounded-2xl border border-accent/70 bg-white p-4 shadow-sm">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                    <button
                        type="button"
                        onClick={onOpenChat}
                        className="flex items-center justify-center gap-3 rounded-full border border-secondary bg-white px-6 py-3 text-sm font-bold text-secondary transition-all duration-200 hover:bg-secondary/10"
                    >
                        Buka Ruang Obrolan Teks
                        <UserRound size={16} />
                    </button>
                    <button
                        type="button"
                        onClick={() => (onOpenAjuBanding ? onOpenAjuBanding(booking) : onOpenModal && onOpenModal('banding', booking?.id))}
                        className="flex items-center justify-center gap-3 rounded-full bg-secondary px-6 py-3 text-sm font-bold text-white shadow-sm transition-all duration-200 hover:brightness-110"
                    >
                        Ajukan Pengaduan Konflik
                        <AlertTriangle size={16} />
                    </button>
                    <p className="flex flex-1 items-start gap-2 text-sm text-primary/70">
                        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-secondary" />
                        Pengaduan konflik dapat diajukan jika terdapat kendala kehadiran atau pelaksanaan sesi.
                    </p>
                </div>
            </section>
        </div>
    );
}

function MessageBubble({ msg, onOpenAttachment }) {
    const isMe = Boolean(msg.is_mine);
    return (
        <div className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
            <div
                className={`max-w-[85%] px-4 py-3 sm:max-w-[70%] ${
                    isMe
                        ? 'rounded-l-2xl rounded-tr-2xl bg-secondary text-white'
                        : 'rounded-r-2xl rounded-tl-2xl bg-slate-100 text-primary'
                }`}
            >
                {msg.has_attachment && (
                    <div className="mb-2.5 flex items-center gap-3 rounded-xl bg-white px-3 py-2.5">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-500 text-white">
                            <FileText size={18} />
                        </span>
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-primary">
                                {msg.attachment_name || 'Lampiran berkas'}
                            </p>
                            <p className="text-xs text-primary/60">
                                {msg.attachment_size ? `${Math.max(1, Math.round(msg.attachment_size / 1024))} KB` : 'Berkas sesi'}
                            </p>
                        </div>
                        <button
                            type="button"
                            aria-label="Buka berkas"
                            onClick={() => onOpenAttachment && onOpenAttachment(msg.id)}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-accent text-secondary transition-all hover:bg-secondary/10"
                        >
                            <ArrowUpRight size={14} />
                        </button>
                    </div>
                )}
                {msg.body && <p className="text-sm leading-relaxed sm:text-[15px] whitespace-pre-line">{msg.body}</p>}
                <p
                    className={`mt-2 flex items-center justify-end gap-1 text-xs ${
                        isMe ? 'text-white/90' : 'text-primary/60'
                    }`}
                >
                    {formatClockWib(msg.created_at)}
                    {isMe && msg.read && (
                        <>
                            <span>•</span>
                            <CheckCheck size={14} />
                            Dibaca
                        </>
                    )}
                </p>
            </div>
        </div>
    );
}

function Obrolan({
    onBack,
    conversations,
    activeConv,
    messages,
    loadingMessages,
    sending,
    chatError,
    onClearError,
    onSelectConv,
    onSend,
    onOpenAttachment,
}) {
    const [search, setSearch] = useState('');
    const [draft, setDraft] = useState('');
    const [pickedFile, setPickedFile] = useState(null);
    const [fileErr, setFileErr] = useState('');
    const fileInputRef = useRef(null);
    const bottomRef = useRef(null);

    const canSend = activeConv ? Boolean(activeConv.can_send) : false;

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return conversations;
        return conversations.filter((c) =>
            (c.other?.name || '').toLowerCase().includes(q) ||
            (c.topic || '').toLowerCase().includes(q) ||
            (c.code || '').toLowerCase().includes(q)
        );
    }, [conversations, search]);

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, [messages.length, activeConv?.booking_id]);

    const handleFileChange = (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        setFileErr('');
        const okType = ['application/pdf', 'image/jpeg', 'image/png'].includes(f.type) || /\.(pdf|jpe?g|png)$/i.test(f.name);
        if (!okType) {
            setFileErr('Berkas obrolan harus berformat PDF, JPG, atau PNG.');
            return;
        }
        if (f.size > MAX_ATTACHMENT_BYTES) {
            setFileErr('Ukuran berkas maksimal 5 MB.');
            return;
        }
        setPickedFile(f);
    };

    const handleSubmit = async () => {
        if ((!draft.trim() && !pickedFile) || !canSend || sending) return;
        const ok = await onSend({ body: draft.trim(), file: pickedFile });
        if (ok) {
            setDraft('');
            setPickedFile(null);
        }
    };

    return (
        <div className="space-y-5">
            <PageHeader
                eyebrow="Obrolan Sesi"
                title="Ruang Obrolan"
                subtitle="Pesan teks dan berbagi berkas materi untuk setiap sesi bimbingan."
                onBack={onBack}
            />

            <section className="grid grid-cols-1 overflow-hidden rounded-2xl border border-accent/70 bg-white shadow-sm md:h-[680px] md:grid-cols-[320px_minmax(0,1fr)]">
                <aside className="flex min-h-0 flex-col border-b border-accent/40 bg-lightBg md:border-b-0 md:border-r">
                    <div className="px-5 pb-4 pt-6">
                        <div className="flex items-center justify-between">
                            <h2 className="text-xl font-extrabold text-primary">Percakapan Sesi</h2>
                            <span className="text-sm font-bold text-secondary">{conversations.length} Sesi</span>
                        </div>
                        <div className="mt-4 flex items-center gap-2 rounded-full border border-accent bg-white px-4 py-2.5">
                            <Search size={16} className="shrink-0 text-secondary" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Cari percakapan..."
                                className="min-w-0 flex-1 bg-transparent text-sm text-primary outline-none placeholder:text-primary/40"
                            />
                        </div>
                    </div>

                    <div className="min-h-0 flex-1 overflow-y-auto">
                        {filtered.length === 0 ? (
                            <p className="px-5 py-8 text-center text-sm text-primary/60">
                                Belum ada percakapan untuk sesi yang dikonfirmasi.
                            </p>
                        ) : (
                            filtered.map((conv) => {
                                const isActive = activeConv && String(conv.booking_id) === String(activeConv.booking_id);
                                return (
                                    <button
                                        key={conv.booking_id}
                                        type="button"
                                        onClick={() => onSelectConv(conv.booking_id)}
                                        className={`flex w-full items-center gap-3 border-l-4 px-4 py-3.5 text-left transition-all ${
                                            isActive ? 'border-secondary bg-white' : 'border-transparent hover:bg-white/60'
                                        }`}
                                    >
                                        <Avatar size="sm" />
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-bold text-primary">
                                                {conv.other?.name || 'Pengguna'}
                                            </p>
                                            <p className="truncate text-xs text-primary/70">
                                                {conv.last_message?.body || conv.topic}
                                            </p>
                                            <p className="text-[11px] text-primary/50">{conv.code}</p>
                                        </div>
                                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                                            {conv.unread_count > 0 && (
                                                <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-bold text-white">
                                                    {conv.unread_count}
                                                </span>
                                            )}
                                            <ConvStatus status={conv.status} />
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </aside>

                <div className="flex min-h-[560px] min-w-0 flex-col md:min-h-0">
                    {!activeConv ? (
                        <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-primary/60">
                            Pilih percakapan di sebelah kiri untuk membuka riwayat pesan.
                        </div>
                    ) : (
                        <>
                            <div className="flex items-center justify-between gap-3 border-b border-accent/30 px-5 py-4">
                                <div className="flex items-center gap-3">
                                    <Avatar />
                                    <div>
                                        <h3 className="text-lg font-extrabold text-primary">
                                            {activeConv.other?.name || 'Pengguna'}
                                        </h3>
                                        <p className="text-sm text-primary/70">
                                            {activeConv.topic} • {activeConv.code}
                                        </p>
                                    </div>
                                </div>
                                <ConvStatus status={activeConv.status} />
                            </div>

                            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-gradient-to-b from-lightBg to-white px-5 py-4">
                                <div className="rounded-xl border border-accent bg-lightBg p-3.5">
                                    <p className="flex items-center gap-2 text-sm font-bold text-primary">
                                        <ShieldCheck size={16} className="text-secondary" />
                                        Keamanan Percakapan
                                    </p>
                                    <p className="mt-1 pl-6 text-xs text-primary/70">
                                        Trust &amp; Safety Admin hanya dapat membaca percakapan apabila terdapat pengaduan atau sengketa aktif, dan akses tersebut tercatat oleh sistem.
                                    </p>
                                </div>

                                {loadingMessages && messages.length === 0 ? (
                                    <p className="py-6 text-center text-xs text-primary/60">Memuat pesan...</p>
                                ) : messages.length === 0 ? (
                                    <p className="py-6 text-center text-xs text-primary/60">
                                        Belum ada pesan. Mulai obrolan untuk koordinasi materi sesi.
                                    </p>
                                ) : (
                                    messages.map((msg) => (
                                        <MessageBubble
                                            key={msg.id}
                                            msg={msg}
                                            onOpenAttachment={(msgId) => onOpenAttachment && onOpenAttachment(activeConv.booking_id, msgId)}
                                        />
                                    ))
                                )}
                                <div ref={bottomRef} />
                            </div>

                            {(chatError || fileErr) && (
                                <div role="alert" className="flex items-center justify-between bg-red-50 px-4 py-2 text-xs font-semibold text-red-700">
                                    <span>{fileErr || chatError}</span>
                                    <button
                                        type="button"
                                        aria-label="Tutup pesan galat"
                                        onClick={() => {
                                            setFileErr('');
                                            onClearError();
                                        }}
                                    >
                                        <X size={14} />
                                    </button>
                                </div>
                            )}

                            <div className="border-t border-accent/30 bg-white p-3 space-y-2">
                                {pickedFile && (
                                    <div className="flex items-center justify-between rounded-xl border border-accent bg-lightBg px-3.5 py-2 text-xs">
                                        <span className="truncate font-semibold text-primary">
                                            Lampiran: {pickedFile.name}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => setPickedFile(null)}
                                            className="text-red-500 hover:underline font-bold"
                                        >
                                            Hapus
                                        </button>
                                    </div>
                                )}

                                {!canSend ? (
                                    <div className="flex items-center justify-center gap-3 rounded-full bg-slate-200 px-6 py-3 text-slate-600">
                                        <Lock size={16} className="shrink-0" />
                                        <div className="text-xs sm:text-sm">
                                            <span className="font-bold">Percakapan hanya-baca: </span>
                                            <span>{activeConv.lock_reason || 'Obrolan tidak dapat menerima pesan baru.'}</span>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-2">
                                        <input
                                            ref={fileInputRef}
                                            type="file"
                                            accept=".pdf,.jpg,.jpeg,.png"
                                            onChange={handleFileChange}
                                            className="hidden"
                                        />
                                        <button
                                            type="button"
                                            aria-label="Lampirkan berkas"
                                            onClick={() => fileInputRef.current?.click()}
                                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-accent bg-white text-secondary transition-all hover:bg-secondary/10"
                                        >
                                            <Paperclip size={18} />
                                        </button>
                                        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-accent bg-white px-4 py-2.5">
                                            <input
                                                type="text"
                                                value={draft}
                                                maxLength={2000}
                                                onChange={(e) => setDraft(e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') handleSubmit();
                                                }}
                                                placeholder="Ketik pesan..."
                                                className="min-w-0 flex-1 bg-transparent text-sm text-primary outline-none placeholder:text-primary/40"
                                            />
                                            <span className="shrink-0 text-xs text-primary/60">{draft.length}/2000</span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleSubmit}
                                            disabled={(!draft.trim() && !pickedFile) || sending}
                                            className="flex shrink-0 items-center gap-2 rounded-full bg-secondary px-5 py-3 text-sm font-bold text-white shadow-sm transition-all duration-200 hover:brightness-110 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                                        >
                                            <Send size={16} />
                                            {sending ? 'Mengirim...' : 'Kirim'}
                                        </button>
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </section>
        </div>
    );
}

export default function RuangInteraksi({
    role = 'mentee',
    initialBooking = null,
    serverSessions = [],
    onOpenModal,
    onOpenAjuBanding,
    initialView = 'ruang-tunggu',
    onBackToJadwal,
    meetLink,
}) {
    const isBackend = Boolean(tokenStore.get());
    const [viewMode, setViewMode] = useState(initialView || 'ruang-tunggu');

    const [conversations, setConversations] = useState(isBackend ? [] : DEMO_CONVERSATIONS);
    const [activeBookingId, setActiveBookingId] = useState(initialBooking?.id ?? (isBackend ? null : 'demo-1'));
    const [messages, setMessages] = useState(isBackend ? [] : DEMO_MESSAGES['demo-1']);
    const [convState, setConvState] = useState({ can_send: true, lock_reason: null });
    const [loadingMessages, setLoadingMessages] = useState(false);
    const [sending, setSending] = useState(false);
    const [chatError, setChatError] = useState('');

    useEffect(() => {
        if (initialView) setViewMode(initialView);
    }, [initialView]);

    const loadConversations = useCallback(async () => {
        if (!tokenStore.get()) return;
        try {
            const res = await listChatConversations();
            const rows = Array.isArray(res?.conversations) ? res.conversations : [];
            setConversations(rows);
            setActiveBookingId((prev) => {
                if (prev && rows.some((c) => c.booking_id === prev)) return prev;
                if (initialBooking?.id && rows.some((c) => c.booking_id === initialBooking.id)) {
                    return initialBooking.id;
                }
                return rows[0]?.booking_id ?? null;
            });
        } catch {
        }
    }, [initialBooking?.id]);

    const msgSeqRef = useRef(0);

    const loadMessages = useCallback(async (bookingId) => {
        if (!tokenStore.get() || !bookingId) return;
        const seq = ++msgSeqRef.current;
        setLoadingMessages(true);
        try {
            const res = await listBookingMessages(bookingId);
            if (seq !== msgSeqRef.current) return;
            setMessages(Array.isArray(res?.messages) ? res.messages : []);
            setConvState({
                can_send: Boolean(res?.can_send),
                lock_reason: res?.lock_reason ?? null,
            });
        } catch (err) {
            if (seq === msgSeqRef.current) {
                setChatError(err?.message || 'Gagal memuat riwayat pesan.');
            }
        } finally {
            if (seq === msgSeqRef.current) {
                setLoadingMessages(false);
            }
        }
    }, []);

    useEffect(() => {
        if (!isBackend) return;
        loadConversations();
    }, [isBackend, loadConversations]);

    useEffect(() => {
        if (!isBackend) {
            const demoId = activeBookingId || 'demo-1';
            setMessages(DEMO_MESSAGES[demoId] || []);
            return undefined;
        }
        if (!activeBookingId || viewMode !== 'obrolan') return undefined;
        loadMessages(activeBookingId);
        const unsubRealtime = subscribeBookingMessages(activeBookingId, () => {
            loadMessages(activeBookingId);
            loadConversations();
        });
        const pollMs = isFirebaseConfigured() ? 15000 : 3000;
        const timer = setInterval(() => {
            if (typeof document !== 'undefined' && document.hidden) return;
            loadMessages(activeBookingId);
        }, pollMs);
        return () => {
            clearInterval(timer);
            unsubRealtime();
        };
    }, [isBackend, activeBookingId, viewMode, loadMessages, loadConversations]);

    const activeConv = useMemo(() => {
        const found = conversations.find((c) => String(c.booking_id) === String(activeBookingId));
        if (!found) return null;
        return {
            ...found,
            can_send: isBackend ? convState.can_send : found.can_send,
            lock_reason: isBackend ? convState.lock_reason : found.lock_reason,
        };
    }, [conversations, activeBookingId, isBackend, convState]);

    const waitingRoomBooking =
        initialBooking ||
        activeConv ||
        (Array.isArray(serverSessions) ? serverSessions.find((s) => s.status === 'dikonfirmasi' || s.status === 'berlangsung') : null) ||
        (isBackend ? null : DEMO_CONVERSATIONS[0]);

    const handleSend = async ({ body, file }) => {
        setChatError('');
        if (!isBackend) {
            const newMsg = {
                id: Date.now(),
                is_mine: true,
                body,
                has_attachment: Boolean(file),
                attachment_name: file?.name,
                attachment_size: file?.size,
                created_at: new Date().toISOString(),
                read: false,
            };
            setMessages((prev) => [...prev, newMsg]);
            return true;
        }

        if (!activeBookingId) return false;
        setSending(true);
        try {
            const res = await sendBookingMessage(activeBookingId, { body, file });
            if (res?.message) {
                setMessages((prev) => [...prev, res.message]);
            }
            loadConversations();
            return true;
        } catch (err) {
            setChatError(err?.message || 'Gagal mengirim pesan.');
            return false;
        } finally {
            setSending(false);
        }
    };

    const handleOpenAttachment = async (bookingId, msgId) => {
        if (!isBackend) return;
        try {
            const { blob } = await fetchMessageAttachmentBlob(bookingId, msgId, false);
            const url = URL.createObjectURL(blob);
            window.open(url, '_blank', 'noopener,noreferrer');
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch (err) {
            setChatError(err?.message || 'Gagal membuka berkas.');
        }
    };

    return (
        <div className="min-h-screen bg-lightBg p-4 sm:p-8">
            <div className="mx-auto max-w-5xl">
                {viewMode === 'ruang-tunggu' ? (
                    <RuangTunggu
                        role={role}
                        booking={waitingRoomBooking}
                        meetLink={meetLink}
                        onBack={onBackToJadwal || (() => {})}
                        onOpenChat={() => setViewMode('obrolan')}
                        onOpenModal={onOpenModal}
                        onOpenAjuBanding={onOpenAjuBanding}
                    />
                ) : (
                    <Obrolan
                        onBack={() => (initialView === 'obrolan' && onBackToJadwal ? onBackToJadwal() : setViewMode('ruang-tunggu'))}
                        conversations={conversations}
                        activeConv={activeConv}
                        messages={messages}
                        loadingMessages={loadingMessages}
                        sending={sending}
                        chatError={chatError}
                        onClearError={() => setChatError('')}
                        onSelectConv={(id) => {
                            setActiveBookingId(id);
                            setChatError('');
                        }}
                        onSend={handleSend}
                        onOpenAttachment={handleOpenAttachment}
                    />
                )}
            </div>
        </div>
    );
}
