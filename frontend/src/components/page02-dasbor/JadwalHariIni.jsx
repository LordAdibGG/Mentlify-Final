import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
    Calendar,
    Clock,
    BookOpen,
    CheckCircle2,
    ArrowUpRight,
    Check,
    Lock,
    Target,
} from 'lucide-react';
import { QuizModal } from './MisiDanKuis.jsx';
import {
    db,
    useDb,
    useNow,
    sesiHariIni,
    sesiUntukPeran,
    tanggalPendek,
    rentangJamTeks,
    jamTeks,
    ruangSesiTerbuka,
} from '../../store/db.js';
import { tokenStore } from '../../api/client.js';
import { checkinBooking, listBookings, mapApiBookingToSession } from '../../api/booking.js';
import { getDailyQuiz, answerQuiz } from '../../api/gamification.js';

const SOAL_KALKULUS = [
    {
        id: 201, topik: 'Kalkulus Dasar — Limit & Turunan',
        text: 'Berapakah nilai dari lim (x→0) (sin x) / x ?',
        options: ['0', '1', 'Tak hingga', 'Tidak ada'], correct: 1,
        explanation: 'Limit trigonometri fundamental menyatakan bahwa lim(x→0) (sin x)/x = 1.', xp: 20,
    },
    {
        id: 202, topik: 'Kalkulus Dasar — Limit & Turunan',
        text: "Jika f(x) = 4x³ − 2x² + 7, maka turunan pertamanya f'(x) adalah ...",
        options: ['12x² − 4x', '12x² − 2x', '4x² − 4x', '12x³ − 4x'], correct: 0,
        explanation: "d/dx(4x³) = 12x², d/dx(-2x²) = -4x, d/dx(7) = 0. Jadi f'(x) = 12x² − 4x.", xp: 20,
    },
    {
        id: 203, topik: 'Kalkulus Dasar — Limit & Turunan',
        text: 'Turunan dari fungsi f(x) = cos(x) terhadap x adalah ...',
        options: ['sin(x)', '−sin(x)', 'sec(x)', '−cos(x)'], correct: 1,
        explanation: 'Turunan baku fungsi kosinus adalah d/dx[cos(x)] = −sin(x).', xp: 20,
    },
];

const SOAL_WEB = [
    {
        id: 211, topik: 'Pemrograman Web',
        text: 'Hook React manakah yang dipakai untuk menyimpan state di function component?',
        options: ['useEffect', 'useState', 'useMemo', 'useRef'], correct: 1,
        explanation: 'useState mengembalikan pasangan [nilai, fungsiPengubah] untuk menyimpan state lokal komponen.', xp: 20,
    },
    {
        id: 212, topik: 'Pemrograman Web',
        text: 'Method HTTP yang idealnya dipakai untuk membuat sumber daya baru lewat REST API adalah ...',
        options: ['GET', 'DELETE', 'POST', 'HEAD'], correct: 2,
        explanation: 'POST dipakai untuk membuat sumber daya baru; GET untuk membaca, PUT/PATCH untuk mengubah, DELETE untuk menghapus.', xp: 20,
    },
    {
        id: 213, topik: 'Pemrograman Web',
        text: 'Properti CSS untuk membuat elemen menjadi flex container adalah ...',
        options: ['position: flex', 'display: flex', 'flex: container', 'layout: flex'], correct: 1,
        explanation: 'display: flex mengaktifkan Flexbox pada elemen sehingga anak-anaknya bisa ditata satu sumbu.', xp: 20,
    },
];

const SOAL_UMUM = [
    {
        id: 221, topik: 'Persiapan Bimbingan',
        text: 'Cara paling efektif menyiapkan sesi bimbingan adalah ...',
        options: ['Datang tanpa persiapan', 'Menyiapkan daftar pertanyaan spesifik', 'Menghafal seluruh materi', 'Meminta mentor menebak kebutuhan'], correct: 1,
        explanation: 'Pertanyaan yang spesifik membuat waktu 60 menit terpakai tepat sasaran.', xp: 20,
    },
    {
        id: 222, topik: 'Persiapan Bimbingan',
        text: 'Sebelum sesi dimulai, hal yang sebaiknya dicek adalah ...',
        options: ['Hanya baterai ponsel', 'Tautan pertemuan dan koneksi internet', 'Warna latar aplikasi', 'Jumlah pengikut mentor'], correct: 1,
        explanation: 'Tautan dan koneksi yang siap mencegah sesi molor atau terputus.', xp: 20,
    },
    {
        id: 223, topik: 'Persiapan Bimbingan',
        text: 'Setelah sesi selesai, langkah yang tepat adalah ...',
        options: ['Mengabaikan catatan', 'Memberi rating dan ulasan jujur', 'Menghapus riwayat', 'Membatalkan sesi'], correct: 1,
        explanation: 'Ulasan terverifikasi menjaga mutu ekosistem dan membantu mentee lain memilih mentor.', xp: 20,
    },
];

function pilihSoal(topik = '') {
    if (/kalkulus|limit|turunan|integral/i.test(topik)) return SOAL_KALKULUS;
    if (/web|pemrograman|react|frontend|algoritma/i.test(topik)) return SOAL_WEB;
    return SOAL_UMUM;
}

const inisial = (nama = '') =>
    nama.split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();

const EMPTY = {
    mentee: {
        badge: null,
        title: 'Belum Ada Jadwal Bimbingan Hari Ini',
        description:
            'Tidak ada sesi terkonfirmasi untuk hari ini. Gunakan fitur matchmaking untuk mencari mentor mahasiswa atau alumni berdasarkan topik dan jadwal luangmu.',
        button: 'Cari & Pesan Mentor Sekarang',
    },
    mentor: {
        badge: 'Tidak Ada Sesi Hari Ini',
        title: 'Menunggu Permintaan Bimbingan Masuk',
        description:
            'Belum ada sesi terkonfirmasi hari ini. Saat mentee memesan slot waktumu, notifikasi dan detail permintaan akan tampil di sini untuk dikonfirmasi.',
        button: 'Kelola Jam Ketersediaan Mingguan',
    },
};

function hitungStatistik(sesiPeran, role) {
    const selesai = sesiPeran.filter((x) => x.status === 'selesai');
    const menunggu = sesiPeran.filter((x) => x.status === 'menunggu').length;
    const jam = selesai.reduce((a, x) => a + x.durationMin / 60, 0);
    const bulanIni = new Date();
    const jamBulanIni = selesai
        .filter((x) => new Date(x.startAt).getMonth() === bulanIni.getMonth() && new Date(x.startAt).getFullYear() === bulanIni.getFullYear())
        .reduce((a, x) => a + x.durationMin / 60, 0);
    const topik = new Set(selesai.map((x) => x.topik)).size;
    const topikMinggu = new Set(
        selesai.filter((x) => Date.now() - x.startAt < 7 * 24 * 3600 * 1000).map((x) => x.topik),
    ).size;
    return [
        { id: 1, icon: Clock, label: 'Jam Bimbingan', value: `${jam} jam`, note: `+${jamBulanIni} jam bulan ini` },
        { id: 2, icon: BookOpen, label: role === 'mentor' ? 'Topik Diajarkan' : 'Topik Dipelajari', value: `${topik} topik`, note: `${topikMinggu} topik minggu ini` },
        { id: 3, icon: CheckCircle2, label: 'Sesi Selesai', value: `${selesai.length} sesi`, note: `${menunggu} sesi menunggu` },
    ];
}

const BTN_PRIMARY =
    'rounded-full bg-secondary hover:brightness-110 text-white font-medium px-4 py-2 text-sm flex items-center justify-center gap-2 transition-all duration-200 shadow-md';
const BTN_OUTLINE =
    'rounded-full border border-secondary text-secondary bg-white hover:bg-secondary/10 font-medium px-4 py-2 text-sm flex items-center justify-center gap-1.5 transition-all duration-200';
const BTN_DISABLED =
    'rounded-full bg-slate-200 text-slate-400 font-medium px-4 py-2 text-sm cursor-not-allowed select-none';

function EmptyState({ role, data, onAction }) {
    return (
        <div className="relative overflow-hidden rounded-2xl border border-dashed border-accent bg-lightBg p-6 md:p-8 transition-all duration-200">
            <div className="pointer-events-none absolute -bottom-20 -right-10 h-52 w-52 rounded-full border-[44px] border-accent/25" />

            <div className="relative">
                <div className="relative mb-4 inline-flex items-center">
                    <BookOpen
                        size={38}
                        className="-mr-3 -rotate-6 text-secondary/40"
                        strokeWidth={1.5}
                    />
                    <div className="relative z-10 flex h-[76px] w-[76px] items-center justify-center rounded-2xl bg-secondary shadow-md">
                        <Calendar size={40} className="text-white" />
                    </div>
                </div>

                {data.badge && (
                    <div className="mb-3">
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                            {data.badge}
                        </span>
                    </div>
                )}

                <h3 className="text-xl font-medium text-primary md:text-2xl">
                    {data.title}
                </h3>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-500 md:text-base">
                    {data.description}
                </p>

                <div className="mt-5">
                    {role === 'mentee' ? (
                        <Link to="/cari-mentor" className={`${BTN_PRIMARY} inline-flex hover:scale-[1.02]`}>
                            {data.button}
                            <ArrowUpRight size={16} />
                        </Link>
                    ) : (
                        <button
                            type="button"
                            onClick={onAction}
                            className={`${BTN_OUTLINE} inline-flex`}
                        >
                            {data.button}
                            <ArrowUpRight size={16} />
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

function SessionCard({
    role,
    sesi,
    now,
    onHadir,
    onOpenLatihan,
    quizResult,
}) {
    const isMentor = role === 'mentor';
    const tgl = tanggalPendek(sesi.startAt);
    const nama = isMentor ? sesi.menteeNama : sesi.mentorNama;
    const prodi = isMentor ? sesi.menteeProdi : sesi.mentorProdi;
    const person = { name: nama, initials: inisial(nama), description: `Mahasiswa · ${prodi}` };
    const session = {
        day: tgl.day,
        month: tgl.month,
        topic: sesi.topik,
        time: rentangJamTeks(sesi.startAt, sesi.durationMin),
    };
    const isLatihan = !isMentor;
    const banner = isMentor
        ? {
            label: 'Bank Soal Sesi',
            title: `Latihan untuk sesi ${sesi.topik}`,
            description: 'Tersedia sebelum ruang dibuka dan selama sesi berlangsung.',
            button: 'Kelola Bank Soal',
        }
        : sesi.isBackend
            ? {
                label: 'Latihan Harian',
                title: 'Kuis persiapan bimbingan',
                description: 'Kerjakan soal dari Bank Soal Mentor untuk melatih pemahamanmu.',
                button: 'Kerjakan Kuis',
            }
            : {
                label: 'Latihan dari Mentor',
                title: `3 soal dari ${sesi.mentorNama}`,
                description: 'Kerjakan soal yang diberikan untuk mempersiapkan sesi ini.',
                button: 'Kerjakan Soal',
            };
    const terbuka = sesi.isBackend
        ? Boolean(sesi.meetLink) || ruangSesiTerbuka(sesi, now)
        : ruangSesiTerbuka(sesi, now);
    const berlangsung = sesi.status === 'berlangsung' || now >= sesi.startAt;
    const hadir = sesi.isBackend
        ? (isMentor ? Boolean(sesi.checkinMentorAt) : Boolean(sesi.checkinMenteeAt))
        : Boolean(sesi.hadir);
    const jadwalSesiRoute = isMentor ? '/mentor/jadwal-sesi' : '/mentee/jadwal-sesi';

    return (
        <div className="rounded-2xl border border-accent/70 bg-white p-5 shadow-sm transition-all duration-200 hover:border-accent">
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 md:gap-4">
                    <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-secondary p-2.5 text-center text-white shadow-sm">
                        <span className="text-xl font-bold leading-none">{session.day}</span>
                        <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">
                            {session.month}
                        </span>
                    </div>

                    <div className="mt-3 hidden shrink-0 rounded-full border-2 border-secondary p-0.5 sm:block">
                        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-lg font-bold text-primary">
                            {person.initials}
                        </div>
                    </div>

                    <div className="pt-1">
                        <p className="text-sm text-slate-500">Bimbingan dengan</p>
                        <p className="text-xl font-medium text-primary md:text-2xl">
                            {person.name}
                        </p>
                        <p className="mt-1 text-xs text-slate-500 md:text-sm">
                            {person.description}
                        </p>
                    </div>
                </div>

                {berlangsung ? (
                    <span className="flex shrink-0 items-center gap-1 rounded-full border border-accent bg-accent/20 px-3 py-1 text-xs font-semibold text-primary">
                        Berlangsung
                    </span>
                ) : (
                    <span className="flex shrink-0 items-center gap-1 rounded-full border border-amber-200 bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                        Dikonfirmasi
                    </span>
                )}
            </div>

            <div className="my-4 grid grid-cols-1 gap-3 md:grid-cols-[2fr_1fr]">
                <div className="flex items-start gap-2.5 rounded-xl border border-accent/50 bg-[#F8FAF9] p-3">
                    <BookOpen size={18} className="mt-0.5 shrink-0 text-secondary" />
                    <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-secondary">
                            Topik
                        </p>
                        <p className="text-xs font-semibold text-slate-700 md:text-sm">
                            {session.topic}
                        </p>
                    </div>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl border border-accent/50 bg-[#F8FAF9] p-3">
                    <Clock size={18} className="mt-0.5 shrink-0 text-secondary" />
                    <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-secondary">
                            Waktu sesi
                        </p>
                        <p className="text-xs font-semibold text-slate-700 md:text-sm">
                            {session.time}
                        </p>
                    </div>
                </div>
            </div>

            {isLatihan ? (
                <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-gradient-to-r from-amber-50 to-yellow-50 p-3.5 transition-all duration-200 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accentYellow text-amber-800">
                            <BookOpen size={20} />
                        </div>
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600">
                                {banner.label}
                            </p>
                            <p className="text-sm font-semibold text-primary">{banner.title}</p>
                            <p className="text-xs text-slate-500 md:text-sm">
                                {quizResult
                                    ? typeof quizResult.total === 'number'
                                        ? `Kuis sudah dikerjakan (${quizResult.correct}/${quizResult.total} benar · +${quizResult.xp} XP)`
                                        : `Kuis harian hari ini sudah dikerjakan (${quizResult.answered ?? 0} soal)`
                                    : banner.description}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onOpenLatihan}
                        className={`${BTN_PRIMARY} shrink-0 whitespace-nowrap`}
                    >
                        {quizResult ? 'Lihat Hasil Soal' : banner.button}
                        {quizResult ? <CheckCircle2 size={16} className="text-accentYellow" /> : <ArrowUpRight size={16} />}
                    </button>
                </div>
            ) : (
                <div className="flex flex-col gap-3 rounded-xl border border-sky-200 bg-sky-50 p-3.5 transition-all duration-200 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-white">
                            <BookOpen size={20} />
                        </div>
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                                {banner.label}
                            </p>
                            <p className="text-sm font-semibold text-primary">{banner.title}</p>
                            <p className="text-xs text-slate-500 md:text-sm">
                                {banner.description}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onOpenLatihan}
                        className={`${BTN_OUTLINE} shrink-0 whitespace-nowrap`}
                    >
                        {banner.button}
                        <ArrowUpRight size={16} />
                    </button>
                </div>
            )}

            <p className="mt-4 flex items-center gap-2 text-xs text-slate-500 md:text-sm">
                <Lock size={16} className="shrink-0" />
                {terbuka
                    ? 'Tautan Google Meet / Zoom sudah aktif. Buka Ruang Sesi untuk bergabung.'
                    : `Tautan Google Meet / Zoom aktif pada H-15 menit sebelum sesi dimulai (pukul ${jamTeks(sesi.startAt - 15 * 60 * 1000)}).`}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-3">
                {terbuka ? (
                    <>
                        <Link to={jadwalSesiRoute} className={`${BTN_PRIMARY} hover:scale-[1.02]`}>
                            Buka Ruang Sesi
                        </Link>
                        {!sesi.isBackend && (
                            hadir ? (
                                <span className="flex items-center justify-center gap-1.5 rounded-full border border-accent bg-accent/20 px-4 py-2 text-sm font-medium text-primary transition-all duration-200">
                                    <CheckCircle2 size={16} className="text-secondary" />
                                    Kehadiran Tercatat
                                </span>
                            ) : (
                                <button type="button" onClick={onHadir} className={BTN_OUTLINE}>
                                    Saya Sudah Hadir
                                    <Check size={16} />
                                </button>
                            )
                        )}
                    </>
                ) : (
                    <button type="button" disabled className={BTN_DISABLED}>
                        Ruang Sesi Belum Dibuka
                    </button>
                )}
            </div>
        </div>
    );
}

function StatCards({ stats }) {
    return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {stats.map((s) => {
                const Icon = s.icon;
                return (
                    <div
                        key={s.id}
                        className="rounded-2xl border border-accent/70 bg-white p-5 shadow-sm transition-all duration-200 hover:border-accent hover:shadow-md"
                    >
                        <div className="flex items-center gap-3">
                            <div className="rounded-xl bg-accent/20 p-2 text-secondary">
                                <Icon size={20} />
                            </div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                                {s.label}
                            </p>
                        </div>
                        <p className="mt-3 text-2xl font-extrabold text-primary">{s.value}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{s.note}</p>
                    </div>
                );
            })}
        </div>
    );
}

function JadwalHariIni({ userRole = 'mentee' }) {
    const role = userRole === 'mentor' ? 'mentor' : 'mentee';
    const isBackend = Boolean(tokenStore.get());
    const navigate = useNavigate();
    const database = useDb();
    const now = useNow(30000);
    const [toast, setToast] = useState('');
    const [quizSesi, setQuizSesi] = useState(null);
    const [serverSessions, setServerSessions] = useState(isBackend ? [] : null);
    const [serverQuiz, setServerQuiz] = useState(null);

    useEffect(() => {
        if (!isBackend) {
            setServerSessions(null);
            setServerQuiz(null);
            return undefined;
        }
        let cancelled = false;
        const load = async () => {
            try {
                const res = await listBookings(role);
                if (cancelled) return;
                const raw = Array.isArray(res?.data) ? res.data : [];
                setServerSessions(raw.map(mapApiBookingToSession));
                if (role === 'mentee') {
                    const qRes = await getDailyQuiz().catch(() => null);
                    if (!cancelled && qRes) setServerQuiz(qRes);
                }
            } catch {
            }
        };
        load();
        return () => {
            cancelled = true;
        };
    }, [isBackend, role]);

    useEffect(() => {
        if (!toast) return undefined;
        const t = setTimeout(() => setToast(''), 2400);
        return () => clearTimeout(t);
    }, [toast]);

    const todayStr = new Date(now).toDateString();
    const sesiHari = isBackend
        ? (serverSessions || [])
            .filter(
                (s) =>
                    (s.status === 'dikonfirmasi' || s.status === 'berlangsung') &&
                    new Date(s.startAt).toDateString() === todayStr
            )
            .sort((a, b) => a.startAt - b.startAt)
        : sesiHariIni(database, role, now);
    const kosong = sesiHari.length === 0;
    const allForStats = isBackend ? serverSessions || [] : sesiUntukPeran(database, role);
    const stats = hitungStatistik(allForStats, role);
    const empty = EMPTY[role];

    const handleHadir = async (id) => {
        if (!isBackend) {
            db.markAttended(id);
            setToast('Kehadiran kamu berhasil dicatat');
            return;
        }
        try {
            const res = await checkinBooking(id);
            const listRes = await listBookings(role);
            const raw = Array.isArray(listRes?.data) ? listRes.data : [];
            setServerSessions(raw.map(mapApiBookingToSession));
            setToast(res?.message || 'Kehadiran kamu berhasil dicatat di server.');
        } catch (err) {
            setToast(err?.message || 'Gagal mencatat kehadiran. Pastikan sudah masuk H-15 menit sesi.');
        }
    };

    const handleOpenLatihan = (sesi) => {
        if (role === 'mentee') {
            setQuizSesi(sesi);
        } else {
            navigate('/mentor/bank-soal');
        }
    };

    const quizId = quizSesi ? `sesi-${quizSesi.id}` : null;
    const serverQuizDone =
        isBackend && serverQuiz && serverQuiz.questions?.length === 0 && serverQuiz.answered_today > 0
            ? { xp: 0, answered: serverQuiz.answered_today }
            : null;
    const serverQuizQuestions = isBackend
        ? (serverQuiz?.questions || []).map((q) => ({
            id: q.id,
            topik: q.topic,
            text: q.question,
            options: q.options,
            xp: q.xp,
        }))
        : [];
    const hasilKuis = (id) => (isBackend ? serverQuizDone : database.gamification.quizResults[`sesi-${id}`] || null);

    const handleQuizFinish = async (res) => {
        if (isBackend) {
            const qRes = await getDailyQuiz().catch(() => null);
            if (qRes) setServerQuiz(qRes);
            setToast(`Kuis selesai! Kamu mendapat +${res.xp} XP`);
            return;
        }
        db.saveQuizResult(quizId, res);
        setToast(`Soal ${quizSesi.mentorNama} selesai! Kamu mendapat +${res.xp} XP`);
    };

    return (
        <section className="w-full">
            <h2 className="mb-3 text-lg font-bold text-primary">Jadwal Hari Ini</h2>

            <div className="relative space-y-4">
                {kosong ? (
                    <EmptyState
                        role={role}
                        data={empty}
                        onAction={() => navigate('/mentor/jadwal-sesi')}
                    />
                ) : (
                    sesiHari.map((sesi) => (
                        <SessionCard
                            key={sesi.id}
                            role={role}
                            sesi={sesi}
                            now={now}
                            onHadir={() => handleHadir(sesi.id)}
                            onOpenLatihan={() => handleOpenLatihan(sesi)}
                            quizResult={hasilKuis(sesi.id)}
                        />
                    ))
                )}

                {toast && (
                    <div
                        role="status"
                        className="fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-2 rounded-full border border-accent/70 bg-white px-4 py-2 text-xs font-semibold text-primary shadow-md transition-all duration-200"
                    >
                        <Target size={14} className="text-secondary" />
                        {toast}
                    </div>
                )}
            </div>

            <div className="mt-4">
                <StatCards stats={stats} />
            </div>

            {quizSesi && (
                <QuizModal
                    key={quizSesi.id}
                    questions={isBackend ? serverQuizQuestions : pilihSoal(quizSesi.topik)}
                    existingResult={hasilKuis(quizSesi.id)}
                    onClose={() => setQuizSesi(null)}
                    onFinish={handleQuizFinish}
                    onAnswerServer={isBackend ? answerQuiz : undefined}
                />
            )}
        </section>
    );
}

export default JadwalHariIni;
