import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    AlertCircle,
    ArrowLeft,
    ArrowUpRight,
    CalendarDays,
    Clock,
    Info,
    Plus,
    Trash2,
    User,
    X,
} from 'lucide-react';
import { tokenStore } from '../../api/client.js';
import {
    createMenteeAvailability,
    deleteMenteeAvailability,
    listMenteeAvailabilities,
} from '../../api/booking.js';
import { getMe } from '../../api/profile.js';

const DAYS = [
    { id: 1, label: 'Senin' },
    { id: 2, label: 'Selasa' },
    { id: 3, label: 'Rabu' },
    { id: 4, label: 'Kamis' },
    { id: 5, label: 'Jumat' },
    { id: 6, label: 'Sabtu' },
    { id: 7, label: 'Minggu' },
];

const START_HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);
const END_HOURS = Array.from({ length: 24 }, (_, h) => `${String(h + 1).padStart(2, '0')}:00`);

const TIMEZONE_OPTIONS = [
    { code: 'WIB', label: 'WIB (Asia/Jakarta)' },
    { code: 'WITA', label: 'WITA (Asia/Makassar)' },
    { code: 'WIT', label: 'WIT (Asia/Jayapura)' },
];

const LOCAL_KEY = 'mentlify_mentee_availabilities';

function readLocal() {
    try {
        const raw = JSON.parse(localStorage.getItem(LOCAL_KEY));
        return Array.isArray(raw) ? raw : [];
    } catch {
        return [];
    }
}

function saveLocal(items) {
    try {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(items));
    } catch {
    }
}

export default function JadwalLuangMentee({ onBack }) {
    const navigate = useNavigate();
    const isBackend = Boolean(tokenStore.get());

    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(isBackend);
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState(null);
    const [topicsCount, setTopicsCount] = useState(null);

    const [dayOfWeek, setDayOfWeek] = useState(1);
    const [startTime, setStartTime] = useState('19:00');
    const [endTime, setEndTime] = useState('21:00');
    const [timezone, setTimezone] = useState('WIB');
    const [errorMsg, setErrorMsg] = useState('');
    const [successMsg, setSuccessMsg] = useState('');

    const loadData = useCallback(async () => {
        if (!tokenStore.get()) {
            const local = readLocal();
            setItems(local);
            if (local[0]?.timezone) setTimezone(local[0].timezone);
            setLoading(false);
            return;
        }
        try {
            const [list, meRes] = await Promise.all([
                listMenteeAvailabilities(),
                getMe().catch(() => null),
            ]);
            const rows = Array.isArray(list) ? list : [];
            setItems(rows);
            if (rows[0]?.timezone) {
                setTimezone(rows[0].timezone);
            } else if (meRes?.profile?.timezone) {
                setTimezone(meRes.profile.timezone);
            }
            if (meRes?.profile && Array.isArray(meRes.profile.topics)) {
                setTopicsCount(meRes.profile.topics.length);
            }
        } catch (err) {
            setErrorMsg(err?.message || 'Gagal memuat jadwal luang.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const lockedTimezone = items[0]?.timezone || null;

    const sortedItems = useMemo(
        () =>
            items.slice().sort((a, b) => {
                const d = Number(a.day_of_week) - Number(b.day_of_week);
                if (d !== 0) return d;
                return String(a.start_time).localeCompare(String(b.start_time));
            }),
        [items]
    );

    const handleAdd = async (e) => {
        e.preventDefault();
        if (saving) return;
        setErrorMsg('');
        setSuccessMsg('');

        if (!/^([01]\d|2[0-3]):00$/.test(startTime) || !/^(0[1-9]|1\d|2[0-3]|24):00$/.test(endTime)) {
            setErrorMsg('Jam mulai dan selesai harus jam penuh (menit 00).');
            return;
        }
        if (endTime <= startTime) {
            setErrorMsg('Durasi minimal 1 jam dan tidak boleh melewati tengah malam.');
            return;
        }
        const effectiveTz = lockedTimezone || timezone;

        const overlap = items.some((x) => {
            if (Number(x.day_of_week) !== Number(dayOfWeek)) return false;
            const xs = String(x.start_time).slice(0, 5);
            const xe = String(x.end_time).slice(0, 5);
            return xs < endTime && xe > startTime;
        });
        if (overlap) {
            setErrorMsg('Jendela waktu bertumpuk dengan jadwal yang sudah ada pada hari yang sama.');
            return;
        }

        if (!isBackend) {
            const next = [
                ...items,
                {
                    id: Date.now(),
                    day_of_week: Number(dayOfWeek),
                    start_time: `${startTime}:00`,
                    end_time: `${endTime}:00`,
                    timezone: effectiveTz,
                },
            ];
            setItems(next);
            saveLocal(next);
            setSuccessMsg('Jadwal luang mingguan ditambahkan.');
            return;
        }

        setSaving(true);
        try {
            await createMenteeAvailability({
                day_of_week: Number(dayOfWeek),
                start_time: startTime,
                end_time: endTime,
                timezone: effectiveTz,
            });
            setSuccessMsg('Jadwal luang mingguan berhasil disimpan.');
            await loadData();
        } catch (err) {
            const fe = err?.fieldErrors;
            setErrorMsg(
                fe?.start_time?.[0] ||
                    fe?.end_time?.[0] ||
                    fe?.timezone?.[0] ||
                    err?.message ||
                    'Gagal menyimpan jadwal luang.'
            );
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id) => {
        if (deletingId) return;
        setErrorMsg('');
        setSuccessMsg('');

        if (!isBackend) {
            const next = items.filter((x) => x.id !== id);
            setItems(next);
            saveLocal(next);
            setSuccessMsg('Jadwal luang dihapus.');
            return;
        }

        setDeletingId(id);
        try {
            await deleteMenteeAvailability(id);
            setSuccessMsg('Jadwal luang berhasil dihapus.');
            await loadData();
        } catch (err) {
            setErrorMsg(err?.message || 'Gagal menghapus jadwal luang.');
        } finally {
            setDeletingId(null);
        }
    };

    const dayNameOf = (num) => DAYS.find((d) => d.id === Number(num))?.label || `Hari ${num}`;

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
                            Jadwal Bimbingan <span className="mx-1 text-slate-400">→</span>{' '}
                            <span className="font-bold text-primary">Jadwal Luang Mingguan</span>
                        </p>
                    </div>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <h1 className="text-3xl font-normal text-primary sm:text-4xl">
                            Jadwal Luang Mentee
                        </h1>
                        <p className="mt-1.5 text-sm text-primary/70">
                            Atur preferensi waktu belajar mingguan agar rekomendasi Mentor menyesuaikan irisan slot kosong.
                        </p>
                    </div>
                    <div className="inline-flex items-center gap-2 self-start rounded-full border border-accent bg-white px-4 py-2 text-xs font-bold text-secondary shadow-sm">
                        <Clock size={14} />
                        <span>Zona Waktu: {lockedTimezone || timezone}</span>
                    </div>
                </div>

                {topicsCount === 0 && (
                    <div className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-start gap-3">
                            <AlertCircle size={18} className="mt-0.5 shrink-0 text-amber-700" />
                            <div className="text-xs leading-relaxed text-amber-900">
                                <p className="font-bold text-sm">Topik minat belajar belum dipilih</p>
                                <p className="mt-0.5">
                                    Pilih minimal 1 topik di Profil agar sistem dapat menampilkan rekomendasi Mentor yang cocok.
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/mentee/profil')}
                            className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-white hover:brightness-110"
                        >
                            <User size={13} /> Pilih Topik di Profil
                        </button>
                    </div>
                )}

                <div className="rounded-2xl border border-accent bg-white/90 px-5 py-4 shadow-sm flex items-start gap-3.5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-secondary text-white">
                        <Info size={17} />
                    </span>
                    <div className="text-xs leading-relaxed text-primary/80 space-y-1">
                        <p className="font-bold text-sm text-primary">Cara Kerja Jadwal Luang</p>
                        <p>
                            Jadwal luang bersifat <strong>opsional</strong>: jika dikosongkan, Mentee dianggap fleksibel
                            terhadap semua jadwal Mentor. Jika diisi, sistem memecahnya menjadi slot 60 menit untuk 14 hari ke
                            depan guna menghitung skor kecocokan, namun tidak membatasi Anda memesan Mentor lain secara langsung.
                        </p>
                    </div>
                </div>

                {successMsg && (
                    <div
                        role="status"
                        className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800"
                    >
                        <span>{successMsg}</span>
                        <button type="button" onClick={() => setSuccessMsg('')} aria-label="Tutup">
                            <X size={14} />
                        </button>
                    </div>
                )}

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                    <form
                        onSubmit={handleAdd}
                        className="rounded-3xl border border-accent bg-white p-6 shadow-sm lg:col-span-5 space-y-4"
                    >
                        <div className="flex items-center gap-3">
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lightBg text-secondary">
                                <CalendarDays size={20} />
                            </span>
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                                    Preferensi Mingguan
                                </p>
                                <h2 className="text-xl font-extrabold text-primary">
                                    Tambah Jendela Waktu
                                </h2>
                            </div>
                        </div>

                        <div>
                            <label htmlFor="mentee-avail-day" className="block text-sm font-bold text-primary mb-1.5">
                                Hari
                            </label>
                            <select
                                id="mentee-avail-day"
                                value={dayOfWeek}
                                onChange={(e) => setDayOfWeek(Number(e.target.value))}
                                className="w-full rounded-xl border border-accent bg-lightBg px-4 py-2.5 text-sm font-semibold text-primary focus:border-secondary focus:outline-none"
                            >
                                {DAYS.map((d) => (
                                    <option key={d.id} value={d.id}>{d.label}</option>
                                ))}
                            </select>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label htmlFor="mentee-avail-start" className="block text-sm font-bold text-primary mb-1.5">
                                    Jam Mulai
                                </label>
                                <select
                                    id="mentee-avail-start"
                                    value={startTime}
                                    onChange={(e) => {
                                        const v = e.target.value;
                                        setStartTime(v);
                                        if (endTime <= v) {
                                            const nextH = Math.min(24, Number(v.slice(0, 2)) + 1);
                                            setEndTime(`${String(nextH).padStart(2, '0')}:00`);
                                        }
                                    }}
                                    className="w-full rounded-xl border border-accent bg-lightBg px-3 py-2.5 text-sm font-semibold text-primary focus:border-secondary focus:outline-none"
                                >
                                    {START_HOURS.map((h) => (
                                        <option key={h} value={h}>{h}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="mentee-avail-end" className="block text-sm font-bold text-primary mb-1.5">
                                    Jam Selesai
                                </label>
                                <select
                                    id="mentee-avail-end"
                                    value={endTime}
                                    onChange={(e) => setEndTime(e.target.value)}
                                    className="w-full rounded-xl border border-accent bg-lightBg px-3 py-2.5 text-sm font-semibold text-primary focus:border-secondary focus:outline-none"
                                >
                                    {END_HOURS.filter((h) => h > startTime).map((h) => (
                                        <option key={h} value={h}>{h}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div>
                            <label htmlFor="mentee-avail-tz" className="block text-sm font-bold text-primary mb-1.5">
                                Zona Waktu
                            </label>
                            <select
                                id="mentee-avail-tz"
                                value={lockedTimezone || timezone}
                                disabled={Boolean(lockedTimezone)}
                                onChange={(e) => setTimezone(e.target.value)}
                                className="w-full rounded-xl border border-accent bg-lightBg px-4 py-2.5 text-sm font-semibold text-primary focus:border-secondary focus:outline-none disabled:opacity-70"
                            >
                                {TIMEZONE_OPTIONS.map((tz) => (
                                    <option key={tz.code} value={tz.code}>{tz.label}</option>
                                ))}
                            </select>
                            {lockedTimezone && (
                                <p className="mt-1 text-[11px] text-slate-500">
                                    Seluruh jadwal menggunakan zona waktu yang sama ({lockedTimezone}). Hapus semua slot untuk mengganti zona waktu.
                                </p>
                            )}
                        </div>

                        {errorMsg && (
                            <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                                {errorMsg}
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={saving}
                            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-secondary px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-60"
                        >
                            <Plus size={16} />
                            {saving ? 'Menyimpan...' : 'Tambah Jadwal Luang'}
                        </button>
                    </form>

                    <section className="rounded-3xl border border-accent bg-white p-6 shadow-sm lg:col-span-7 space-y-4">
                        <div className="flex items-center justify-between gap-3">
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                                    Jadwal Tersimpan
                                </p>
                                <h2 className="text-xl font-extrabold text-primary">
                                    Daftar Jendela Waktu ({sortedItems.length})
                                </h2>
                            </div>
                            <button
                                type="button"
                                onClick={() => navigate('/mentee/cari-mentor')}
                                className="inline-flex items-center gap-1.5 rounded-full border border-accent bg-lightBg px-3.5 py-1.5 text-xs font-bold text-secondary hover:bg-secondary/10"
                            >
                                Cari Mentor <ArrowUpRight size={13} />
                            </button>
                        </div>

                        {loading ? (
                            <div className="rounded-2xl border border-accent/50 bg-[#F8FAF9] p-8 text-center text-sm text-slate-500">
                                Memuat jadwal luang...
                            </div>
                        ) : sortedItems.length === 0 ? (
                            <div className="rounded-2xl border border-dashed border-accent bg-[#F8FAF9] px-5 py-10 text-center">
                                <p className="text-sm font-bold text-primary">Belum ada batasan jadwal luang</p>
                                <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                                    Saat kosong, seluruh slot Mentor ditampilkan tanpa penyaringan jam luang. Tambahkan jendela di samping jika ingin menyesuaikan jadwal kuliahmu.
                                </p>
                            </div>
                        ) : (
                            <ul className="space-y-2.5">
                                {sortedItems.map((item) => (
                                    <li
                                        key={item.id}
                                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/70 bg-[#F8FAF9] px-4 py-3.5"
                                    >
                                        <div className="flex flex-wrap items-center gap-2.5">
                                            <span className="rounded-full bg-primary px-3 py-1 text-xs font-bold text-white">
                                                {dayNameOf(item.day_of_week)}
                                            </span>
                                            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent bg-white px-3 py-1 text-xs font-bold text-secondary">
                                                <Clock size={12} />
                                                {String(item.start_time).slice(0, 5)} – {String(item.end_time).slice(0, 5)} {item.timezone}
                                            </span>
                                        </div>

                                        <button
                                            type="button"
                                            disabled={deletingId === item.id}
                                            onClick={() => handleDelete(item.id)}
                                            className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-500 hover:bg-red-50 disabled:opacity-50"
                                        >
                                            <Trash2 size={12} />
                                            {deletingId === item.id ? 'Menghapus...' : 'Hapus'}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
            </div>
        </div>
    );
}
