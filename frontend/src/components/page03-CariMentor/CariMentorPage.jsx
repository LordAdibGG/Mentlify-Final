import { useState, useMemo, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
    Search,
    ChevronDown,
    Sparkles,
    BadgeCheck,
    Check,
    Star,
    Bookmark,
    ArrowLeft,
    ArrowRight,
    ArrowUpRight,
    X,
    Clock,
    Calendar,
    ShieldCheck,
    Lock,
    AlertCircle,
    SearchX,
    Code,
    Headphones,
    Palette,
    Microscope,
    Globe,
    BookOpen,
    Calculator,
    Camera,
    Rocket,
    Music,
    GraduationCap,
    User,
    Wallet,
} from 'lucide-react';

import { db, mentorById, saldoMentee, useDb } from '../../store/db.js';
import { tokenStore } from '../../api/client.js';
import { listTopics } from '../../api/profile.js';
import { getWallet } from '../../api/wallet.js';
import { searchMentors, getMentorDetail, createBooking, listSavedMentors, toggleSavedMentor } from '../../api/booking.js';

import umrah01 from '../../assets/umrah-01.png';
import umrah02 from '../../assets/umrah-02.png';
import umrah03 from '../../assets/umrah-03.png';
import umrah04 from '../../assets/umrah-04.png';
import umrah05 from '../../assets/umrah-05.png';
import umrah06 from '../../assets/umrah-06.png';
import umrah07 from '../../assets/umrah-07.png';
import umrah08 from '../../assets/umrah-08.png';
import umrah09 from '../../assets/umrah-09.png';
import umrah10 from '../../assets/umrah-10.png';
import umrah11 from '../../assets/umrah-11.png';
import umrah12 from '../../assets/umrah-12.png';

const MENTOR_AVATARS = {
    1: umrah01,
    2: umrah02,
    3: umrah03,
    4: umrah04,
    5: umrah05,
    6: umrah06,
    7: umrah07,
    8: umrah08,
    9: umrah09,
    10: umrah10,
    11: umrah11,
    12: umrah12,
};

const MENTOR_PER_HALAMAN = 6;
const KOIN_PROMO = 5;

const DAFTAR_TOPIK = ['Semua Topik', 'UI/UX', 'Product Design', 'Frontend', 'Data', 'Penelitian'];

const DAFTAR_HARI = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];

const NAMA_HARI_JS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function hitungHariTanggal() {
    const hasil = {};
    const mulai = new Date();
    mulai.setHours(0, 0, 0, 0);
    for (let i = 1; i <= 7; i += 1) {
        const d = new Date(mulai);
        d.setDate(mulai.getDate() + i);
        const nama = NAMA_HARI_JS[d.getDay()];
        hasil[nama] = {
            singkat: nama.slice(0, 3),
            tanggal: `${d.getDate()} ${BULAN_PENDEK[d.getMonth()]}`,
            date: d,
        };
    }
    return hasil;
}
const HARI_TANGGAL = hitungHariTanggal();

const OPSI_URUTAN = [
    { id: 'kecocokan', label: 'Skor Kecocokan Tertinggi' },
    { id: 'rating', label: 'Rating Tertinggi' },
    { id: 'tarif', label: 'Tarif Terendah' },
];

const DAFTAR_MENTOR = [
    {
        id: 1,
        nama: 'David Bowie',
        profesi: 'Product Designer',
        subjudul: 'Product Designer · Mobile App Designer',
        kategori: 'Product Design',
        match: 98,
        rating: 5.0,
        ulasan: 42,
        tarif: 20,
        pro: true,
        bio: 'Design Partner for Startup Founders. Saya membantu mengubah ide kompleks menjadi produk digital yang intuitif, dengan pengalaman lebih dari 5 tahun.',
        keahlian: ['Adobe Photoshop', 'Figma', 'UX Research'],
        hari: ['Senin', 'Selasa', 'Kamis'],
        jam: ['14:00 - 15:00', '19:00 - 20:00'],
        ikon: Code,
        warna: '#0F766E',
        banner: 'terang',
    },
    {
        id: 2,
        nama: 'Kelly Victor',
        profesi: 'UI/UX Designer',
        subjudul: 'UI/UX Designer · Design System Specialist',
        kategori: 'UI/UX',
        match: 96,
        rating: 4.9,
        ulasan: 31,
        tarif: 15,
        pro: true,
        bio: 'Desainer antarmuka yang fokus pada design system dan aksesibilitas. Senang membimbing mahasiswa membangun portofolio UI/UX yang rapi.',
        keahlian: ['Figma', 'Design System', 'Prototyping'],
        hari: ['Senin', 'Rabu', 'Jumat'],
        jam: ['10:00 - 11:00', '16:00 - 17:00'],
        ikon: User,
        warna: '#FF6B5B',
        banner: 'gelap',
    },
    {
        id: 3,
        nama: 'Raka Pradipta',
        profesi: 'Frontend Developer',
        subjudul: 'Frontend Developer · React Specialist',
        kategori: 'Frontend',
        match: 91,
        rating: 4.8,
        ulasan: 18,
        tarif: 20,
        pro: false,
        bio: 'Frontend developer dengan pengalaman membangun aplikasi web skala produksi. Siap membantu dari dasar HTML/CSS sampai React dan Tailwind.',
        keahlian: ['React', 'Tailwind CSS', 'JavaScript'],
        hari: ['Selasa', 'Kamis', 'Sabtu'],
        jam: ['13:00 - 14:00', '20:00 - 21:00'],
        ikon: Music,
        warna: '#BE123C',
        banner: 'terang',
    },
    {
        id: 4,
        nama: 'Alya Maharani',
        profesi: 'UX Researcher',
        subjudul: 'UX Researcher · Usability Testing',
        kategori: 'UI/UX',
        match: 88,
        rating: 5.0,
        ulasan: 0,
        tarif: 15,
        pro: false,
        bio: 'Peneliti UX yang terbiasa merancang wawancara pengguna dan usability testing. Cocok untuk tugas akhir yang butuh riset berbasis pengguna.',
        keahlian: ['User Interview', 'Usability Testing', 'Survey'],
        hari: ['Rabu', 'Kamis'],
        jam: ['09:00 - 10:00', '15:00 - 16:00'],
        ikon: Microscope,
        warna: '#F97316',
        banner: 'terang',
    },
    {
        id: 5,
        nama: 'Naufal Ardi',
        profesi: 'Data Analyst',
        subjudul: 'Data Analyst · Business Intelligence',
        kategori: 'Data',
        match: 84,
        rating: 4.9,
        ulasan: 27,
        tarif: 25,
        pro: true,
        bio: 'Data analyst yang gemar bercerita lewat data. Membimbing analisis data dengan Python, SQL, dan dashboard yang mudah dipahami.',
        keahlian: ['Python', 'SQL', 'Power BI'],
        hari: ['Senin', 'Selasa', 'Jumat'],
        jam: ['11:00 - 12:00', '19:00 - 20:00'],
        ikon: Calculator,
        warna: '#EC4899',
        banner: 'gelap',
    },
    {
        id: 6,
        nama: 'Amira Zahra',
        profesi: 'Academic Writer',
        subjudul: 'Academic Writer · Penulisan Ilmiah',
        kategori: 'Penelitian',
        match: 81,
        rating: 5.0,
        ulasan: 0,
        tarif: 30,
        pro: false,
        bio: 'Membantu menyusun proposal, skripsi, dan artikel ilmiah dengan struktur argumen yang kuat serta sitasi yang konsisten.',
        keahlian: ['Penulisan Ilmiah', 'Sitasi', 'Proposal Skripsi'],
        hari: ['Rabu', 'Sabtu', 'Minggu'],
        jam: ['10:00 - 11:00', '14:00 - 15:00'],
        ikon: BookOpen,
        warna: '#5EEAD4',
        banner: 'gelap',
    },
    {
        id: 7,
        nama: 'Dimas Prakoso',
        profesi: 'Frontend Engineer',
        subjudul: 'Frontend Engineer · Web Performance',
        kategori: 'Frontend',
        match: 79,
        rating: 4.7,
        ulasan: 22,
        tarif: 20,
        pro: false,
        bio: 'Fokus pada performa web dan arsitektur komponen. Senang mengulas kode mentee dan memberi saran yang bisa langsung diterapkan.',
        keahlian: ['React', 'Vite', 'Web Performance'],
        hari: ['Rabu', 'Jumat'],
        jam: ['16:00 - 17:00', '20:00 - 21:00'],
        ikon: Rocket,
        warna: '#A78BFA',
        banner: 'terang',
    },
    {
        id: 8,
        nama: 'Citra Lestari',
        profesi: 'Product Manager',
        subjudul: 'Product Manager · Product Discovery',
        kategori: 'Product Design',
        match: 77,
        rating: 4.8,
        ulasan: 14,
        tarif: 25,
        pro: true,
        bio: 'Product manager yang membantu mahasiswa memvalidasi ide, menyusun roadmap, dan menentukan prioritas fitur secara terukur.',
        keahlian: ['Product Discovery', 'Roadmapping', 'Prioritisasi'],
        hari: ['Senin', 'Kamis'],
        jam: ['13:00 - 14:00', '18:00 - 19:00'],
        ikon: GraduationCap,
        warna: '#E6177A',
        banner: 'gelap',
    },
    {
        id: 9,
        nama: 'Fajar Nugroho',
        profesi: 'Data Scientist',
        subjudul: 'Data Scientist · Machine Learning',
        kategori: 'Data',
        match: 75,
        rating: 4.9,
        ulasan: 36,
        tarif: 30,
        pro: true,
        bio: 'Data scientist dengan latar belakang statistika. Membimbing dari eksplorasi data sampai membangun model prediksi sederhana.',
        keahlian: ['Machine Learning', 'Python', 'Statistika'],
        hari: ['Selasa', 'Jumat', 'Minggu'],
        jam: ['09:00 - 10:00', '19:00 - 20:00'],
        ikon: Globe,
        warna: '#FACC15',
        banner: 'terang',
    },
    {
        id: 10,
        nama: 'Salsa Maharani',
        profesi: 'Research Assistant',
        subjudul: 'Research Assistant · Metode Kuantitatif',
        kategori: 'Penelitian',
        match: 72,
        rating: 4.6,
        ulasan: 9,
        tarif: 15,
        pro: false,
        bio: 'Asisten peneliti yang berpengalaman dengan survei dan analisis kuantitatif. Cocok untuk kamu yang baru mulai menyusun penelitian.',
        keahlian: ['Metode Kuantitatif', 'SPSS', 'Desain Survei'],
        hari: ['Senin', 'Rabu'],
        jam: ['10:00 - 11:00', '15:00 - 16:00'],
        ikon: Microscope,
        warna: '#F97316',
        banner: 'gelap',
    },
    {
        id: 11,
        nama: 'Bima Saputra',
        profesi: 'Interaction Designer',
        subjudul: 'Interaction Designer · Motion & Microinteraction',
        kategori: 'UI/UX',
        match: 70,
        rating: 4.7,
        ulasan: 12,
        tarif: 20,
        pro: false,
        bio: 'Interaction designer yang suka merancang alur dan animasi mikro agar produk terasa hidup namun tetap mudah digunakan.',
        keahlian: ['Interaction Design', 'Figma', 'Motion'],
        hari: ['Kamis', 'Sabtu'],
        jam: ['14:00 - 15:00', '20:00 - 21:00'],
        ikon: Palette,
        warna: '#EC4899',
        banner: 'terang',
    },
    {
        id: 12,
        nama: 'Laras Wulandari',
        profesi: 'Design Strategist',
        subjudul: 'Design Strategist · Branding Produk Digital',
        kategori: 'Product Design',
        match: 68,
        rating: 5.0,
        ulasan: 0,
        tarif: 20,
        pro: false,
        bio: 'Membantu mahasiswa merumuskan identitas dan strategi desain produk, dari riset kompetitor sampai penyusunan panduan merek.',
        keahlian: ['Branding', 'Riset Kompetitor', 'Design Thinking'],
        hari: ['Selasa', 'Jumat'],
        jam: ['11:00 - 12:00', '17:00 - 18:00'],
        ikon: Camera,
        warna: '#22D3EE',
        banner: 'gelap',
    },
    {
        id: 13,
        nama: 'Rizky Hidayat',
        profesi: 'Web Developer',
        subjudul: 'Web Developer · Fullstack JavaScript',
        kategori: 'Frontend',
        match: 66,
        rating: 4.5,
        ulasan: 7,
        tarif: 15,
        pro: false,
        bio: 'Web developer fullstack yang sabar membimbing pemula memahami alur kerja frontend, API, dan deployment sederhana.',
        keahlian: ['JavaScript', 'Node.js', 'REST API'],
        hari: ['Senin', 'Selasa', 'Minggu'],
        jam: ['09:00 - 10:00', '13:00 - 14:00'],
        ikon: Code,
        warna: '#0F766E',
        banner: 'terang',
    },
    {
        id: 14,
        nama: 'Tania Putri',
        profesi: 'Statistik Terapan',
        subjudul: 'Statistik Terapan · Visualisasi Data',
        kategori: 'Data',
        match: 63,
        rating: 4.8,
        ulasan: 19,
        tarif: 25,
        pro: false,
        bio: 'Membantu memilih uji statistik yang tepat dan menyajikan hasilnya lewat visualisasi yang jujur dan mudah dibaca.',
        keahlian: ['Statistika', 'R', 'Visualisasi Data'],
        hari: ['Rabu', 'Kamis', 'Jumat'],
        jam: ['10:00 - 11:00', '16:00 - 17:00'],
        ikon: Calculator,
        warna: '#1D4ED8',
        banner: 'gelap',
    },
    {
        id: 15,
        nama: 'Yoga Pratama',
        profesi: 'Metodologi Penelitian',
        subjudul: 'Dosen Muda · Metodologi Penelitian',
        kategori: 'Penelitian',
        match: 60,
        rating: 4.7,
        ulasan: 11,
        tarif: 20,
        pro: true,
        bio: 'Dosen muda yang berpengalaman membimbing skripsi. Membantu merumuskan masalah, kerangka teori, dan desain penelitian yang layak.',
        keahlian: ['Metodologi Penelitian', 'Kerangka Teori', 'Bimbingan Skripsi'],
        hari: ['Selasa', 'Sabtu'],
        jam: ['13:00 - 14:00', '19:00 - 20:00'],
        ikon: GraduationCap,
        warna: '#84CC16',
        banner: 'terang',
    },
];

function AvatarMentor({ mentor, ukuran = 'w-[88px] h-[88px]', lencana = true }) {
    const avatarSrc = mentor.avatar || MENTOR_AVATARS[mentor.id] || umrah01;
    return (
        <div className="relative shrink-0">
            <div
                className={`${ukuran} rounded-full border-4 border-white overflow-hidden shadow-md bg-white`}
            >
                <img
                    src={avatarSrc}
                    alt={mentor.nama}
                    className="w-full h-full object-cover"
                />
            </div>
            {lencana && (
                <span className="absolute bottom-0 right-0 rounded-full bg-secondary text-white w-5 h-5 flex items-center justify-center border-2 border-white shadow-sm">
                    <Check size={10} strokeWidth={3} />
                </span>
            )}
        </div>
    );
}

const AVATAR_POOL = [
    umrah01, umrah02, umrah03, umrah04, umrah05, umrah06,
    umrah07, umrah08, umrah09, umrah10, umrah11, umrah12,
];

function resolveAvatarImg(avatarId, fallbackId = 1) {
    if (typeof avatarId === 'string') {
        const match = avatarId.match(/(\d+)/);
        if (match) {
            const idx = (Number(match[1]) - 1 + AVATAR_POOL.length) % AVATAR_POOL.length;
            return AVATAR_POOL[idx >= 0 ? idx : 0];
        }
    }
    const idx = ((Number(fallbackId) || 1) - 1) % AVATAR_POOL.length;
    return AVATAR_POOL[idx >= 0 ? idx : 0];
}

function mapApiMentorToUi(m) {
    const topics = Array.isArray(m.topics) ? m.topics : [];
    const slots = Array.isArray(m.slots) ? m.slots : [];
    const days = (Array.isArray(m.days) ? m.days : [])
        .map((d) => DAFTAR_HARI[Number(d) - 1])
        .filter(Boolean);
    const jamList = Array.from(
        new Set(
            slots
                .map((s) => `${String(s.start_time || '').slice(0, 5)} - ${String(s.end_time || '').slice(0, 5)}`)
                .filter((x) => x.length >= 11)
        )
    );
    const prodiLabel = m.prodi || (m.mentor_type === 'pro' ? 'Mentor Profesional' : 'Mentor Kampus');
    const topicNames = topics.map((t) => t.name).filter(Boolean);
    return {
        id: m.id,
        nama: m.name || 'Mentor',
        profesi: prodiLabel,
        subjudul: topicNames.length > 0 ? `${prodiLabel} · ${topicNames.slice(0, 2).join(', ')}` : prodiLabel,
        kategori: topics[0]?.category || topics[0]?.name || 'Umum',
        topics,
        match: Number(m.match ?? 80),
        rating: Number(m.rating_avg ?? 5.0),
        ulasan: Number(m.rating_count ?? 0),
        tarif: Number(m.rate_per_session ?? 15),
        pro: m.mentor_type === 'pro',
        bio: m.bio || 'Mentor terverifikasi siap membimbing sesi 1-on-1.',
        keahlian: topicNames.length > 0 ? topicNames : ['Bimbingan Umum'],
        badges: Array.isArray(m.badges) ? m.badges : [],
        hari: days,
        jam: jamList,
        nextSlots: Array.isArray(m.next_slots) ? m.next_slots : [],
        avatar: resolveAvatarImg(m.avatar_id, m.id),
        banner: Number(m.id) % 2 === 0 ? 'gelap' : 'terang',
    };
}

function teksUlasan(mentor) {
    return mentor.ulasan > 0 ? `${mentor.ulasan} Ulasan` : 'Mentor Baru';
}

function labelHari(hari) {
    const info = HARI_TANGGAL[hari];
    return `${info.singkat}, ${info.tanggal}`;
}

function BannerPencarian({ kataKunci, onKataKunci, hari, onHari, urutan, onUrutan }) {
    const kelasSelect =
        'appearance-none rounded-full bg-white text-primary text-sm font-bold pl-5 pr-10 py-3 focus:outline-none focus:ring-2 focus:ring-accent cursor-pointer transition-all duration-200 hover:brightness-95';

    return (
        <div className="relative bg-secondary text-white rounded-3xl px-8 py-8 overflow-hidden shadow-sm">
            <div className="absolute -top-32 left-1/3 w-80 h-80 rounded-full border-[48px] border-white/10 pointer-events-none" />

            <div className="relative flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
                <div className="max-w-md">
                    <h1 className="text-4xl font-light leading-tight">Temukan Mentor Terbaikmu</h1>
                    <p className="text-sm md:text-base mt-3 text-white/90 leading-relaxed">
                        Rekomendasi berdasarkan topik, ketersediaan, dan performa mentor.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    <div className="relative">
                        <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-primary" />
                        <input
                            type="text"
                            value={kataKunci}
                            onChange={(e) => onKataKunci(e.target.value)}
                            placeholder="Cari mentor atau topik..."
                            aria-label="Cari mentor atau topik"
                            className="w-full sm:w-64 rounded-full bg-white text-sm text-slate-700 placeholder:text-slate-400 pl-11 pr-4 py-3 focus:outline-none focus:ring-2 focus:ring-accent transition-all duration-200"
                        />
                    </div>

                    <div className="relative">
                        <select
                            value={hari}
                            onChange={(e) => onHari(e.target.value)}
                            aria-label="Filter hari"
                            className={kelasSelect}
                        >
                            <option value="semua">Semua Hari</option>
                            {DAFTAR_HARI.map((h) => (
                                <option key={h} value={h}>
                                    {h}
                                </option>
                            ))}
                        </select>
                        <ChevronDown size={14} className="absolute right-4 top-1/2 -translate-y-1/2 text-primary pointer-events-none" />
                    </div>

                    <div className="relative">
                        <select
                            value={urutan}
                            onChange={(e) => onUrutan(e.target.value)}
                            aria-label="Urutkan mentor"
                            className={kelasSelect}
                        >
                            {OPSI_URUTAN.map((o) => (
                                <option key={o.id} value={o.id}>
                                    {o.label}
                                </option>
                            ))}
                        </select>
                        <ChevronDown size={14} className="absolute right-4 top-1/2 -translate-y-1/2 text-primary pointer-events-none" />
                    </div>
                </div>
            </div>
        </div>
    );
}

function FilterTopik({ topikAktif, onPilih, topikList = DAFTAR_TOPIK }) {
    return (
        <div className="flex flex-wrap items-center gap-2">
            {topikList.map((topik) => (
                <button
                    key={topik}
                    type="button"
                    onClick={() => onPilih(topik)}
                    className={
                        topikAktif === topik
                            ? 'rounded-full bg-secondary text-white font-medium px-4 py-1.5 text-sm shadow-sm transition-all duration-200 hover:brightness-110'
                            : 'rounded-full border border-accent bg-white text-secondary hover:bg-slate-50 font-medium px-4 py-1.5 text-sm transition-all duration-200'
                    }
                >
                    {topik}
                </button>
            ))}
        </div>
    );
}

function KartuMentor({ mentor, tersimpan, saldoUtama, onSimpan, onLihatDetail, indeks = 0 }) {
    const gelap = mentor.banner === 'gelap';

    return (
        <article
            style={{ '--i': Math.min(indeks, 8) }}
            className="rise-in card-lift bg-white rounded-2xl border border-accent/70 shadow-sm overflow-hidden hover:border-accent hover:shadow-md"
        >
            <div
                className={`relative h-36 bg-gradient-to-br ${gelap ? 'from-secondary to-primary' : 'from-secondary to-accent'
                    }`}
            >
                <div className="absolute -top-16 right-6 w-44 h-44 rounded-full border-[28px] border-white/10 pointer-events-none" />
                <span className="absolute top-3.5 left-3.5 rounded-full bg-lightBg text-primary px-3 py-1 text-xs font-bold flex items-center gap-1">
                    <Sparkles size={12} className="text-secondary" />
                    {mentor.match}% Match
                </span>
            </div>

            <div className="px-5 -mt-11">
                <AvatarMentor mentor={mentor} />
            </div>

            <div className="px-5 pt-3 pb-4">
                <h3 className="text-xl font-extrabold text-primary flex items-center gap-1.5">
                    {mentor.nama}
                    <BadgeCheck size={18} className="text-secondary shrink-0" />
                </h3>
                <p className="text-sm text-slate-500 mt-1">{mentor.profesi}</p>
                {Array.isArray(mentor.badges) && mentor.badges.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {mentor.badges.slice(0, 2).map((b) => (
                            <span
                                key={b.code}
                                title={b.description}
                                className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800"
                            >
                                <Sparkles size={11} /> {b.name}
                            </span>
                        ))}
                    </div>
                )}
            </div>

            <div className="grid grid-cols-3 divide-x divide-slate-100 border-y border-slate-100">
                <div className="py-3 text-center">
                    <p className="text-sm font-bold text-primary">{mentor.match}%</p>
                    <p className="text-xs text-slate-500 mt-0.5">Kecocokan</p>
                </div>
                <div className="py-3 text-center">
                    <p className="text-sm font-bold text-primary flex items-center justify-center gap-1">
                        <Star size={13} className="text-[#F9C74F]" fill="currentColor" />
                        {mentor.rating.toFixed(1)}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">{teksUlasan(mentor)}</p>
                </div>
                <div className="py-3 text-center">
                    <p className="text-sm font-bold text-primary">{mentor.tarif} Koin</p>
                    <p className="text-[10px] font-semibold mt-0.5">
                        {saldoUtama !== undefined && saldoUtama < mentor.tarif ? (
                            <span className="text-red-500 bg-red-50 px-2 py-0.5 rounded-full border border-red-200">Kurang</span>
                        ) : (
                            <span className="text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">Cukup</span>
                        )}
                    </p>
                </div>
            </div>

            <div className="p-4 flex items-center gap-2.5">
                <button
                    type="button"
                    onClick={() => onLihatDetail(mentor.id)}
                    className="flex-1 rounded-full bg-secondary hover:brightness-110 text-white font-medium px-4 py-2.5 text-sm flex items-center justify-center gap-2 transition-all duration-200 shadow-sm"
                >
                    Lihat Detail &amp; Pesan
                </button>
                <button
                    type="button"
                    onClick={() => onSimpan(mentor.id)}
                    aria-pressed={tersimpan}
                    aria-label={tersimpan ? `Hapus ${mentor.nama} dari simpanan` : `Simpan ${mentor.nama}`}
                    className={`rounded-full w-10 h-10 flex items-center justify-center shrink-0 transition-all duration-200 ${tersimpan
                            ? 'bg-secondary text-white hover:brightness-110'
                            : 'bg-lightBg text-primary hover:bg-secondary/10'
                        }`}
                >
                    <Bookmark size={16} fill={tersimpan ? 'currentColor' : 'none'} />
                </button>
            </div>
        </article>
    );
}

function GridMentor({ daftar, simpanan, saldoUtama, onSimpan, onLihatDetail, onResetFilter }) {
    if (daftar.length === 0) {
        return (
            <div className="bg-white rounded-2xl border border-accent/70 shadow-sm p-10 flex flex-col items-center text-center transition-all duration-200">
                <div className="bg-lightBg rounded-xl p-3 text-secondary">
                    <SearchX size={24} />
                </div>
                <h3 className="text-lg font-extrabold text-primary mt-4">Mentor tidak ditemukan</h3>
                <p className="text-sm text-slate-500 mt-1 max-w-sm">
                    Coba ubah kata kunci, topik, atau hari yang kamu pilih untuk melihat lebih banyak mentor.
                </p>
                <button
                    type="button"
                    onClick={onResetFilter}
                    className="mt-5 rounded-full border border-secondary text-secondary bg-white hover:bg-secondary/10 font-medium px-4 py-2 text-sm transition-all duration-200"
                >
                    Reset Filter
                </button>
            </div>
        );
    }

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {daftar.map((mentor, indeks) => (
                <KartuMentor
                    key={mentor.id}
                    indeks={indeks}
                    mentor={mentor}
                    tersimpan={simpanan.includes(mentor.id)}
                    saldoUtama={saldoUtama}
                    onSimpan={onSimpan}
                    onLihatDetail={onLihatDetail}
                />
            ))}
        </div>
    );
}

function Paginasi({ halaman, totalHalaman, onUbah }) {
    if (totalHalaman <= 1) return null;

    const nomor = Array.from({ length: totalHalaman }, (_, i) => i + 1);
    const kelasAktif = 'rounded-full bg-secondary text-white font-bold w-8 h-8 text-sm shadow-sm transition-all duration-200';
    const kelasNonAktif =
        'rounded-full border border-accent bg-white text-secondary hover:bg-slate-50 font-bold w-8 h-8 text-sm transition-all duration-200';
    const kelasNavAktif =
        'rounded-full border border-secondary text-secondary bg-white hover:bg-secondary/10 font-medium px-4 py-1.5 text-sm flex items-center justify-center gap-1.5 transition-all duration-200';
    const kelasNavMati =
        'rounded-full bg-slate-200 text-slate-400 font-medium px-4 py-1.5 text-sm flex items-center justify-center gap-1.5 cursor-not-allowed select-none';

    return (
        <nav className="flex items-center justify-center gap-2 pt-2" aria-label="Paginasi mentor">
            <button
                type="button"
                disabled={halaman === 1}
                onClick={() => onUbah(halaman - 1)}
                className={halaman === 1 ? kelasNavMati : kelasNavAktif}
            >
                <ArrowLeft size={14} />
                Sebelumnya
            </button>

            {nomor.map((n) => (
                <button
                    key={n}
                    type="button"
                    onClick={() => onUbah(n)}
                    aria-current={n === halaman ? 'page' : undefined}
                    className={n === halaman ? kelasAktif : kelasNonAktif}
                >
                    {n}
                </button>
            ))}

            <button
                type="button"
                disabled={halaman === totalHalaman}
                onClick={() => onUbah(halaman + 1)}
                className={halaman === totalHalaman ? kelasNavMati : kelasNavAktif}
            >
                Selanjutnya
                <ArrowRight size={14} />
            </button>
        </nav>
    );
}

function ModalDetailMentor({
    mentor,
    hariFilter,
    saldoUtama: saldoLive,
    saldoPromo: saldoPromoLive = KOIN_PROMO,
    initialSukses = false,
    isBackend = false,
    onBooked,
    onTutup,
}) {
    const saldoUtama = saldoLive;
    const saldoPromo = saldoPromoLive;
    const [selectedTopicId, setSelectedTopicId] = useState(mentor.topics?.[0]?.id ?? null);
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');

    const realSlotGroups = useMemo(() => {
        if (!isBackend || !Array.isArray(mentor.nextSlots) || mentor.nextSlots.length === 0) {
            return [];
        }
        const byDate = new Map();
        mentor.nextSlots.forEach((iso) => {
            const dt = new Date(iso);
            if (Number.isNaN(dt.getTime())) return;
            const y = dt.getFullYear();
            const m = String(dt.getMonth() + 1).padStart(2, '0');
            const d = String(dt.getDate()).padStart(2, '0');
            const dateKey = `${y}-${m}-${d}`;
            const dayName = NAMA_HARI_JS[dt.getDay()];
            const dateLabel = `${dt.getDate()} ${BULAN_PENDEK[dt.getMonth()]}`;
            const startHm = `${String(dt.getHours()).padStart(2, '0')}:00`;
            const endHm = `${String((dt.getHours() + 1) % 24).padStart(2, '0')}:00`;
            if (!byDate.has(dateKey)) {
                byDate.set(dateKey, {
                    key: dateKey,
                    dayName,
                    label: `${dayName.slice(0, 3)}, ${dateLabel}`,
                    times: [],
                });
            }
            byDate.get(dateKey).times.push({
                label: `${startHm} - ${endHm}`,
                iso,
            });
        });
        return Array.from(byDate.values());
    }, [isBackend, mentor.nextSlots]);

    const hariAwal = useMemo(() => {
        if (isBackend) {
            if (realSlotGroups.length === 0) return '';
            const matched = hariFilter !== 'semua'
                ? realSlotGroups.find((g) => g.dayName === hariFilter)
                : null;
            return (matched || realSlotGroups[0]).key;
        }
        return hariFilter !== 'semua' && mentor.hari.includes(hariFilter) ? hariFilter : mentor.hari[0];
    }, [isBackend, realSlotGroups, hariFilter, mentor.hari]);

    const [hariTerpilih, setHariTerpilih] = useState(hariAwal);
    const [jamTerpilih, setJamTerpilih] = useState(() => {
        if (isBackend) {
            const grp = realSlotGroups.find((g) => g.key === hariAwal) || realSlotGroups[0];
            return grp?.times?.[0]?.iso || '';
        }
        return mentor.jam[0] || '';
    });
    const [pakaiPromo, setPakaiPromo] = useState(true);
    const [sukses, setSukses] = useState(initialSukses);

    useEffect(() => {
        if (!isBackend) return;
        if (realSlotGroups.length === 0) {
            setHariTerpilih('');
            setJamTerpilih('');
            return;
        }
        const grp = realSlotGroups.find((g) => g.key === hariTerpilih) || realSlotGroups[0];
        setHariTerpilih(grp.key);
        if (!grp.times.some((t) => t.iso === jamTerpilih)) {
            setJamTerpilih(grp.times[0]?.iso || '');
        }
    }, [isBackend, realSlotGroups, hariTerpilih, jamTerpilih]);

    useEffect(() => {
        setSelectedTopicId(mentor.topics?.[0]?.id ?? null);
    }, [mentor.id, mentor.topics]);

    useEffect(() => {
        const tekanTombol = (e) => {
            if (e.key === 'Escape') onTutup();
        };
        window.addEventListener('keydown', tekanTombol);
        return () => window.removeEventListener('keydown', tekanTombol);
    }, [onTutup]);

    const tarif = mentor.tarif;
    const totalSaldo = isBackend ? saldoUtama + saldoPromo : saldoUtama;
    const potonganPromo = isBackend
        ? Math.min(saldoPromo, tarif)
        : pakaiPromo ? Math.min(saldoPromo, tarif) : 0;
    const saldoTerpotong = Math.max(0, tarif - potonganPromo);
    const totalEscrow = tarif;
    const saldoCukup = isBackend ? totalSaldo >= tarif : saldoUtama >= saldoTerpotong;

    const activeBackendGroup = isBackend
        ? realSlotGroups.find((g) => g.key === hariTerpilih) || realSlotGroups[0]
        : null;

    const pilihHari = (h) => {
        setHariTerpilih(h);
        setSukses(false);
        setErrorMsg('');
        if (isBackend) {
            const grp = realSlotGroups.find((g) => g.key === h);
            if (grp?.times?.[0]) setJamTerpilih(grp.times[0].iso);
        }
    };
    const pilihJam = (j) => {
        setJamTerpilih(j);
        setSukses(false);
        setErrorMsg('');
    };
    const ubahPromo = () => {
        if (isBackend) return;
        setPakaiPromo((p) => !p);
        setSukses(false);
    };

    const ajukan = async () => {
        if (!saldoCukup || submitting) return;
        setErrorMsg('');

        if (isBackend) {
            if (!jamTerpilih) {
                setErrorMsg('Pilih jadwal sesi yang tersedia terlebih dahulu.');
                return;
            }
            setSubmitting(true);
            try {
                await createBooking({
                    mentor_id: mentor.id,
                    start_at: jamTerpilih,
                    topic_id: selectedTopicId ?? undefined,
                });
                setSukses(true);
                if (onBooked) onBooked();
            } catch (err) {
                setErrorMsg(err?.message || 'Gagal mengajukan bimbingan.');
            } finally {
                setSubmitting(false);
            }
            return;
        }

        const info = HARI_TANGGAL[hariTerpilih];
        const [jamMulai] = jamTerpilih.split(' - ');
        const [jam, menit] = jamMulai.split(':').map(Number);
        const mulai = new Date(info.date);
        mulai.setHours(jam, menit, 0, 0);
        db.bookSession({
            mentorId: mentor.id,
            topik: mentor.keahlian[0] ? `${mentor.keahlian[0]} · ${mentor.kategori}` : mentor.kategori,
            startAt: mulai.getTime(),
            durationMin: 60,
            harga: tarif,
        });
        setSukses(true);
    };

    const kelasPillAktif =
        'rounded-full bg-secondary text-white font-bold px-4 py-1.5 text-sm shadow-sm transition-all duration-200 hover:brightness-110';
    const kelasPillNonAktif =
        'rounded-full border border-accent bg-white text-secondary hover:bg-slate-50 font-bold px-4 py-1.5 text-sm transition-all duration-200';

    return (
        <div
            className="fixed inset-0 z-50 overflow-y-auto bg-primary/60 p-4"
            onClick={onTutup}
            role="presentation"
        >
            <div className="min-h-full flex items-center justify-center py-6">
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="judul-modal-mentor"
                    onClick={(e) => e.stopPropagation()}
                    className="relative bg-white rounded-3xl border border-accent/70 shadow-md w-full max-w-4xl overflow-hidden"
                >
                    <div className="relative bg-gradient-to-br from-secondary to-accent px-8 py-7 overflow-hidden">
                        <div className="absolute -top-24 right-24 w-60 h-60 rounded-full border-[32px] border-white/10 pointer-events-none" />
                        <button
                            type="button"
                            onClick={onTutup}
                            aria-label="Tutup"
                            className="absolute top-5 right-5 z-10 shrink-0 rounded-full w-9 h-9 flex items-center justify-center bg-white/80 hover:bg-white hover:rotate-90 hover:scale-105 active:scale-95 text-primary shadow-sm transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        >
                            <X size={16} />
                        </button>

                        <div className="relative flex items-center gap-5">
                            <AvatarMentor mentor={mentor} ukuran="w-[104px] h-[104px]" ukuranIkon={48} />
                            <div className="min-w-0 pr-10">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h2 id="judul-modal-mentor" className="text-3xl font-extrabold text-primary">
                                        {mentor.nama}
                                    </h2>
                                    <BadgeCheck size={20} className="text-secondary shrink-0" />
                                    {mentor.pro && (
                                        <span className="rounded-full bg-primary text-white px-2.5 py-0.5 text-[11px] font-bold">PRO</span>
                                    )}
                                </div>
                                <p className="text-sm md:text-base text-primary/80 mt-1.5">{mentor.subjudul}</p>
                                <span className="inline-block rounded-full bg-white/60 text-secondary px-3 py-1 text-xs font-bold mt-3">
                                    {mentor.match}% cocok untukmu
                                </span>
                                {Array.isArray(mentor.badges) && mentor.badges.length > 0 && (
                                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                                        {mentor.badges.map((b) => (
                                            <span
                                                key={b.code}
                                                title={b.description}
                                                className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-bold text-primary shadow-sm"
                                            >
                                                <Sparkles size={11} className="text-secondary" />
                                                {b.name}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2">
                        <div className="p-8 md:border-r border-slate-100">
                            <p className="text-sm md:text-base text-slate-600 leading-relaxed">{mentor.bio}</p>

                            <div className="mt-5 bg-lightBg rounded-xl py-4 grid grid-cols-3 divide-x divide-accent/50">
                                <div className="text-center px-2">
                                    <p className="text-base font-bold text-primary flex items-center justify-center gap-1">
                                        <Star size={14} className="text-[#F9C74F]" fill="currentColor" />
                                        {mentor.rating.toFixed(1)}
                                    </p>
                                    <p className="text-xs text-slate-500 mt-0.5">{mentor.ulasan > 0 ? `${mentor.ulasan} ulasan` : 'mentor baru'}</p>
                                </div>
                                <div className="text-center px-2">
                                    <p className="text-base font-bold text-primary">{mentor.tarif} Koin</p>
                                    <p className="text-xs text-slate-500 mt-0.5">per sesi</p>
                                </div>
                                <div className="text-center px-2">
                                    <p className="text-base font-bold text-primary">60 Menit</p>
                                    <p className="text-xs text-slate-500 mt-0.5">durasi</p>
                                </div>
                            </div>

                            <div className="mt-6 flex items-center gap-3">
                                <div className="bg-lightBg rounded-xl p-2.5 text-secondary">
                                    <Sparkles size={18} />
                                </div>
                                <div>
                                    <p className="text-[11px] font-bold text-secondary tracking-widest uppercase">Keahlian</p>
                                    <h3 className="text-lg font-light text-primary leading-tight">Skills &amp; Topik Bimbingan</h3>
                                </div>
                            </div>

                            <div className="flex flex-wrap gap-2 mt-4">
                                {mentor.keahlian.map((skill) => (
                                    <span
                                        key={skill}
                                        className="rounded-full bg-lightBg text-primary font-semibold px-3.5 py-1.5 text-sm"
                                    >
                                        {skill}
                                    </span>
                                ))}
                            </div>
                        </div>

                        <div className="p-8">
                            <div className="flex items-center gap-3">
                                <div className="bg-lightBg rounded-xl p-2.5 text-secondary">
                                    <Calendar size={18} />
                                </div>
                                <div>
                                    <p className="text-[11px] font-bold text-secondary tracking-widest uppercase">Booking</p>
                                    <h3 className="text-lg font-light text-primary leading-tight">Pilih Jadwal Bimbingan</h3>
                                    <p className="text-xs text-slate-500 mt-0.5">Durasi sesi 60 menit</p>
                                </div>
                            </div>

                            {isBackend && Array.isArray(mentor.topics) && mentor.topics.length > 0 && (
                                <div className="flex flex-wrap gap-2 mt-4">
                                    {mentor.topics.map((t) => (
                                        <button
                                            key={t.id}
                                            type="button"
                                            onClick={() => setSelectedTopicId(t.id)}
                                            className={selectedTopicId === t.id ? kelasPillAktif : kelasPillNonAktif}
                                        >
                                            {t.name}
                                        </button>
                                    ))}
                                </div>
                            )}

                            {isBackend ? (
                                realSlotGroups.length > 0 ? (
                                    <>
                                        <div className="flex flex-wrap gap-2 mt-4">
                                            {realSlotGroups.map((g) => (
                                                <button
                                                    key={g.key}
                                                    type="button"
                                                    onClick={() => pilihHari(g.key)}
                                                    className={hariTerpilih === g.key ? kelasPillAktif : kelasPillNonAktif}
                                                >
                                                    {g.label}
                                                </button>
                                            ))}
                                        </div>

                                        <div className="flex flex-wrap gap-2 mt-2.5">
                                            {(activeBackendGroup?.times || []).map((t) => (
                                                <button
                                                    key={t.iso}
                                                    type="button"
                                                    onClick={() => pilihJam(t.iso)}
                                                    className={`flex items-center gap-1.5 ${jamTerpilih === t.iso ? kelasPillAktif : kelasPillNonAktif}`}
                                                >
                                                    <Clock size={13} />
                                                    {t.label}
                                                </button>
                                            ))}
                                        </div>
                                    </>
                                ) : (
                                    <div className="mt-4 rounded-xl border border-dashed border-accent bg-lightBg p-3.5 text-xs text-slate-600">
                                        Mentor belum membuka slot jadwal minggu ini.
                                    </div>
                                )
                            ) : (
                                <>
                                    <div className="flex flex-wrap gap-2 mt-4">
                                        {mentor.hari.map((h) => (
                                            <button
                                                key={h}
                                                type="button"
                                                onClick={() => pilihHari(h)}
                                                className={hariTerpilih === h ? kelasPillAktif : kelasPillNonAktif}
                                            >
                                                {labelHari(h)}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="flex flex-wrap gap-2 mt-2.5">
                                        {mentor.jam.map((j) => (
                                            <button
                                                key={j}
                                                type="button"
                                                onClick={() => pilihJam(j)}
                                                className={`flex items-center gap-1.5 ${jamTerpilih === j ? kelasPillAktif : kelasPillNonAktif}`}
                                            >
                                                <Clock size={13} />
                                                {j}
                                            </button>
                                        ))}
                                    </div>
                                </>
                            )}

                            <div className="mt-4 bg-lightBg rounded-xl p-4">
                                <div className="flex items-center gap-3 pb-3 border-b border-accent">
                                    <div className="bg-secondary text-white rounded-lg p-2">
                                        <ShieldCheck size={16} />
                                    </div>
                                    <div>
                                        <p className="text-sm font-bold text-primary">Ringkasan Pembayaran Sesi</p>
                                        <p className="text-xs text-slate-500">Koin aman hingga sesi selesai</p>
                                    </div>
                                </div>

                                <dl className="mt-3 space-y-2 text-sm text-slate-600">
                                    <div className="flex items-center justify-between">
                                        <dt>Tarif Sesi</dt>
                                        <dd className="font-semibold text-primary">{tarif} Koin</dd>
                                    </div>

                                    <div className="flex items-center justify-between">
                                        <dt>
                                            <button
                                                type="button"
                                                onClick={ubahPromo}
                                                aria-pressed={pakaiPromo}
                                                className="flex items-center gap-2 hover:text-secondary transition-all duration-200"
                                            >
                                                <span
                                                    className={`rounded-full w-4 h-4 flex items-center justify-center border transition-all duration-200 ${pakaiPromo ? 'bg-secondary border-secondary text-white' : 'border-slate-300 bg-white text-transparent'
                                                        }`}
                                                >
                                                    <Check size={10} strokeWidth={3} />
                                                </span>
                                                Gunakan Koin Promo
                                            </button>
                                        </dt>
                                        <dd className="font-semibold text-secondary">{potonganPromo > 0 ? `-${potonganPromo} Koin` : '0 Koin'}</dd>
                                    </div>

                                    <div className="flex items-center justify-between">
                                        <dt>Saldo Utama Terpotong</dt>
                                        <dd className="font-semibold text-primary">{saldoTerpotong} Koin</dd>
                                    </div>
                                </dl>

                                <div className="border-t border-dashed border-accent mt-3 pt-3 flex items-center justify-between">
                                    <span className="text-sm font-bold text-primary">Koin Ditahan Sementara</span>
                                    <span className="text-lg font-bold text-secondary">{totalEscrow} Koin</span>
                                </div>

                                <div className="mt-3 flex items-center justify-between text-xs">
                                    <span className="text-slate-500">Saldo Anda saat ini:</span>
                                    <span className={`font-bold ${saldoCukup ? 'text-secondary' : 'text-red-500'}`}>
                                        {isBackend ? totalSaldo : saldoUtama} Koin {saldoCukup ? '(Cukup)' : '(Tidak Cukup)'}
                                    </span>
                                </div>
                            </div>

                            {errorMsg && (
                                <div className="mt-3 rounded-2xl border border-red-300 bg-red-50 p-3 text-red-700 text-xs font-semibold">
                                    {errorMsg}
                                </div>
                            )}

                            {sukses && (
                                <div className="mt-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 text-emerald-800 text-xs flex items-center gap-2 font-bold">
                                    <Check size={16} className="text-emerald-600 shrink-0" />
                                    <span className="flex-1">Pengajuan bimbingan berhasil dikirim ke mentor!</span>
                                    <Link to="/mentee/jadwal-sesi" className="underline underline-offset-2 whitespace-nowrap">
                                        Lihat di Jadwal
                                    </Link>
                                </div>
                            )}

                            {!saldoCukup && (
                                <div className="mt-3 rounded-2xl border border-red-300 bg-red-50 p-3.5 text-red-700 text-xs">
                                    <div className="flex items-start gap-2.5">
                                        <AlertCircle size={18} className="text-red-500 shrink-0 mt-0.5" />
                                        <div>
                                            <p className="font-bold text-red-800 text-sm">Saldo Koin Tidak Cukup!</p>
                                            <p className="mt-1 text-red-600">
                                                Dibutuhkan <strong>{totalEscrow} Koin</strong>, sedangkan saldo Anda saat ini hanya <strong>{isBackend ? totalSaldo : saldoUtama} Koin</strong>.
                                            </p>
                                            <p className="mt-1 font-semibold text-red-700">
                                                Kekurangan: <strong>{Math.max(1, (isBackend ? totalEscrow - totalSaldo : saldoTerpotong - saldoUtama))} Koin</strong>.
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {saldoCukup ? (
                                <button
                                    type="button"
                                    onClick={ajukan}
                                    disabled={submitting || sukses || (isBackend && !jamTerpilih)}
                                    className="mt-4 w-full rounded-full bg-secondary hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold px-4 py-3 text-sm flex items-center justify-center gap-2 shadow-sm transition-all duration-200"
                                >
                                    {submitting ? 'Mengirim Pengajuan...' : 'Ajukan Bimbingan'}
                                    <ArrowUpRight size={15} />
                                </button>
                            ) : (
                                <Link
                                    to="/top-up"
                                    className="mt-4 w-full rounded-full bg-red-600 hover:bg-red-700 text-white font-bold px-4 py-3 text-sm flex items-center justify-center gap-2 shadow-md transition-all duration-200 hover:scale-[1.01]"
                                >
                                    Top Up Koin Sekarang (Kurang {Math.max(1, isBackend ? totalEscrow - totalSaldo : saldoTerpotong - saldoUtama)} Koin)
                                    <ArrowUpRight size={15} />
                                </Link>
                            )}

                            <p className="text-xs text-slate-500 text-center mt-3 flex items-center justify-center gap-1.5">
                                <Lock size={12} />
                                Dana baru diteruskan setelah sesi terverifikasi selesai.
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function CariMentorPage() {
    const isBackend = Boolean(tokenStore.get());
    const database = useDb();
    const [kataKunci, setKataKunci] = useState('');
    const [hari, setHari] = useState('semua');
    const [urutan, setUrutan] = useState('kecocokan');
    const [topikAktif, setTopikAktif] = useState('Semua Topik');
    const [halaman, setHalaman] = useState(1);
    const [simpanan, setSimpanan] = useState([]);
    const [apiMentors, setApiMentors] = useState([]);
    const [apiTopicPills, setApiTopicPills] = useState(DAFTAR_TOPIK);
    const [apiWallet, setApiWallet] = useState({ total: 0, main: 0, promo: 0 });
    const [modal, setModal] = useState(null);
    const [penghitungModal, setPenghitungModal] = useState(0);

    const loadData = useCallback(async () => {
        if (!tokenStore.get()) return;
        try {
            const [mRes, wRes, tRes, savedRes] = await Promise.all([
                searchMentors({ all: 1, per_page: 50 }),
                getWallet('mentee').catch(() => ({ total: 0, main: 0, promo: 0 })),
                listTopics().catch(() => []),
                listSavedMentors().catch(() => ({ mentor_ids: [] })),
            ]);
            const rawList = Array.isArray(mRes?.data) ? mRes.data : [];
            const mapped = rawList.map(mapApiMentorToUi);
            setApiMentors(mapped);
            if (Array.isArray(savedRes?.mentor_ids)) {
                setSimpanan(savedRes.mentor_ids.map((x) => Number(x)));
            }
            setApiWallet({
                total: Number(wRes?.total ?? 0),
                main: Number(wRes?.main ?? 0),
                promo: Number(wRes?.promo ?? 0),
            });
            const mentorCategories = Array.from(
                new Set(mapped.flatMap((m) => (m.topics || []).map((t) => t.category || t.name)).filter(Boolean))
            );
            const topicRows = Array.isArray(tRes) ? tRes : Array.isArray(tRes?.topics) ? tRes.topics : [];
            const categories = mentorCategories.length > 0
                ? mentorCategories
                : Array.from(new Set(topicRows.map((t) => t.category || t.name).filter(Boolean))).slice(0, 8);
            if (categories.length > 0) {
                setApiTopicPills(['Semua Topik', ...categories]);
            }
        } catch {
        }
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const sumberMentor = isBackend ? apiMentors : DAFTAR_MENTOR;
    const saldoUtama = isBackend ? apiWallet.total : saldoMentee(database);

    const hasil = useMemo(() => {
        const kunci = kataKunci.trim().toLowerCase();
        const terfilter = sumberMentor.filter((m) => {
            const cocokTopik =
                topikAktif === 'Semua Topik' ||
                m.kategori === topikAktif ||
                (Array.isArray(m.topics) &&
                    m.topics.some((t) => t.category === topikAktif || t.name === topikAktif));
            const cocokHari = hari === 'semua' || m.hari.includes(hari);
            const cocokKata =
                kunci === '' ||
                m.nama.toLowerCase().includes(kunci) ||
                m.profesi.toLowerCase().includes(kunci) ||
                m.kategori.toLowerCase().includes(kunci) ||
                m.keahlian.some((k) => k.toLowerCase().includes(kunci));
            return cocokTopik && cocokHari && cocokKata;
        });

        const urut = [...terfilter];
        if (urutan === 'kecocokan') urut.sort((a, b) => b.match - a.match);
        if (urutan === 'rating') urut.sort((a, b) => b.rating - a.rating || b.ulasan - a.ulasan);
        if (urutan === 'tarif') urut.sort((a, b) => a.tarif - b.tarif || b.match - a.match);
        return urut;
    }, [sumberMentor, kataKunci, hari, urutan, topikAktif]);

    const totalHalaman = Math.max(1, Math.ceil(hasil.length / MENTOR_PER_HALAMAN));
    const halamanAman = Math.min(halaman, totalHalaman);
    const daftarHalaman = hasil.slice((halamanAman - 1) * MENTOR_PER_HALAMAN, halamanAman * MENTOR_PER_HALAMAN);

    const ubahFilter = (setter) => (nilai) => {
        setter(nilai);
        setHalaman(1);
    };

    const resetFilter = () => {
        setKataKunci('');
        setHari('semua');
        setUrutan('kecocokan');
        setTopikAktif('Semua Topik');
        setHalaman(1);
    };

    const togglSimpan = async (id) => {
        const numericId = Number(id);
        const already = simpanan.includes(numericId);
        setSimpanan((prev) => (already ? prev.filter((x) => x !== numericId) : [...prev, numericId]));
        if (!isBackend) return;
        try {
            const res = await toggleSavedMentor(numericId);
            if (Array.isArray(res?.mentor_ids)) {
                setSimpanan(res.mentor_ids.map((x) => Number(x)));
            }
        } catch {
            setSimpanan((prev) => (already ? [...prev, numericId] : prev.filter((x) => x !== numericId)));
        }
    };

    const bukaModal = async (mentorId, sukses = false) => {
        const nextKey = penghitungModal + 1;
        setPenghitungModal(nextKey);
        const found = sumberMentor.find((m) => m.id === mentorId) || null;
        setModal({ mentorId, mentorDetail: found, sukses, kunci: nextKey });

        if (isBackend) {
            try {
                const res = await getMentorDetail(mentorId);
                if (res?.mentor) {
                    const mapped = mapApiMentorToUi(res.mentor);
                    setModal((prev) =>
                        prev && prev.mentorId === mentorId ? { ...prev, mentorDetail: mapped } : prev
                    );
                }
            } catch {
            }
        }
    };

    const tutupModal = () => setModal(null);

    const mentorModal = modal
        ? modal.mentorDetail || sumberMentor.find((m) => m.id === modal.mentorId)
        : null;
    void mentorById;

    return (
        <div className="bg-lightBg min-h-screen px-4 py-6 md:px-8">
            <div className="max-w-6xl mx-auto space-y-5">
                <BannerPencarian
                    kataKunci={kataKunci}
                    onKataKunci={ubahFilter(setKataKunci)}
                    hari={hari}
                    onHari={ubahFilter(setHari)}
                    urutan={urutan}
                    onUrutan={ubahFilter(setUrutan)}
                />

                <FilterTopik
                    topikAktif={topikAktif}
                    onPilih={ubahFilter(setTopikAktif)}
                    topikList={isBackend ? apiTopicPills : DAFTAR_TOPIK}
                />

                <div className="flex items-center justify-between gap-3 px-1">
                    <p className="text-sm text-slate-500">
                        <span className="font-bold text-primary">{hasil.length} mentor</span> paling sesuai dengan profil belajarmu
                    </p>
                    <p className="text-sm font-bold text-secondary">
                        Halaman {halamanAman} dari {totalHalaman}
                    </p>
                </div>

                <GridMentor
                    daftar={daftarHalaman}
                    simpanan={simpanan}
                    saldoUtama={saldoUtama}
                    onSimpan={togglSimpan}
                    onLihatDetail={(id) => bukaModal(id, false)}
                    onResetFilter={resetFilter}
                />

                <Paginasi halaman={halamanAman} totalHalaman={totalHalaman} onUbah={setHalaman} />
            </div>

            {mentorModal && (
                <ModalDetailMentor
                    key={modal.kunci}
                    mentor={mentorModal}
                    hariFilter={hari}
                    saldoUtama={isBackend ? apiWallet.main : saldoUtama}
                    saldoPromo={isBackend ? apiWallet.promo : KOIN_PROMO}
                    initialSukses={modal.sukses}
                    isBackend={isBackend}
                    onBooked={loadData}
                    onTutup={tutupModal}
                />
            )}
        </div>
    );
}