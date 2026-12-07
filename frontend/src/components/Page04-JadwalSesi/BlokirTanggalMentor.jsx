import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    AlertTriangle,
    ArrowLeft,
    ArrowUpRight,
    Calendar,
    CalendarOff,
    CheckCircle2,
    Clock,
    Info,
    Lock,
    ShieldCheck,
    X,
    XCircle,
} from 'lucide-react';
import { tokenStore } from '../../api/client.js';
import {
    createMentorDateBlock,
    deleteMentorDateBlock,
    listMentorAvailabilities,
    listMentorDateBlocks,
} from '../../api/booking.js';

const LOCAL_KEY = 'mentlify_local_date_blocks';

const TZ_INFO = {
    WIB: { label: 'Asia/Jakarta (WIB)', iana: 'Asia/Jakarta' },
    WITA: { label: 'Asia/Makassar (WITA)', iana: 'Asia/Makassar' },
    WIT: { label: 'Asia/Jayapura (WIT)', iana: 'Asia/Jayapura' },
};

const ACTIVE_STATUSES = ['menunggu', 'dikonfirmasi', 'berlangsung', 'sengketa'];

function dateInTimezone(msOrIso, iana) {
    try {
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: iana,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(new Date(msOrIso));
        return parts;
    } catch {
        return new Date(msOrIso).toISOString().slice(0, 10);
    }
}

function addDaysToYmd(ymd, days) {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days));
    return dt.toISOString().slice(0, 10);
}

function formatTanggalId(ymd) {
    if (!ymd) return '-';
    const clean = String(ymd).slice(0, 10);
    const [y, m, d] = clean.split('-').map(Number);
    if (!y || !m || !d) return clean;
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
    });
}

function readLocalBlocks() {
    try {
        const raw = JSON.parse(localStorage.getItem(LOCAL_KEY));
        return Array.isArray(raw) ? raw : [];
    } catch {
        return [];
    }
}

function saveLocalBlocks(list) {
    try {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
    } catch {
    }
}

export default function BlokirTanggalMentor({
    serverSessions = [],
    onBack,
    onOpenBookedList,
}) {
    const isBackend = Boolean(tokenStore.get());

    const [tzCode, setTzCode] = useState('WIB');
    const tzMeta = TZ_INFO[tzCode] || TZ_INFO.WIB;

    const todayStr = useMemo(() => dateInTimezone(Date.now(), tzMeta.iana), [tzMeta.iana]);
    const maxDateStr = useMemo(() => addDaysToYmd(todayStr, 365), [todayStr]);

const START_HOUR_OPTIONS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);
const END_HOUR_OPTIONS = Array.from({ length: 24 }, (_, h) => `${String(h + 1).padStart(2, '0')}:00`);

    const [date, setDate] = useState('');
    const [scopeMode, setScopeMode] = useState('full');
    const [startTime, setStartTime] = useState('09:00');
    const [endTime, setEndTime] = useState('12:00');
    const [reason, setReason] = useState('');
    const [blocks, setBlocks] = useState([]);
    const [loading, setLoading] = useState(isBackend);
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState(null);
    const [confirmDeleteId, setConfirmDeleteId] = useState(null);
    const [sortOrder, setSortOrder] = useState('terdekat');
    const [errorBanner, setErrorBanner] = useState('');
    const [successBanner, setSuccessBanner] = useState('');

    const loadData = useCallback(async () => {
        if (!tokenStore.get()) {
            setBlocks(readLocalBlocks());
            setLoading(false);
            return;
        }
        try {
            const [blockList, availList] = await Promise.all([
                listMentorDateBlocks(),
                listMentorAvailabilities().catch(() => []),
            ]);
            setBlocks(Array.isArray(blockList) ? blockList : []);
            const firstTz = Array.isArray(availList) ? availList[0]?.timezone : null;
            if (firstTz && TZ_INFO[firstTz]) {
                setTzCode(firstTz);
            }
        } catch (err) {
            setErrorBanner(err?.message || 'Gagal memuat daftar tanggal diblokir.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const affectedBookings = useMemo(() => {
        if (!date || !Array.isArray(serverSessions)) return [];
        return serverSessions.filter((s) => {
            const status = s.rawStatus || s.status;
            if (!ACTIVE_STATUSES.includes(status)) return false;
            if (dateInTimezone(s.startAt, tzMeta.iana) !== date) return false;
            if (scopeMode === 'range') {
                const hhmm = new Intl.DateTimeFormat('en-GB', {
                    timeZone: tzMeta.iana,
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                }).format(new Date(s.startAt));
                return hhmm >= startTime && hhmm < endTime;
            }
            return true;
        });
    }, [date, serverSessions, tzMeta.iana, scopeMode, startTime, endTime]);

    const isDuplicate = useMemo(() => {
        if (!date) return false;
        const onDate = blocks.filter((b) => String(b.date).slice(0, 10) === date);
        if (onDate.length === 0) return false;
        if (scopeMode === 'full') return true;
        return onDate.some((b) => {
            if (!b.start_time || !b.end_time) return true;
            const bs = String(b.start_time).slice(0, 5);
            const be = String(b.end_time).slice(0, 5);
            return bs < endTime && be > startTime;
        });
    }, [blocks, date, scopeMode, startTime, endTime]);

    const sortedBlocks = useMemo(() => {
        const copy = blocks.slice();
        if (sortOrder === 'terjauh') {
            return copy.sort((a, b) => String(b.date).localeCompare(String(a.date)));
        }
        if (sortOrder === 'terbaru') {
            return copy.sort((a, b) => Number(b.id) - Number(a.id));
        }
        return copy.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    }, [blocks, sortOrder]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (saving) return;
        setErrorBanner('');
        setSuccessBanner('');

        if (!date) {
            setErrorBanner('Pilih tanggal yang ingin diblokir terlebih dahulu.');
            return;
        }
        if (date < todayStr) {
            setErrorBanner('Tanggal blokir tidak boleh di masa lalu.');
            return;
        }
        if (scopeMode === 'range' && endTime <= startTime) {
            setErrorBanner('Jam selesai harus setelah jam mulai pada tanggal yang sama.');
            return;
        }
        if (isDuplicate) {
            setErrorBanner('Tanggal atau rentang jam ini bertumpuk dengan blokir yang sudah ada.');
            return;
        }

        if (!isBackend) {
            const next = [
                ...blocks,
                {
                    id: Date.now(),
                    date,
                    start_time: scopeMode === 'range' ? `${startTime}:00` : null,
                    end_time: scopeMode === 'range' ? `${endTime}:00` : null,
                    reason: reason.trim() || null,
                },
            ];
            setBlocks(next);
            saveLocalBlocks(next);
            setDate('');
            setReason('');
            setSuccessBanner(
                scopeMode === 'range'
                    ? `Rentang ${startTime}–${endTime} ${tzCode} pada ${formatTanggalId(date)} diblokir.`
                    : `Tanggal ${formatTanggalId(date)} berhasil diblokir.`
            );
            return;
        }

        setSaving(true);
        try {
            const payload = {
                date,
                reason: reason.trim() || null,
            };
            if (scopeMode === 'range') {
                payload.start_time = startTime;
                payload.end_time = endTime;
            }
            const res = await createMentorDateBlock(payload);
            const blockedDateLabel = formatTanggalId(date);
            setDate('');
            setReason('');
            setSuccessBanner(
                res?.warning
                    ? `${scopeMode === 'range' ? `Rentang ${startTime}–${endTime}` : `Tanggal ${blockedDateLabel}`} diblokir. ${res.warning}`
                    : `${scopeMode === 'range' ? `Rentang ${startTime}–${endTime} ${tzCode} pada ${blockedDateLabel}` : `Tanggal ${blockedDateLabel}`} berhasil diblokir.`
            );
            await loadData();
        } catch (err) {
            setErrorBanner(
                err?.fieldErrors?.date?.[0] ||
                    err?.fieldErrors?.start_time?.[0] ||
                    err?.fieldErrors?.end_time?.[0] ||
                    err?.message ||
                    'Gagal menyimpan blokir tanggal.'
            );
        } finally {
            setSaving(false);
        }
    };

    const handleConfirmDelete = async (id) => {
        if (deletingId) return;
        setErrorBanner('');
        setSuccessBanner('');

        if (!isBackend) {
            const next = blocks.filter((b) => b.id !== id);
            setBlocks(next);
            saveLocalBlocks(next);
            setConfirmDeleteId(null);
            setSuccessBanner('Blokir tanggal dihapus. Slot kembali tersedia untuk Mentee.');
            return;
        }

        setDeletingId(id);
        try {
            await deleteMentorDateBlock(id);
            setConfirmDeleteId(null);
            setSuccessBanner('Blokir tanggal dihapus. Slot kembali tersedia untuk Mentee.');
            await loadData();
        } catch (err) {
            setErrorBanner(err?.message || 'Gagal menghapus blokir tanggal.');
        } finally {
            setDeletingId(null);
        }
    };

    return (
        <div className="min-h-screen bg-lightBg p-4 sm:p-8 font-sans">
            <div className="mx-auto max-w-6xl space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                        <button
                            type="button"
                            onClick={onBack}
                            className="inline-flex items-center gap-2 rounded-full border border-secondary/40 bg-white px-4 py-2 text-xs font-bold text-secondary shadow-sm transition-all hover:bg-secondary/10"
                        >
                            <ArrowLeft size={14} />
                            Kembali ke Jadwal Sesi
                        </button>
                        <p className="text-xs font-semibold text-slate-500">
                            Profil &amp; Jadwal <span className="mx-1 text-slate-400">→</span>{' '}
                            <span className="font-bold text-primary">Blokir Tanggal Ketersediaan</span>
                        </p>
                    </div>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <h1 className="text-3xl font-normal text-primary sm:text-4xl">
                            Blokir Tanggal Berhalangan
                        </h1>
                        <p className="mt-1.5 text-sm text-primary/70">
                            Kelola pengecualian dari jadwal mingguan tanpa mengubah pola ketersediaan utama.
                        </p>
                    </div>

                    <div className="inline-flex items-center gap-2 self-start rounded-full border border-accent bg-white px-4 py-2 text-xs font-bold text-secondary shadow-sm sm:self-auto">
                        <Clock size={14} />
                        <span>Zona Waktu Mentor: {tzMeta.label}</span>
                    </div>
                </div>

                <div className="rounded-2xl border border-accent bg-white/90 px-5 py-4 shadow-sm flex items-start gap-3.5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-secondary text-white">
                        <ShieldCheck size={17} />
                    </span>
                    <div className="text-sm leading-relaxed">
                        <p className="font-bold text-primary">Aturan Pemblokiran Jadwal</p>
                        <p className="mt-0.5 text-primary/80">
                            Blokir tanggal hanya menghapus slot dari penawaran jadwal ke depan. Booking yang sudah
                            berstatus menunggu, dikonfirmasi, atau berlangsung{' '}
                            <span className="font-extrabold text-red-500">TIDAK</span> akan berubah atau dibatalkan
                            secara otomatis.
                        </p>
                    </div>
                </div>

                {successBanner && (
                    <div
                        role="status"
                        className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800"
                    >
                        <span className="flex items-center gap-2">
                            <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
                            {successBanner}
                        </span>
                        <button
                            type="button"
                            onClick={() => setSuccessBanner('')}
                            aria-label="Tutup pemberitahuan"
                            className="text-emerald-700 hover:text-emerald-900"
                        >
                            <X size={14} />
                        </button>
                    </div>
                )}

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                    <form
                        onSubmit={handleSubmit}
                        className="rounded-3xl border border-accent bg-white p-6 shadow-sm lg:col-span-6 space-y-5"
                    >
                        <div className="flex items-center gap-3">
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lightBg text-secondary">
                                <CalendarOff size={20} />
                            </span>
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                                    Pengecualian Jadwal
                                </p>
                                <h2 className="text-xl font-extrabold text-primary">
                                    Tambah Blokir Tanggal
                                </h2>
                            </div>
                        </div>

                        <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                                <label htmlFor="blokir-tanggal-input" className="text-sm font-bold text-primary">
                                    Tanggal Diblokir
                                </label>
                                <span className="rounded-full bg-lightBg px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-secondary border border-accent">
                                    Wajib
                                </span>
                            </div>
                            <input
                                id="blokir-tanggal-input"
                                type="date"
                                min={todayStr}
                                max={maxDateStr}
                                value={date}
                                onChange={(e) => {
                                    setDate(e.target.value);
                                    if (errorBanner) setErrorBanner('');
                                }}
                                className="w-full rounded-xl border border-accent bg-lightBg px-4 py-2.5 text-sm font-semibold text-primary focus:border-secondary focus:outline-none transition-all"
                            />
                            <p className="mt-1.5 text-xs text-slate-500">
                                Minimal hari ini, maksimal +1 tahun ke depan. Tanggal tidak boleh duplikat.
                            </p>
                        </div>

                        <div>
                            <p className="text-sm font-bold text-primary mb-2">Pilihan Cakupan Waktu</p>
                            <div className="grid grid-cols-2 gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setScopeMode('full')}
                                    className={`rounded-full px-4 py-2.5 text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                                        scopeMode === 'full'
                                            ? 'bg-secondary text-white shadow-sm'
                                            : 'border border-accent bg-white text-primary hover:bg-lightBg'
                                    }`}
                                >
                                    <span className="h-2 w-2 rounded-full bg-current" />
                                    Sepanjang Hari
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setScopeMode('range')}
                                    className={`rounded-full px-4 py-2.5 text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                                        scopeMode === 'range'
                                            ? 'bg-secondary text-white shadow-sm'
                                            : 'border border-accent bg-white text-primary hover:bg-lightBg'
                                    }`}
                                >
                                    <span className="h-2 w-2 rounded-full bg-current" />
                                    <span>Rentang Jam</span>
                                </button>
                            </div>
                            <p className="mt-2 text-xs text-slate-500">
                                {scopeMode === 'full'
                                    ? `Memblokir penuh sepanjang hari (00:00–23:59 ${tzCode}).`
                                    : `Pilih jam mulai dan selesai (jam penuh ${tzCode}). Slot di luar rentang ini tetap tersedia.`}
                            </p>

                            {scopeMode === 'range' && (
                                <div className="mt-3 grid grid-cols-2 gap-3">
                                    <div>
                                        <label htmlFor="blokir-jam-mulai" className="block text-[11px] font-semibold text-primary mb-1">
                                            Jam Mulai ({tzCode})
                                        </label>
                                        <select
                                            id="blokir-jam-mulai"
                                            value={startTime}
                                            onChange={(e) => {
                                                const v = e.target.value;
                                                setStartTime(v);
                                                if (endTime <= v) {
                                                    const nextH = Math.min(24, Number(v.slice(0, 2)) + 1);
                                                    setEndTime(`${String(nextH).padStart(2, '0')}:00`);
                                                }
                                            }}
                                            className="w-full rounded-xl border border-accent bg-lightBg px-3 py-2 text-xs font-bold text-primary focus:border-secondary focus:outline-none"
                                        >
                                            {START_HOUR_OPTIONS.map((h) => (
                                                <option key={h} value={h}>{h}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label htmlFor="blokir-jam-selesai" className="block text-[11px] font-semibold text-primary mb-1">
                                            Jam Selesai ({tzCode})
                                        </label>
                                        <select
                                            id="blokir-jam-selesai"
                                            value={endTime}
                                            onChange={(e) => setEndTime(e.target.value)}
                                            className="w-full rounded-xl border border-accent bg-lightBg px-3 py-2 text-xs font-bold text-primary focus:border-secondary focus:outline-none"
                                        >
                                            {END_HOUR_OPTIONS.filter((h) => h > startTime).map((h) => (
                                                <option key={h} value={h}>{h}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            )}
                        </div>

                        <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                                <label htmlFor="blokir-alasan-input" className="text-sm font-bold text-primary">
                                    Alasan Berhalangan
                                </label>
                                <span className="rounded-full bg-lightBg px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 border border-accent">
                                    Opsional
                                </span>
                            </div>
                            <textarea
                                id="blokir-alasan-input"
                                rows={3}
                                maxLength={200}
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                                placeholder="Contoh: Ujian akhir semester di kampus Dompak."
                                className="w-full resize-none rounded-xl border border-accent bg-lightBg px-4 py-3 text-sm text-primary placeholder:text-slate-400 focus:border-secondary focus:outline-none transition-all"
                            />
                            <p className="mt-1 text-right text-xs text-slate-400">
                                {reason.length} / 200 karakter
                            </p>
                        </div>

                        {affectedBookings.length > 0 && (
                            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-2.5">
                                <div className="flex items-start gap-2.5">
                                    <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-700" />
                                    <div className="text-xs leading-relaxed text-amber-900">
                                        <p className="font-bold text-sm">
                                            Perhatian: Terdapat {affectedBookings.length} Booking Aktif di Tanggal{' '}
                                            {formatTanggalId(date)}
                                        </p>
                                        <p className="mt-1">
                                            Pemblokiran tetap dapat disimpan untuk menutup slot ke depan, namun{' '}
                                            <strong>tidak membatalkan</strong> booking yang sudah ada. Anda dapat membatalkan
                                            sesi terdampak secara manual melalui daftar Jadwal Sesi bila berhalangan hadir.
                                        </p>
                                    </div>
                                </div>

                                <div className="rounded-xl border border-amber-200 bg-white/80 px-3 py-2 text-[11px] font-semibold text-red-600">
                                    Peringatan Pelanggaran: Membatalkan booking berstatus &ldquo;dikonfirmasi&rdquo; kurang
                                    dari 6 jam sebelum jadwal mulai tercatat sebagai pembatalan mendadak pada riwayat Mentor.
                                </div>

                                <button
                                    type="button"
                                    onClick={onOpenBookedList || onBack}
                                    className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-white px-4 py-1.5 text-xs font-bold text-primary hover:bg-lightBg transition-all"
                                >
                                    Buka Daftar Booking Terdampak
                                    <ArrowUpRight size={14} />
                                </button>
                            </div>
                        )}

                        {errorBanner && (
                            <div
                                role="alert"
                                className="flex items-start justify-between gap-3 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-700"
                            >
                                <div className="flex items-start gap-2">
                                    <XCircle size={16} className="mt-0.5 shrink-0 text-red-500" />
                                    <div>
                                        <p className="font-bold">Gagal menyimpan blokir</p>
                                        <p className="mt-0.5">{errorBanner}</p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setErrorBanner('')}
                                    aria-label="Tutup pesan galat"
                                    className="text-red-500 hover:text-red-700"
                                >
                                    <X size={14} />
                                </button>
                            </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                            <p className="flex items-center gap-1.5 text-xs text-slate-500">
                                <Lock size={13} className="text-slate-400" />
                                Perubahan hanya berlaku untuk penawaran slot mendatang.
                            </p>
                            <button
                                type="submit"
                                disabled={saving || !date}
                                className="inline-flex items-center gap-2 rounded-full bg-secondary px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                            >
                                {saving ? 'Menyimpan...' : 'Simpan Blokir Tanggal'}
                                <ArrowUpRight size={16} />
                            </button>
                        </div>
                    </form>

                    <section className="rounded-3xl border border-accent bg-white p-6 shadow-sm lg:col-span-6 space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                                    Jadwal Diblokir
                                </p>
                                <h2 className="text-xl font-extrabold text-primary">
                                    Daftar Tanggal Diblokir ({blocks.length})
                                </h2>
                            </div>

                            <div className="flex items-center gap-2">
                                <label htmlFor="urut-blokir" className="text-xs font-semibold text-slate-500">
                                    Urutkan
                                </label>
                                <select
                                    id="urut-blokir"
                                    value={sortOrder}
                                    onChange={(e) => setSortOrder(e.target.value)}
                                    className="rounded-full border border-accent bg-lightBg px-3.5 py-1.5 text-xs font-bold text-primary focus:border-secondary focus:outline-none"
                                >
                                    <option value="terdekat">Tanggal Terdekat</option>
                                    <option value="terjauh">Tanggal Terjauh</option>
                                    <option value="terbaru">Terbaru Ditambahkan</option>
                                </select>
                            </div>
                        </div>

                        {loading ? (
                            <div className="rounded-2xl border border-accent/50 bg-[#F8FAF9] p-8 text-center text-sm text-slate-500">
                                Memuat daftar tanggal diblokir...
                            </div>
                        ) : sortedBlocks.length === 0 ? (
                            <div className="rounded-2xl border border-dashed border-accent bg-[#F8FAF9] px-5 py-10 text-center">
                                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-lightBg text-secondary">
                                    <Calendar size={22} />
                                </div>
                                <p className="mt-3 text-sm font-bold text-primary">
                                    Belum ada tanggal diblokir
                                </p>
                                <p className="mt-1 text-xs text-slate-500 max-w-xs mx-auto">
                                    Jika belum ada blokir atau semua blokir dihapus, seluruh jadwal mingguan Anda tetap
                                    tersedia untuk Mentee.
                                </p>
                            </div>
                        ) : (
                            <ul className="space-y-3">
                                {sortedBlocks.map((b) => {
                                    const confirming = confirmDeleteId === b.id;
                                    const busyThis = deletingId === b.id;
                                    return (
                                        <li
                                            key={b.id}
                                            className="rounded-2xl border border-accent/70 bg-[#F8FAF9] p-4 transition-all hover:border-secondary/50"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-xs font-bold text-white">
                                                        <Calendar size={12} />
                                                        {formatTanggalId(b.date)}
                                                    </span>
                                                    <span className="inline-flex items-center gap-1.5 rounded-full border border-accent bg-white px-3 py-1 text-xs font-bold text-secondary">
                                                        <Clock size={12} />
                                                        {b.start_time && b.end_time
                                                            ? `${String(b.start_time).slice(0, 5)} – ${String(b.end_time).slice(0, 5)} ${tzCode}`
                                                            : 'Sepanjang Hari'}
                                                    </span>
                                                </div>

                                                <button
                                                    type="button"
                                                    onClick={() => setConfirmDeleteId(confirming ? null : b.id)}
                                                    className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-white px-3 py-1 text-xs font-bold text-red-500 transition hover:bg-red-50"
                                                >
                                                    <X size={12} />
                                                    Hapus
                                                </button>
                                            </div>

                                            <p className="mt-2.5 text-sm text-primary/80">
                                                {b.reason ? (
                                                    b.reason
                                                ) : (
                                                    <span className="italic text-slate-400">Tanpa catatan alasan.</span>
                                                )}
                                            </p>

                                            {confirming && (
                                                <div className="mt-3 rounded-xl border border-red-200 bg-white p-3.5 shadow-sm">
                                                    <div className="flex items-start gap-2.5">
                                                        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-red-500" />
                                                        <div className="flex-1 text-xs">
                                                            <p className="font-bold text-primary">
                                                                Hapus blokir tanggal {formatTanggalId(b.date)}?
                                                            </p>
                                                            <p className="mt-0.5 text-slate-500">
                                                                Slot mingguan Anda pada tanggal ini akan kembali
                                                                ditawarkan ke Mentee.
                                                            </p>
                                                            <div className="mt-3 flex justify-end gap-2">
                                                                <button
                                                                    type="button"
                                                                    disabled={busyThis}
                                                                    onClick={() => setConfirmDeleteId(null)}
                                                                    className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                                                                >
                                                                    Batal
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    disabled={busyThis}
                                                                    onClick={() => handleConfirmDelete(b.id)}
                                                                    className="rounded-full bg-red-500 px-3.5 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60"
                                                                >
                                                                    {busyThis ? 'Menghapus...' : 'Ya, Hapus'}
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        )}

                        <div className="flex items-start gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
                            <Info size={14} className="mt-0.5 shrink-0 text-secondary" />
                            <div>
                                <p className="font-bold text-primary">Sinkron otomatis</p>
                                <p className="mt-0.5">
                                    Daftar ini mengikuti zona waktu {tzMeta.label} dan langsung memperbarui slot pada
                                    halaman Cari Mentor.
                                </p>
                            </div>
                        </div>
                    </section>
                </div>
            </div>
        </div>
    );
}
