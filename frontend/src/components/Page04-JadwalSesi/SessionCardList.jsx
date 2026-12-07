import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ArrowUpRight,
    BookOpen,
    CalendarDays,
    Check,
    Clock,
    Coins,
    GraduationCap,
    Lock,
    Video,
    X,
    User,
    Calendar,
    CheckCircle2,
    Star,
} from 'lucide-react';
import {
    db,
    useDb,
    useNow,
    sesiUntukPeran,
    ringkasanMentor,
    jadwalTeks,
    sisaWaktuTeks,
    ruangSesiTerbuka,
} from '../../store/db.js';
import { checkinBooking, verifyOtp, fetchSessionOtp, reportNoShow } from '../../api/booking.js';

const AKTIF_SET = ['menunggu', 'dikonfirmasi', 'berlangsung'];
const LIVE_SET = ['dikonfirmasi', 'berlangsung'];
const RIWAYAT_SET = ['selesai', 'ditolak', 'dibatalkan', 'kedaluwarsa', 'peninjauan_admin', 'sengketa', 'refund_sengketa'];

// Backend memakai 'peninjauan_admin' (SRS 5.5). 'sengketa' dipertahankan hanya untuk mode mock (store/db.js).
const isPeninjauan = (status) => status === 'peninjauan_admin' || status === 'sengketa';

const BTN_ACTION =
    'whitespace-nowrap rounded-full bg-secondary px-4 py-2 text-sm font-bold text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:bg-slate-300';

const KIND_BY_STATUS = {
    menunggu: 'menunggu',
    dikonfirmasi: 'dikonfirmasi',
    berlangsung: 'dikonfirmasi',
    selesai: 'selesai',
    ditolak: 'ditolak',
    dibatalkan: 'dibatalkan',
    kedaluwarsa: 'dibatalkan',
    peninjauan_admin: 'dibatalkan',
    sengketa: 'dibatalkan',
    refund_sengketa: 'dibatalkan',
};

const STATUS_TEXT = {
    mentee: {
        menunggu: 'Menunggu Respons Mentor',
        dikonfirmasi: 'Dikonfirmasi',
        berlangsung: 'Sedang Berlangsung',
        selesai: 'Selesai',
        ditolak: 'Ditolak Mentor',
        dibatalkan: 'Dibatalkan',
        kedaluwarsa: 'Kedaluwarsa',
        peninjauan_admin: 'Peninjauan Admin',
        sengketa: 'Sengketa',
        refund_sengketa: 'Refund Sengketa',
    },
    mentor: {
        menunggu: 'Menunggu Respons',
        dikonfirmasi: 'Dikonfirmasi',
        berlangsung: 'Sedang Berlangsung',
        selesai: 'Selesai',
        ditolak: 'Ditolak',
        dibatalkan: 'Dibatalkan',
        kedaluwarsa: 'Kedaluwarsa',
        peninjauan_admin: 'Peninjauan Admin',
        sengketa: 'Sengketa',
        refund_sengketa: 'Refund Sengketa',
    },
};

function toView(role, x, now) {
    const isMentor = role === 'mentor';
    const aktif = AKTIF_SET.includes(x.status);
    const view = {
        id: x.id,
        raw: x,
        status: x.status,
        kind: KIND_BY_STATUS[x.status] || 'menunggu',
        label: isMentor ? 'MENTEE SESI' : 'MENTOR SESI',
        name: isMentor ? x.menteeNama : x.mentorNama,
        major: isMentor ? x.menteeProdi : x.mentorProdi,
        topic: x.topik,
        schedule: jadwalTeks(x.startAt, now),
        duration: `${x.durationMin} Menit`,
        statusText: STATUS_TEXT[role]?.[x.status] || x.status,
        online: aktif && x.online !== false,
        meetLink: x.meetLink,
        escrow: x.escrow,
        refund: x.refund,
    };

    if (x.status === 'menunggu') {
        const sisa = sisaWaktuTeks(x.respondBy, now);
        view.deadline = sisa ? `Batas konfirmasi sisa ${sisa}` : 'Batas konfirmasi habis';
        view.deadlineUrgent = Boolean(sisa) && x.respondBy - now < 2 * 60 * 60 * 1000;
        view.respons = x.mentorRespons;
    }
    if (x.status === 'dikonfirmasi' || x.status === 'berlangsung') {
        const mulai = sisaWaktuTeks(x.startAt, now);
        view.startsIn = x.status === 'berlangsung'
            ? 'Sesi sedang berlangsung'
            : ruangSesiTerbuka(x, now) && x.startAt <= now
                ? (x.isBackend ? 'Sesi siap dimulai' : 'Sesi siap dimulai (OTP)')
                : mulai
                    ? `Sesi dimulai dalam ${mulai}`
                    : 'Sesi siap dimulai';
        if (x.isBackend) {
            view.checkInInfo = x.canCheckin
                ? 'Tekan "Saya Sudah Hadir" untuk mencatat kehadiranmu.'
                : x.status === 'berlangsung'
                    ? 'Sesi sedang berlangsung.'
                    : 'Tombol "Saya Sudah Hadir" aktif H-15 menit sebelum sesi.';
        } else {
            view.checkInInfo = x.status === 'berlangsung'
                ? 'OTP terverifikasi · Sesi sedang berlangsung'
                : (x.canCheckin || ruangSesiTerbuka(x, now))
                    ? 'Check-in aktif. Masukkan 6 digit OTP dari Mentee.'
                    : 'Tombol Check-in aktif H-15 menit sebelum sesi.';
        }
    }
    if (x.status === 'dibatalkan') {
        view.cancelledBy =
            x.cancelledBy === 'mentor'
                ? 'Dibatalkan oleh Mentor'
                : x.cancelledBy === 'sistem'
                    ? 'Dibatalkan oleh Sistem'
                    : x.cancelledBy === 'admin'
                        ? 'Dibatalkan oleh Admin'
                        : 'Dibatalkan oleh Mentee';
        view.cancelNote = x.cancelNote || 'Refund diproses';
    }
    if (x.status === 'kedaluwarsa') {
        view.cancelledBy = 'Kedaluwarsa';
        view.cancelNote = 'Mentor tidak merespons tepat waktu. Refund 100% telah diproses';
    }
    if (x.status === 'ditolak') {
        view.rejectReason = x.rejectReason;
    }
    return view;
}

const EMPTY_STATES = {
    mentee: {
        badge: 'Mentee • Akun Baru',
        icon: User,
        title: 'Kamu Belum Memesan Sesi Bimbingan',
        desc: 'Mulai perjalanan belajarmu dengan mencari mentor berdasarkan topik, pengalaman, dan jadwal yang paling sesuai dengan kebutuhanmu.',
        cta: 'Cari & Pesan Mentor',
    },
    mentor: {
        badge: 'Mentor • Akun Baru',
        icon: GraduationCap,
        title: 'Belum Ada Permintaan Sesi Masuk',
        desc: 'Aktifkan dan lengkapi jam ketersediaan mingguanmu. Saat mentee memesan salah satu slot, detail pengajuan akan langsung tampil di halaman ini.',
        cta: 'Atur Ketersediaan Mingguan',
    },
};

const FEATURES = [
    'Booking tercatat otomatis',
    'Pengingat sebelum sesi',
    'Pembayaran terlindungi',
];

const FILTER_TABS = [
    { key: 'semua', label: 'Sesi Aktif' },
    { key: 'menunggu', label: 'Menunggu Respons' },
    { key: 'dikonfirmasi', label: 'Dikonfirmasi' },
    { key: 'riwayat', label: 'Riwayat (Selesai/Batal/Ditolak)' },
];

const cocokFilter = (filter, status) => {
    if (filter === 'semua') return AKTIF_SET.includes(status);
    if (filter === 'dikonfirmasi') return status === 'dikonfirmasi' || status === 'berlangsung';
    if (filter === 'riwayat') return RIWAYAT_SET.includes(status);
    return status === filter;
};

function Avatar({ online }) {
    return (
        <div className="relative shrink-0">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-accent bg-accent/20 text-primary">
                <User size={26} strokeWidth={1.8} />
            </div>
            <span
                className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white ${online ? 'bg-secondary' : 'bg-gray-400'
                    }`}
            />
        </div>
    );
}

function StatusPill({ kind, children }) {
    const styles = {
        menunggu: 'bg-[#F9A03F] text-white',
        dikonfirmasi: 'bg-secondary text-white',
        ditolak: 'bg-red-400 text-white',
        dibatalkan: 'bg-red-500 text-white',
    };
    return (
        <span
            className={`inline-flex items-center whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold ${styles[kind] || 'bg-slate-500 text-white'}`}
        >
            {children}
        </span>
    );
}

function InfoBox({ icon: Icon, title, value, muted }) {
    return (
        <div
            className={`flex items-start gap-2.5 rounded-xl border border-accent/50 bg-[#F8FAF9] p-3 ${muted ? 'opacity-70' : ''
                }`}
        >
            <Icon size={18} className="mt-1 shrink-0 text-secondary" />
            <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-secondary">
                    {title}
                </p>
                <p
                    className={`mt-0.5 text-sm font-bold leading-snug text-primary ${muted ? 'text-primary/50 line-through' : ''
                        }`}
                >
                    {value}
                </p>
            </div>
        </div>
    );
}

const BTN_OUTLINE_RED =
    'rounded-full border border-red-400 px-5 py-2 text-sm font-bold text-red-500 transition-all hover:bg-red-50';
const BTN_SOLID =
    'flex items-center gap-2 rounded-full bg-secondary px-4 py-2 text-sm font-bold text-white shadow-md transition-all hover:brightness-110';
const BTN_LINE =
    'rounded-full border border-secondary px-4 py-2 text-sm font-bold text-secondary transition-all hover:bg-secondary/10';

function TautanPertemuan({ link, locked }) {
    return (
        <div className="flex w-full items-center gap-2 rounded-full border border-accent/50 bg-[#F2F2ED] px-4 py-2 text-sm text-primary/70">
            {locked ? (
                <Lock size={16} className="shrink-0 text-primary/60" />
            ) : (
                <ArrowUpRight size={16} className="shrink-0 text-secondary" />
            )}
            {link ? (
                <a
                    href={link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="truncate hover:text-secondary hover:underline"
                    title={link}
                >
                    {link}
                </a>
            ) : (
                <span className="truncate">Tautan belum tersedia</span>
            )}
        </div>
    );
}

function AksiRuang({ onNavigateRuangInteraksi, meetLink, booking }) {
    return (
        <div className="flex flex-wrap justify-end gap-2">
            <button
                type="button"
                onClick={() => onNavigateRuangInteraksi && onNavigateRuangInteraksi('obrolan', meetLink, booking)}
                className={BTN_LINE}
            >
                Buka Obrolan
            </button>
            <button
                type="button"
                onClick={() => onNavigateRuangInteraksi && onNavigateRuangInteraksi('ruang-tunggu', meetLink, booking)}
                className={BTN_SOLID}
            >
                Ruang Tunggu Video
                <Video size={16} />
            </button>
        </div>
    );
}

function TombolAkhiriSesi({ data, onToast, label }) {
    return (
        <button
            type="button"
            onClick={() => {
                db.completeSession(data.id);
                onToast && onToast('Sesi ditandai selesai. XP sesi ditambahkan.');
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-secondary bg-white px-4 py-2 text-sm font-bold text-secondary transition-all hover:bg-secondary/10"
        >
            <CheckCircle2 size={16} />
            {label}
        </button>
    );
}

function ActionsMenteeMenunggu({ data, onCancel, onToast }) {
    return (
        <div className="flex h-full flex-col items-end justify-end gap-3">
            <p className="flex items-center gap-2 text-sm text-primary/70">
                <Coins size={16} />
                Koin ditahan sementara:{' '}
                <span className="font-bold text-[#F9A03F]">{data.escrow} Koin</span>
            </p>
            <p className={`flex items-center gap-2 text-xs ${data.deadlineUrgent ? 'font-bold text-red-500' : 'text-primary/60'}`}>
                <span className={`h-2 w-2 rounded-full ${data.deadlineUrgent ? 'bg-red-500' : 'bg-[#F9A03F]'}`} />
                Mentor merespons sebelum: {data.deadline.replace('Batas konfirmasi sisa ', 'sisa ')}
            </p>
            {data.respons && <p className="text-xs text-primary/50">{data.respons}</p>}
            <button type="button" onClick={onCancel} className={BTN_OUTLINE_RED}>
                Batalkan Pengajuan
            </button>
            {!data.raw?.isBackend && (
                <div className="w-full rounded-xl border border-dashed border-accent/80 bg-lightBg/60 p-2.5">
                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-primary/50">
                        Demo · simulasikan respons mentor
                    </p>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                db.simulateMentorReply(data.id, false);
                                onToast && onToast('Mentor menolak. Pengajuan pindah ke Riwayat, koin dikembalikan.');
                            }}
                            className="flex-1 rounded-full border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-500 hover:bg-red-50"
                        >
                            Mentor Menolak
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                db.simulateMentorReply(data.id, true);
                                onToast && onToast('Mentor menerima. Sesi dikonfirmasi.');
                            }}
                            className="flex-1 rounded-full border border-secondary/50 bg-white px-3 py-1.5 text-xs font-bold text-secondary hover:bg-secondary/10"
                        >
                            Mentor Menerima
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

function ActionsMenteeDikonfirmasi({ data, now, onNavigateRuangInteraksi, onToast, onCancel, onRefresh, onOpenBanding }) {
    const [otp, setOtp] = useState('');
    const [reporting, setReporting] = useState(false);
    const [checkingIn, setCheckingIn] = useState(false);
    const [verifying, setVerifying] = useState(false);
    const raw = data.raw;
    const isBackend = Boolean(raw.isBackend);
    const sent = Boolean(raw.hadir);
    const terbuka = ruangSesiTerbuka(raw, now);
    const bisaLapor = isBackend ? Boolean(raw.canReportNoShow) : now >= raw.startAt + 10 * 60 * 1000;

    const handleSend = () => {
        if (otp.length !== 6) {
            onToast && onToast('Masukkan 6 digit OTP kehadiran terlebih dahulu.');
            return;
        }
        db.markAttended(raw.id);
        onToast && onToast('Kehadiran tercatat.');
        setOtp('');
    };

    const handleCheckin = async () => {
        if (checkingIn) return;
        setCheckingIn(true);
        try {
            await checkinBooking(raw.id);
            onToast && onToast('Kehadiranmu tercatat.');
        } catch (err) {
            onToast && onToast(err?.message || 'Gagal mencatat kehadiran.');
        } finally {
            setCheckingIn(false);
        }
        if (onRefresh) {
            try {
                await onRefresh();
            } catch {
                /* data akan tersegarkan pada pembaruan otomatis berikutnya */
            }
        }
    };

    const handleVerifyOtp = async () => {
        if (otp.length !== 6) {
            onToast && onToast('Masukkan 6 digit OTP dari mentor terlebih dahulu.');
            return;
        }
        if (verifying) return;
        setVerifying(true);
        try {
            await verifyOtp(raw.id, otp);
            onToast && onToast('OTP benar. Sesi selesai dan koin disalurkan ke mentor.');
        } catch (err) {
            onToast && onToast(err?.message || 'OTP tidak cocok.');
        } finally {
            setOtp('');
            setVerifying(false);
        }
        if (onRefresh) {
            try {
                await onRefresh();
            } catch {
                /* sisa percobaan akan tampil pada pembaruan otomatis berikutnya */
            }
        }
    };

    const handleReportNoShow = async () => {
        if (!isBackend) {
            db.reportNoShow(raw.id);
            onToast && onToast('Laporan terkirim. Tim kami akan memeriksa dan menahan dana sesi.');
            return;
        }
        if (onOpenBanding) {
            onOpenBanding(raw.id);
            return;
        }
        if (reporting) return;
        setReporting(true);
        try {
            await reportNoShow(raw.id, 'Mentor tidak hadir ke ruang sesi sesuai jadwal.');
            if (onRefresh) await onRefresh();
            onToast && onToast('Laporan tidak hadir terkirim. Dana sesi ditahan sementara untuk pemeriksaan.');
        } catch (err) {
            onToast && onToast(err?.message || 'Gagal mengirim laporan ketidakhadiran.');
        } finally {
            setReporting(false);
        }
    };

    return (
        <div className="flex h-full flex-col items-end gap-2.5">
            <p className="flex items-center gap-2 text-sm text-primary/70">
                <Clock size={16} />
                {data.startsIn}
            </p>
            <TautanPertemuan link={data.meetLink} />
            <AksiRuang onNavigateRuangInteraksi={onNavigateRuangInteraksi} meetLink={data.meetLink} booking={raw} />

            {isBackend ? (
                <div className="w-full space-y-3 rounded-xl border border-accent/70 bg-lightBg p-3">
                    <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-secondary">
                            Kehadiran
                        </p>
                        {raw.checkinMenteeAt ? (
                            <p className="mt-1 text-sm font-bold text-emerald-700">
                                Kehadiranmu sudah tercatat ✓
                            </p>
                        ) : (
                            <>
                                <button
                                    type="button"
                                    onClick={handleCheckin}
                                    disabled={!raw.canCheckin || checkingIn}
                                    className={`mt-1.5 ${BTN_ACTION}`}
                                >
                                    {checkingIn ? 'Mencatat...' : 'Saya Sudah Hadir'}
                                </button>
                                {!raw.canCheckin && (
                                    <p className="mt-1 text-[11px] text-primary/60">
                                        Aktif 15 menit sebelum sesi dimulai.
                                    </p>
                                )}
                            </>
                        )}
                    </div>

                    <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-secondary">
                            Verifikasi OTP Sesi
                        </p>
                        {raw.otpLocked ? (
                            <p className="mt-1 text-sm font-bold text-red-600">
                                OTP terkunci. Kasus ini sedang ditinjau admin.
                            </p>
                        ) : raw.canVerifyOtp ? (
                            <>
                                <div className="mt-1.5 flex items-center gap-2">
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={6}
                                        value={otp}
                                        disabled={verifying}
                                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                                        onKeyDown={(e) => e.key === 'Enter' && handleVerifyOtp()}
                                        placeholder="6 digit OTP dari mentor"
                                        className="min-w-0 flex-1 rounded-full border border-accent/70 bg-white px-4 py-2 text-sm tracking-widest text-primary outline-none placeholder:tracking-normal focus:border-secondary disabled:bg-slate-50"
                                    />
                                    <button
                                        type="button"
                                        onClick={handleVerifyOtp}
                                        disabled={verifying || otp.length !== 6}
                                        className={BTN_ACTION}
                                    >
                                        {verifying ? 'Memeriksa...' : 'Verifikasi OTP'}
                                    </button>
                                </div>
                                {typeof raw.otpAttemptsLeft === 'number' && (
                                    <p className="mt-1 text-[11px] text-primary/60">
                                        Sisa percobaan: {raw.otpAttemptsLeft}
                                    </p>
                                )}
                            </>
                        ) : (
                            <p className="mt-1 text-xs text-primary/60">
                                Input OTP aktif saat sesi dimulai. Minta OTP dari mentor di akhir sesi.
                            </p>
                        )}
                    </div>
                </div>
            ) : (
                <div className="w-full">
                    <p className="mb-1.5 text-sm font-semibold text-primary/70">OTP Kehadiran</p>
                    <div className="flex items-center gap-2">
                        <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={otp}
                            disabled={sent}
                            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                            placeholder={sent ? 'Sudah tercatat' : '6 digit'}
                            className="min-w-0 flex-1 rounded-full border border-accent/70 bg-white px-4 py-2 text-sm tracking-widest text-primary outline-none placeholder:tracking-normal focus:border-secondary disabled:bg-slate-50"
                        />
                        <button
                            type="button"
                            onClick={handleSend}
                            disabled={sent}
                            className="whitespace-nowrap rounded-full bg-secondary px-4 py-2 text-sm font-bold text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:bg-slate-300"
                        >
                            {sent ? 'Terkirim ✓' : 'Kirim OTP'}
                        </button>
                    </div>
                </div>
            )}

            {!isBackend && terbuka && (
                <TombolAkhiriSesi data={data} onToast={onToast} label="Akhiri Sesi & Beri Ulasan Nanti" />
            )}

            {isBackend && data.status === 'dikonfirmasi' && onCancel && (
                <button
                    type="button"
                    onClick={onCancel}
                    className="self-end text-xs font-bold text-red-500 underline underline-offset-4 hover:opacity-90"
                >
                    Batalkan Sesi
                </button>
            )}

            {raw.noShowReported ? (
                <span className="self-end text-sm font-bold text-primary/60">Laporan tidak hadir terkirim ✓</span>
            ) : (
                <div className="self-end text-right">
                    <button
                        type="button"
                        disabled={!bisaLapor || reporting}
                        onClick={handleReportNoShow}
                        className="text-sm font-bold text-secondary underline underline-offset-4 hover:opacity-90 disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
                    >
                        {reporting ? 'Mengirim laporan...' : 'Lapor Mentor Tidak Hadir'}
                    </button>
                    {!bisaLapor && (
                        <p className="mt-0.5 text-[11px] text-primary/50">Aktif 15 menit setelah sesi dimulai</p>
                    )}
                </div>
            )}
        </div>
    );
}

function ActionsMenteeRiwayat({ data, onGoReview, onOpenDispute }) {
    if (isPeninjauan(data.status) || data.status === 'refund_sengketa') {
        const selesaiRefund = data.status === 'refund_sengketa';
        return (
            <div className="flex h-full flex-col items-end justify-center gap-2">
                <div className="w-full rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-left">
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-800">
                        {selesaiRefund ? 'Putusan Sengketa' : 'Sengketa Aktif'}
                    </p>
                    <p className="mt-1 text-sm font-bold text-primary">
                        {selesaiRefund ? `Refund ${data.refund ?? 0} Koin` : 'Dana sesi sedang ditahan untuk pemeriksaan'}
                    </p>
                    {data.raw?.disputeId && onOpenDispute && (
                        <button
                            type="button"
                            onClick={() => onOpenDispute(data.raw.disputeId, data.id)}
                            className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-secondary px-4 py-1.5 text-xs font-bold text-white shadow-sm hover:brightness-110"
                        >
                            {selesaiRefund ? 'Lihat Putusan Admin' : 'Kirim Bukti / Lihat Status'}
                            <ArrowUpRight size={14} />
                        </button>
                    )}
                </div>
            </div>
        );
    }
    if (data.status === 'selesai') {
        return (
            <div className="flex h-full flex-col items-end justify-center gap-2">
                <p className="flex items-center gap-2 text-sm text-primary/70">
                    <CheckCircle2 size={16} className="text-secondary" />
                    Sesi telah selesai
                </p>
                {data.raw.reviewed || data.raw.hasReview ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-accent/20 px-4 py-2 text-sm font-bold text-primary">
                        <Star size={14} className="fill-amber-400 text-amber-400" />
                        Ulasan terkirim
                    </span>
                ) : (
                    <button type="button" onClick={onGoReview} className={BTN_SOLID}>
                        Beri Rating &amp; Ulasan
                        <ArrowUpRight size={16} />
                    </button>
                )}
            </div>
        );
    }
    const judul =
        data.status === 'ditolak'
            ? 'Pengajuan ditolak oleh mentor'
            : data.status === 'kedaluwarsa'
                ? 'Mentor tidak merespons tepat waktu'
                : 'Sesi dibatalkan';
    return (
        <div className="flex h-full items-center">
            <div className="w-full rounded-xl border-2 border-secondary/60 bg-white p-4">
                <p className="text-xs text-primary/60">{judul}</p>
                <div className="mt-1 flex items-center gap-2">
                    <span className="text-lg font-bold text-secondary">{data.refund ?? 0} Koin</span>
                    <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-bold text-white">
                        Refund {Math.round(((data.refund ?? 0) / (data.escrow || 1)) * 100)}%
                    </span>
                </div>
                <p className="mt-1 text-sm text-primary/70">
                    {data.refund > 0 ? 'Saldo telah dikembalikan ke dompet Anda.' : 'Tidak ada pengembalian koin.'}
                </p>
                {data.rejectReason && (
                    <p className="mt-1 text-xs text-primary/50">Alasan mentor: {data.rejectReason}</p>
                )}
            </div>
        </div>
    );
}

function ActionsMentorMenunggu({ data, onReject, onAccept }) {
    return (
        <div className="flex h-full flex-col items-end justify-end gap-3">
            <p className={`flex items-center gap-2 text-sm ${data.deadlineUrgent ? 'font-bold text-red-500' : 'text-primary/70'}`}>
                <span className={`h-2 w-2 rounded-full ${data.deadlineUrgent ? 'bg-red-500' : 'bg-[#F9A03F]'}`} />
                {data.deadline}
            </p>
            <p className="flex items-center gap-2 text-xs text-primary/60">
                <Coins size={14} />
                Tarif terkunci: <span className="font-bold text-secondary">{data.escrow} Koin</span>
            </p>
            <div className="flex items-center gap-2">
                <button type="button" onClick={onReject} className={BTN_OUTLINE_RED}>
                    Tolak
                </button>
                <button type="button" onClick={onAccept} className={`${BTN_SOLID} px-5`}>
                    Terima &amp; Isi Link
                    <ArrowUpRight size={16} />
                </button>
            </div>
        </div>
    );
}

function ActionsMentorDikonfirmasi({
    data,
    now,
    onCancel,
    onEditMeetingUrl,
    onNavigateRuangInteraksi,
    onToast,
    onRefresh,
    revealedOtp,
    onOtpRevealed,
    onOtpHidden,
}) {
    const [checkingIn, setCheckingIn] = useState(false);
    const [revealing, setRevealing] = useState(false);
    const raw = data.raw;
    const isBackend = Boolean(raw.isBackend);
    const terbuka = ruangSesiTerbuka(raw, now);

    const handleCheckin = async () => {
        if (checkingIn) return;
        setCheckingIn(true);
        try {
            await checkinBooking(raw.id);
            onToast && onToast('Kehadiranmu tercatat.');
        } catch (err) {
            onToast && onToast(err?.message || 'Gagal mencatat kehadiran.');
        } finally {
            setCheckingIn(false);
        }
        if (onRefresh) {
            try {
                await onRefresh();
            } catch {
                /* data akan tersegarkan pada pembaruan otomatis berikutnya */
            }
        }
    };

    const handleRevealOtp = async () => {
        if (revealing) return;
        setRevealing(true);
        try {
            const otp = await fetchSessionOtp(raw.id);
            onOtpRevealed && onOtpRevealed(raw.id, otp);
        } catch (err) {
            onToast && onToast(err?.message || 'Gagal menampilkan OTP.');
            if (onRefresh) {
                try {
                    await onRefresh();
                } catch {
                    /* abaikan; status akan tersegarkan pada pembaruan berikutnya */
                }
            }
        } finally {
            setRevealing(false);
        }
    };

    return (
        <div className="flex h-full flex-col items-end gap-2.5">
            <p className="flex items-center gap-2 text-sm text-primary/70">
                <Clock size={16} />
                {data.startsIn}
            </p>
            <p className="text-xs text-primary/50">{data.checkInInfo}</p>
            <TautanPertemuan link={data.meetLink} locked />
            <AksiRuang onNavigateRuangInteraksi={onNavigateRuangInteraksi} meetLink={data.meetLink} booking={raw} />

            {isBackend && (
                <div className="w-full space-y-3 rounded-xl border border-accent/70 bg-lightBg p-3">
                    <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-secondary">
                            Kehadiran
                        </p>
                        {raw.checkinMentorAt ? (
                            <p className="mt-1 text-sm font-bold text-emerald-700">
                                Kehadiranmu sudah tercatat ✓
                            </p>
                        ) : (
                            <>
                                <button
                                    type="button"
                                    onClick={handleCheckin}
                                    disabled={!raw.canCheckin || checkingIn}
                                    className={`mt-1.5 ${BTN_ACTION}`}
                                >
                                    {checkingIn ? 'Mencatat...' : 'Saya Sudah Hadir'}
                                </button>
                                {!raw.canCheckin && (
                                    <p className="mt-1 text-[11px] text-primary/60">
                                        Aktif 15 menit sebelum sesi dimulai.
                                    </p>
                                )}
                            </>
                        )}
                    </div>

                    <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-secondary">
                            OTP Sesi
                        </p>
                        {revealedOtp ? (
                            <>
                                <p className="mt-1 font-mono text-2xl font-extrabold tracking-[0.25em] text-primary">
                                    {revealedOtp}
                                </p>
                                <p className="mt-1 text-[11px] text-primary/60">
                                    Serahkan OTP ini ke mentee di akhir sesi. Jangan dibagikan sebelum sesi selesai.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => onOtpHidden && onOtpHidden(raw.id)}
                                    className="mt-1 text-xs font-bold text-secondary underline underline-offset-4 hover:opacity-90"
                                >
                                    Sembunyikan OTP
                                </button>
                            </>
                        ) : raw.otpAvailable ? (
                            <>
                                <button
                                    type="button"
                                    onClick={handleRevealOtp}
                                    disabled={revealing}
                                    className={`mt-1.5 ${BTN_ACTION}`}
                                >
                                    {revealing ? 'Memuat...' : 'Tampilkan OTP'}
                                </button>
                                <p className="mt-1 text-[11px] text-primary/60">
                                    Setiap penayangan OTP tercatat di log audit.
                                </p>
                            </>
                        ) : (
                            <p className="mt-1 text-xs text-primary/60">
                                OTP tampil setelah kamu check-in atau saat sesi dimulai.
                            </p>
                        )}
                    </div>
                </div>
            )}

            {!isBackend && terbuka && <TombolAkhiriSesi data={data} onToast={onToast} label="Akhiri Sesi" />}
            <div className="flex flex-wrap items-center justify-end gap-3">
                {isBackend && raw.canEditMeetingUrl && onEditMeetingUrl && (
                    <button
                        type="button"
                        onClick={onEditMeetingUrl}
                        className="text-sm font-bold text-secondary underline underline-offset-4 hover:opacity-90"
                    >
                        Ubah Tautan
                    </button>
                )}
                {data.status === 'dikonfirmasi' && (
                    <button
                        type="button"
                        onClick={onCancel}
                        className="text-sm font-bold text-secondary underline underline-offset-4 hover:opacity-90"
                    >
                        Batalkan Sesi
                    </button>
                )}
            </div>
        </div>
    );
}

function ActionsMentorRiwayat({ data, onOpenDispute }) {
    if (isPeninjauan(data.status) || data.status === 'refund_sengketa') {
        const selesaiRefund = data.status === 'refund_sengketa';
        return (
            <div className="flex h-full flex-col items-end justify-center gap-2">
                <div className="w-full rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-left">
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-800">
                        {selesaiRefund ? 'Sengketa Diputus' : 'Sengketa Sesi'}
                    </p>
                    <p className="mt-1 text-sm font-bold text-primary">
                        {selesaiRefund ? 'Sengketa diselesaikan oleh Trust & Safety Admin' : 'Sesi sedang ditinjau Trust & Safety Admin'}
                    </p>
                    {data.raw?.disputeId && onOpenDispute && (
                        <button
                            type="button"
                            onClick={() => onOpenDispute(data.raw.disputeId, data.id)}
                            className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-secondary px-4 py-1.5 text-xs font-bold text-white shadow-sm hover:brightness-110"
                        >
                            {selesaiRefund ? 'Lihat Putusan' : 'Beri Klarifikasi & Bukti'}
                            <ArrowUpRight size={14} />
                        </button>
                    )}
                </div>
            </div>
        );
    }
    if (data.status === 'selesai') {
        return (
            <div className="flex h-full items-center justify-end gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/30 text-secondary">
                    <CheckCircle2 size={18} />
                </span>
                <div className="text-sm">
                    <p className="font-medium text-primary/80">Sesi selesai</p>
                    <p className="text-primary/50">Pendapatan sesi masuk ke saldo yang bisa dicairkan</p>
                </div>
            </div>
        );
    }
    const judul =
        data.status === 'ditolak'
            ? 'Ditolak oleh Mentor'
            : data.cancelledBy;
    const catatan =
        data.status === 'ditolak'
            ? `Refund 100% dikembalikan ke mentee${data.rejectReason ? ` · ${data.rejectReason}` : ''}`
            : data.cancelNote;
    return (
        <div className="flex h-full items-center justify-end gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-500">
                <X size={18} />
            </span>
            <div className="text-sm">
                <p className="font-medium text-primary/80">{judul}</p>
                <p className="text-primary/50">{catatan}</p>
            </div>
        </div>
    );
}

function SessionCard({
    role,
    data,
    now,
    onOpenModal,
    onNavigateRuangInteraksi,
    onToast,
    onGoReview,
    onRefresh,
    onOpenDispute,
    revealedOtp,
    onOtpRevealed,
    onOtpHidden,
}) {
    const isInactive = RIWAYAT_SET.includes(data.status) && data.status !== 'selesai';

    const renderActions = () => {
        if (role === 'mentee') {
            if (data.status === 'menunggu')
                return (
                    <ActionsMenteeMenunggu
                        data={data}
                        onToast={onToast}
                        onCancel={() => onOpenModal && onOpenModal('batalkan', data.id)}
                    />
                );
            if (data.status === 'dikonfirmasi' || data.status === 'berlangsung')
                return (
                    <ActionsMenteeDikonfirmasi
                        data={data}
                        now={now}
                        onToast={onToast}
                        onCancel={() => onOpenModal && onOpenModal('batalkan', data.id)}
                        onRefresh={onRefresh}
                        onOpenBanding={(id) => onOpenModal && onOpenModal('banding', id)}
                        onNavigateRuangInteraksi={onNavigateRuangInteraksi}
                    />
                );
            return <ActionsMenteeRiwayat data={data} onGoReview={onGoReview} onOpenDispute={onOpenDispute} />;
        }
        if (data.status === 'menunggu')
            return (
                <ActionsMentorMenunggu
                    data={data}
                    onReject={() => onOpenModal && onOpenModal('tolak', data.id)}
                    onAccept={() => onOpenModal && onOpenModal('konfirmasi', data.id)}
                />
            );
        if (data.status === 'dikonfirmasi' || data.status === 'berlangsung')
            return (
                <ActionsMentorDikonfirmasi
                    data={data}
                    now={now}
                    onToast={onToast}
                    onRefresh={onRefresh}
                    revealedOtp={revealedOtp}
                    onOtpRevealed={onOtpRevealed}
                    onOtpHidden={onOtpHidden}
                    onEditMeetingUrl={() => onOpenModal && onOpenModal('ubah-tautan', data.id)}
                    onCancel={() => onOpenModal && onOpenModal('batalkan', data.id)}
                    onNavigateRuangInteraksi={onNavigateRuangInteraksi}
                />
            );
        return <ActionsMentorRiwayat data={data} onOpenDispute={onOpenDispute} />;
    };

    return (
        <div
            className={`rounded-2xl border p-5 shadow-sm transition-all hover:border-accent ${isInactive
                    ? 'border-accent/70 bg-slate-50'
                    : 'border-accent/70 bg-white'
                }`}
        >
            <div className="flex flex-col gap-5 lg:flex-row">
                <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-3">
                        <Avatar online={data.online} />
                        <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold uppercase tracking-wider text-secondary">
                                {data.label}
                            </p>
                            <h3 className="text-xl font-extrabold text-primary">
                                {data.name}
                            </h3>
                            <p className="text-sm text-primary/60">{data.major}</p>
                        </div>
                        <StatusPill kind={data.kind}>{data.statusText}</StatusPill>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1.1fr_1.3fr_0.8fr]">
                        <InfoBox
                            icon={BookOpen}
                            title="Topik Bimbingan"
                            value={data.topic}
                            muted={isInactive}
                        />
                        <InfoBox
                            icon={CalendarDays}
                            title="Jadwal Sesi"
                            value={data.schedule}
                            muted={isInactive}
                        />
                        <InfoBox
                            icon={Clock}
                            title="Durasi"
                            value={data.duration}
                            muted={isInactive}
                        />
                    </div>
                </div>

                <div className="hidden w-px bg-accent/40 lg:block" />

                <div className="flex shrink-0 flex-col justify-between lg:w-80">
                    {renderActions()}
                </div>
            </div>
        </div>
    );
}

function EmptyState({ role, onOpenKetersediaan }) {
    const navigate = useNavigate();
    const cfg = EMPTY_STATES[role] || EMPTY_STATES.mentee;
    const Icon = cfg.icon;

    const handleCtaClick = () => {
        if (role === 'mentor') {
            if (onOpenKetersediaan) onOpenKetersediaan();
        } else {
            navigate('/cari-mentor');
        }
    };

    return (
        <div className="relative overflow-hidden rounded-3xl border border-dashed border-accent bg-white p-8 text-center shadow-sm sm:p-12">
            <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-accent/15 blur-2xl" />
            <div className="pointer-events-none absolute -bottom-16 -left-16 h-48 w-48 rounded-full bg-secondary/10 blur-2xl" />

            <div className="relative mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-lightBg text-secondary shadow-inner">
                <Icon size={40} strokeWidth={1.75} />
            </div>

            <span className="relative mt-5 inline-flex items-center rounded-full bg-secondary/10 px-4 py-1.5 text-xs font-bold text-secondary">
                {cfg.badge}
            </span>

            <h2 className="relative mt-4 text-2xl font-extrabold text-primary">
                {cfg.title}
            </h2>
            <p className="relative mx-auto mt-3 max-w-md text-sm leading-relaxed text-primary/70">
                {cfg.desc}
            </p>

            <div className="relative mt-5 flex flex-wrap items-center justify-center gap-3">
                {FEATURES.map((f) => (
                    <span
                        key={f}
                        className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-bold text-primary shadow-sm"
                    >
                        <Check size={14} className="text-secondary" />
                        {f}
                    </span>
                ))}
            </div>

            <button
                type="button"
                onClick={handleCtaClick}
                className="relative mt-6 inline-flex items-center gap-2 rounded-full bg-secondary px-6 py-3 text-sm font-bold text-white shadow-lg transition-all hover:brightness-110"
            >
                {cfg.cta}
                <ArrowUpRight size={16} />
            </button>
        </div>
    );
}

export default function SessionCardList({
    role = 'mentee',
    serverSessions = null,
    onRefresh,
    onOpenKetersediaan,
    onOpenBlokirTanggal,
    onOpenModal,
    onOpenDispute,
    onNavigateRuangInteraksi,
    onToast,
}) {
    const navigate = useNavigate();
    const database = useDb();
    const now = useNow(30000);
    const [filterStatus, setFilterStatus] = useState('semua');

    // OTP yang sudah ditampilkan ke Mentor disimpan di sini (di luar kartu) agar tidak hilang
    // saat data sesi disegarkan. Hanya di memori; tidak pernah ditulis ke storage.
    const [revealedOtps, setRevealedOtps] = useState({});

    const handleOtpRevealed = (id, otp) => {
        setRevealedOtps((prev) => ({ ...prev, [id]: otp }));
    };

    const handleOtpHidden = (id) => {
        setRevealedOtps((prev) => {
            const next = { ...prev };
            delete next[id];
            return next;
        });
    };

    // Buang OTP hanya untuk sesi yang TERBUKTI sudah keluar dari dikonfirmasi/berlangsung.
    // Sesi yang sekadar tidak ada di daftar (mis. daftar kosong sesaat saat memuat ulang) tidak dibuang.
    useEffect(() => {
        if (serverSessions === null) return;
        const finished = new Set(
            serverSessions.filter((s) => !LIVE_SET.includes(s.status)).map((s) => String(s.id)),
        );
        setRevealedOtps((prev) => {
            const stale = Object.keys(prev).filter((k) => finished.has(k));
            if (stale.length === 0) return prev;
            const next = { ...prev };
            stale.forEach((k) => delete next[k]);
            return next;
        });
    }, [serverSessions]);

    useEffect(() => {
        if (serverSessions === null) {
            db.sweepExpired();
        }
    }, [now, serverSessions]);

    const sourceList = serverSessions !== null ? serverSessions : sesiUntukPeran(database, role);

    const sessionList = useMemo(
        () => sourceList.map((x) => toView(role, x, now)),
        [sourceList, role, now],
    );

    const filteredSessions = useMemo(() => {
        const hasil = sessionList.filter((item) => cocokFilter(filterStatus, item.status));
        return filterStatus === 'riwayat'
            ? hasil.slice().sort((a, b) => b.raw.startAt - a.raw.startAt)
            : hasil;
    }, [sessionList, filterStatus]);

    const kosong = sessionList.length === 0;
    const sesiBulanIni = serverSessions !== null
        ? serverSessions.filter((s) => {
            const d = new Date(s.startAt);
            const t = new Date();
            return d.getMonth() === t.getMonth() && d.getFullYear() === t.getFullYear() && s.status === 'selesai';
        }).length
        : ringkasanMentor(database).sesiBulanIni;

    return (
        <div className="min-h-screen bg-lightBg p-4 sm:p-8 font-sans">
            <div className="mx-auto max-w-5xl">

                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <h1 className="text-3xl font-normal text-primary">
                        {role === 'mentor' ? 'Manajemen Jadwal Sesi' : 'Jadwal Bimbingan'}
                    </h1>
                    {kosong && role === 'mentee' && (
                        <button
                            type="button"
                            onClick={onOpenKetersediaan}
                            className="inline-flex items-center gap-2 rounded-full border border-secondary/50 bg-white px-4 py-2 text-xs font-bold text-secondary shadow-sm hover:bg-secondary/10 transition-all hover:scale-[1.02]"
                        >
                            <CalendarDays size={15} className="text-secondary" />
                            <span>Atur Jadwal Luang</span>
                        </button>
                    )}
                    {kosong && role === 'mentor' && (
                        <div className="flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                onClick={onOpenKetersediaan}
                                className="inline-flex items-center gap-2 rounded-full border border-secondary/50 bg-white px-4 py-2 text-xs font-bold text-secondary shadow-sm hover:bg-secondary/10 transition-all hover:scale-[1.02]"
                            >
                                <CalendarDays size={15} className="text-secondary" />
                                <span>Atur Ketersediaan</span>
                            </button>
                            <button
                                type="button"
                                onClick={onOpenBlokirTanggal}
                                className="inline-flex items-center gap-2 rounded-full border border-secondary/50 bg-white px-4 py-2 text-xs font-bold text-secondary shadow-sm hover:bg-secondary/10 transition-all hover:scale-[1.02]"
                            >
                                <Lock size={14} className="text-secondary" />
                                <span>Blokir Tanggal</span>
                            </button>
                        </div>
                    )}
                </div>

                {!kosong && (
                    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
                        <div className="flex flex-wrap items-center gap-2">
                            {FILTER_TABS.map((tab) => {
                                const isActive = filterStatus === tab.key;
                                const count = sessionList.filter((s) => cocokFilter(tab.key, s.status)).length;

                                return (
                                    <button
                                        key={tab.key}
                                        type="button"
                                        onClick={() => setFilterStatus(tab.key)}
                                        className={`rounded-full px-4 py-2 text-xs font-semibold transition-all flex items-center gap-2 ${
                                            isActive
                                                ? 'bg-secondary text-white shadow-sm border border-secondary'
                                                : 'bg-white border border-secondary/40 text-secondary hover:bg-secondary/5'
                                        }`}
                                    >
                                        <span>{tab.label}</span>
                                        {count > 0 && (
                                            <span
                                                className={`rounded-full px-1.5 text-[10px] font-bold ${
                                                    isActive
                                                        ? 'bg-white/20 text-white'
                                                        : 'bg-secondary/10 text-secondary'
                                                }`}
                                            >
                                                {count}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>

                        {role === 'mentee' && (
                            <div className="flex flex-wrap items-center gap-3">
                                <button
                                    type="button"
                                    onClick={onOpenKetersediaan}
                                    className="inline-flex items-center gap-2 rounded-full border border-secondary/50 bg-white px-4 py-2 text-xs font-bold text-secondary shadow-sm hover:bg-secondary/10 transition-all hover:scale-[1.02]"
                                >
                                    <CalendarDays size={15} className="text-secondary" />
                                    <span>Atur Jadwal Luang</span>
                                </button>
                            </div>
                        )}

                        {role === 'mentor' && (
                            <div className="flex flex-wrap items-center gap-3">
                                <button
                                    type="button"
                                    onClick={onOpenKetersediaan}
                                    className="inline-flex items-center gap-2 rounded-full border border-secondary/50 bg-white px-4 py-2 text-xs font-bold text-secondary shadow-sm hover:bg-secondary/10 transition-all hover:scale-[1.02]"
                                >
                                    <CalendarDays size={15} className="text-secondary" />
                                    <span>Atur Ketersediaan</span>
                                </button>

                                <button
                                    type="button"
                                    onClick={onOpenBlokirTanggal}
                                    className="inline-flex items-center gap-2 rounded-full border border-secondary/50 bg-white px-4 py-2 text-xs font-bold text-secondary shadow-sm hover:bg-secondary/10 transition-all hover:scale-[1.02]"
                                >
                                    <Lock size={14} className="text-secondary" />
                                    <span>Blokir Tanggal</span>
                                </button>

                                <div className="flex items-center gap-3 rounded-2xl bg-primary px-4 py-2 text-white shadow-sm">
                                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-secondary/30 text-accent">
                                        <Calendar size={18} />
                                    </div>
                                    <div className="leading-tight">
                                        <p className="text-[10px] text-accent/80 font-medium">Sesi bulan ini</p>
                                        <p className="text-xl font-bold tracking-tight">{String(sesiBulanIni).padStart(2, '0')}</p>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {kosong ? (
                    <EmptyState role={role} onOpenKetersediaan={onOpenKetersediaan} />
                ) : (
                    <div className="space-y-4">
                        {filteredSessions.length > 0 ? (
                            filteredSessions.map((session) => (
                                <SessionCard
                                    key={session.id}
                                    role={role}
                                    data={session}
                                    now={now}
                                    onOpenModal={onOpenModal}
                                    onOpenDispute={onOpenDispute}
                                    onNavigateRuangInteraksi={onNavigateRuangInteraksi}
                                    onToast={onToast}
                                    onRefresh={onRefresh}
                                    onGoReview={() => navigate('/mentee/rating')}
                                    revealedOtp={revealedOtps[session.id]}
                                    onOtpRevealed={handleOtpRevealed}
                                    onOtpHidden={handleOtpHidden}
                                />
                            ))
                        ) : (
                            <div className="rounded-2xl border border-dashed border-accent/70 bg-white p-8 text-center text-sm text-slate-500">
                                Tidak ada jadwal sesi untuk filter status ini.
                            </div>
                        )}
                    </div>
                )}

            </div>
        </div>
    );
}
