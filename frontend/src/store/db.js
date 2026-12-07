import { useEffect, useState, useSyncExternalStore } from 'react';

export const DB_KEY = 'mentlify_db_v2';

export const ME_ID = 'me';
export const ME = { id: ME_ID, nama: 'Nadine Amalia', prodi: 'Teknik Informatika' };

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const HARGA_SESI_DEFAULT = 20;

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const pad = (n) => String(n).padStart(2, '0');
const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function jamTeks(ms) {
    const d = new Date(ms);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function tanggalPanjang(ms) {
    const d = new Date(ms);
    return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
}

export function tanggalPendek(ms) {
    const d = new Date(ms);
    return { day: String(d.getDate()), month: BULAN_PENDEK[d.getMonth()] };
}

export function jadwalTeks(startAt, now = Date.now()) {
    const d = new Date(startAt);
    const n = new Date(now);
    const besok = new Date(now + DAY);
    let hari;
    if (sameDay(d, n)) hari = 'Hari ini';
    else if (sameDay(d, besok)) hari = 'Besok';
    else hari = `${HARI[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
    return `${hari} • ${jamTeks(startAt)} WIB`;
}

export function rentangJamTeks(startAt, durationMin = 60) {
    return `${jamTeks(startAt)} - ${jamTeks(startAt + durationMin * MIN)} WIB`;
}

export function sisaWaktuTeks(targetMs, now = Date.now()) {
    const selisih = targetMs - now;
    if (selisih <= 0) return null;
    const menit = Math.floor(selisih / MIN);
    if (menit < 60) return `${Math.max(menit, 1)} menit`;
    const jam = Math.floor(menit / 60);
    if (jam < 24) {
        const m = menit % 60;
        return m ? `${jam} jam ${m} menit` : `${jam} jam`;
    }
    const hari = Math.floor(jam / 24);
    const j = jam % 24;
    return j ? `${hari} hari ${j} jam` : `${hari} hari`;
}

export function tanggalRelatif(ms, now = Date.now()) {
    const d = new Date(ms);
    if (sameDay(d, new Date(now))) return 'Hari ini';
    return tanggalPanjang(ms);
}

export function hitungRefund(session, now = Date.now()) {
    const sisaJam = (session.startAt - now) / HOUR;
    const harga = session.escrow ?? HARGA_SESI_DEFAULT;
    let persen;
    let kondisi;
    if (sisaJam >= 24) { persen = 100; kondisi = '24'; }
    else if (sisaJam >= 6) { persen = 50; kondisi = '6-24'; }
    else { persen = 0; kondisi = '6'; }
    if (session.status === 'menunggu') { persen = 100; }
    const refund = Math.ceil((harga * persen) / 100);
    return { persen, kondisi, refund, biaya: harga - refund, sisaJam };
}

export function statusEfektif(session, now = Date.now()) {
    if (session.status === 'menunggu' && session.respondBy && now > session.respondBy) return 'kedaluwarsa';
    return session.status;
}

export const STATUS_AKTIF = ['menunggu', 'dikonfirmasi'];
export const STATUS_RIWAYAT = ['selesai', 'ditolak', 'dibatalkan', 'kedaluwarsa'];

export function ruangSesiTerbuka(session, now = Date.now()) {
    if (session.status !== 'dikonfirmasi') return false;
    return now >= session.startAt - 15 * MIN && now <= session.startAt + session.durationMin * MIN;
}

export const MENTORS = [
    { id: 1, nama: 'David Bowie', prodi: 'Desain Produk', respons: 'Rata-rata merespons < 1 jam' },
    { id: 2, nama: 'Kelly Victor', prodi: 'Desain Komunikasi Visual', respons: 'Rata-rata merespons < 2 jam' },
    { id: 3, nama: 'Raka Pradipta', prodi: 'Teknik Informatika', respons: 'Rata-rata merespons < 1 jam' },
    { id: 4, nama: 'Alya Maharani', prodi: 'Psikologi', respons: 'Rata-rata merespons < 3 jam' },
    { id: 5, nama: 'Naufal Ardi', prodi: 'Sistem Informasi', respons: 'Rata-rata merespons < 2 jam' },
    { id: 6, nama: 'Amira Zahra', prodi: 'Sastra Indonesia', respons: 'Rata-rata merespons < 4 jam' },
    { id: 7, nama: 'Dimas Prakoso', prodi: 'Teknik Informatika', respons: 'Rata-rata merespons < 2 jam' },
    { id: 8, nama: 'Citra Lestari', prodi: 'Manajemen', respons: 'Rata-rata merespons < 3 jam' },
    { id: 9, nama: 'Fajar Nugroho', prodi: 'Statistika', respons: 'Rata-rata merespons < 1 jam' },
    { id: 10, nama: 'Salsa Maharani', prodi: 'Pendidikan Matematika', respons: 'Rata-rata merespons < 5 jam' },
    { id: 11, nama: 'Bima Saputra', prodi: 'Desain Komunikasi Visual', respons: 'Rata-rata merespons < 2 jam' },
    { id: 12, nama: 'Laras Wulandari', prodi: 'Manajemen Bisnis', respons: 'Rata-rata merespons < 6 jam' },
    { id: 13, nama: 'Rizky Hidayat', prodi: 'Teknik Informatika', respons: 'Rata-rata merespons < 2 jam' },
    { id: 14, nama: 'Tania Putri', prodi: 'Statistika', respons: 'Rata-rata merespons < 3 jam' },
    { id: 15, nama: 'Yoga Pratama', prodi: 'Pendidikan Matematika', respons: 'Rata-rata merespons < 4 jam' },
];

const MENTEES = [
    { id: 'm-raka', nama: 'Raka Pradipta', prodi: 'Teknik Informatika', email: 'raka.pradipta@umrah.ac.id' },
    { id: 'm-farhan', nama: 'Farhan Akbar', prodi: 'Pendidikan Matematika', email: 'farhan.akbar@umrah.ac.id' },
    { id: 'm-salsa', nama: 'Salsabila Putri', prodi: 'Manajemen', email: 'salsabila.putri@umrah.ac.id' },
    { id: 'm-dewi', nama: 'Dewi Anggraini', prodi: 'Akuntansi', email: 'dewi.anggraini@umrah.ac.id' },
    { id: 'm-rafi', nama: 'Rafi Maulana', prodi: 'Teknik Perkapalan', email: 'rafi.maulana@umrah.ac.id' },
    { id: 'm-nabila', nama: 'Nabila Khairunnisa', prodi: 'Ilmu Kelautan', email: 'nabila.k@umrah.ac.id' },
    { id: 'm-ilham', nama: 'Ilham Ramadhan', prodi: 'Ilmu Pemerintahan', email: 'ilham.ramadhan@umrah.ac.id' },
];

let seq = 0;
const newId = (prefix) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

function jamBulat(base, dayOffset, hour, minute = 0) {
    const d = new Date(base);
    d.setDate(d.getDate() + dayOffset);
    d.setHours(hour, minute, 0, 0);
    return d.getTime();
}

function menteeById(id) {
    return MENTEES.find((m) => m.id === id);
}
function mentorById(id) {
    return MENTORS.find((m) => m.id === id);
}

function buatSesiAwal(now) {
    const s = [];

    const mentee = (o) => ({
        menteeId: ME_ID,
        menteeNama: ME.nama,
        menteeProdi: ME.prodi,
        menteeEmail: 'nadine.amalia@umrah.ac.id',
        durationMin: 60,
        escrow: HARGA_SESI_DEFAULT,
        online: true,
        createdAt: now - 6 * HOUR,
        ...o,
    });
    const mDb = (id) => {
        const m = mentorById(id);
        return { mentorId: id, mentorNama: m.nama, mentorProdi: m.prodi, mentorRespons: m.respons };
    };

    s.push(mentee({
        id: 'bk-1001', ...mDb(3), topik: 'Pemrograman Web Lanjut', status: 'dikonfirmasi',
        startAt: now + 14 * MIN, meetLink: 'https://meet.google.com/rpd-webl-ank', respondBy: now - 4 * HOUR,
    }));
    s.push(mentee({
        id: 'bk-1002', ...mDb(15), topik: 'Kalkulus Dasar — Limit & Turunan', status: 'dikonfirmasi',
        startAt: jamBulat(now, 1, 19), meetLink: 'https://meet.google.com/ypr-kalk-uls', respondBy: now - 2 * HOUR,
        escrow: 20,
    }));
    s.push(mentee({
        id: 'bk-1003', ...mDb(8), topik: 'Pengantar Manajemen Strategis', status: 'menunggu',
        startAt: jamBulat(now, 3, 16), respondBy: now + 9 * HOUR, escrow: 25, createdAt: now - 3 * HOUR,
    }));
    s.push(mentee({
        id: 'bk-1004', ...mDb(9), topik: 'Analisis Data Dasar', status: 'menunggu',
        startAt: jamBulat(now, 6, 10), respondBy: now + 22 * HOUR, escrow: 30, createdAt: now - 1 * HOUR,
    }));
    s.push(mentee({
        id: 'bk-0990', ...mDb(2), topik: 'Dasar-dasar UI/UX', status: 'selesai',
        startAt: jamBulat(now, -2, 14), respondBy: now - 3 * DAY, meetLink: 'https://meet.google.com/kvc-uiux-dsg',
        escrow: 15, createdAt: now - 4 * DAY, reviewed: true,
    }));
    s.push(mentee({
        id: 'bk-0991', ...mDb(5), topik: 'SQL untuk Pemula', status: 'selesai',
        startAt: jamBulat(now, -5, 11), respondBy: now - 6 * DAY, meetLink: 'https://meet.google.com/nra-sqlp-emu',
        escrow: 25, createdAt: now - 7 * DAY, reviewed: false,
    }));
    s.push(mentee({
        id: 'bk-0985', ...mDb(6), topik: 'Penulisan Proposal Skripsi', status: 'ditolak',
        startAt: jamBulat(now, -3, 10), respondBy: now - 4 * DAY, escrow: 30, refund: 30,
        rejectReason: 'Jadwal bentrok dengan kegiatan kampus.', createdAt: now - 5 * DAY, online: false,
    }));
    s.push(mentee({
        id: 'bk-0980', ...mDb(12), topik: 'Branding Produk Digital', status: 'dibatalkan',
        startAt: jamBulat(now, -8, 17), respondBy: now - 9 * DAY, escrow: 20, refund: 20,
        cancelledBy: 'mentee', cancelNote: 'Refund 100% telah diproses', createdAt: now - 10 * DAY, online: false,
    }));

    const mentor = (o) => {
        const m = menteeById(o.menteeId);
        return {
            mentorId: ME_ID,
            mentorNama: ME.nama,
            mentorProdi: ME.prodi,
            menteeNama: m.nama,
            menteeProdi: m.prodi,
            menteeEmail: m.email,
            durationMin: 60,
            escrow: 20,
            online: true,
            createdAt: now - 5 * HOUR,
            ...o,
        };
    };

    s.push(mentor({
        id: 'bk-2001', menteeId: 'm-farhan', topik: 'Kalkulus Dasar — Integral', status: 'dikonfirmasi',
        startAt: now + 14 * MIN, meetLink: 'https://meet.google.com/aaa-bbbb-ccc', respondBy: now - 3 * HOUR,
    }));
    s.push(mentor({
        id: 'bk-2002', menteeId: 'm-raka', topik: 'Pemrograman Web Lanjut', status: 'menunggu',
        startAt: jamBulat(now, 2, 19), respondBy: now + 4 * HOUR + 10 * MIN, createdAt: now - 2 * HOUR,
    }));
    s.push(mentor({
        id: 'bk-2003', menteeId: 'm-dewi', topik: 'Pengantar Akuntansi & Laporan Keuangan', status: 'menunggu',
        startAt: jamBulat(now, 4, 15), respondBy: now + 20 * HOUR, createdAt: now - 40 * MIN,
    }));
    s.push(mentor({
        id: 'bk-2004', menteeId: 'm-rafi', topik: 'Algoritma & Struktur Data', status: 'menunggu',
        startAt: jamBulat(now, 1, 9), respondBy: now + 90 * MIN, createdAt: now - 7 * HOUR, escrow: 25,
    }));
    s.push(mentor({
        id: 'bk-2005', menteeId: 'm-nabila', topik: 'Statistika Deskriptif', status: 'dikonfirmasi',
        startAt: jamBulat(now, 2, 13), meetLink: 'https://zoom.us/j/84213679012', respondBy: now - 1 * DAY,
    }));
    s.push(mentor({
        id: 'bk-1990', menteeId: 'm-salsa', topik: 'Pengantar Analisis Data', status: 'dibatalkan',
        startAt: jamBulat(now, -4, 10), respondBy: now - 5 * DAY, online: false,
        cancelledBy: 'mentee', cancelNote: 'Refund 100% telah diproses', createdAt: now - 6 * DAY,
    }));
    s.push(mentor({
        id: 'bk-1985', menteeId: 'm-ilham', topik: 'Kebijakan Publik', status: 'selesai',
        startAt: jamBulat(now, -1, 16), meetLink: 'https://meet.google.com/ill-kbjk-pbl', respondBy: now - 2 * DAY,
        createdAt: now - 3 * DAY,
    }));
    s.push(mentor({
        id: 'bk-1980', menteeId: 'm-farhan', topik: 'Kalkulus Dasar — Limit', status: 'selesai',
        startAt: jamBulat(now, -6, 19), meetLink: 'https://meet.google.com/frh-kalk-lim', respondBy: now - 7 * DAY,
        createdAt: now - 8 * DAY,
    }));
    s.push(mentor({
        id: 'bk-1975', menteeId: 'm-raka', topik: 'Basis Data Relasional', status: 'ditolak',
        startAt: jamBulat(now, -2, 20), respondBy: now - 3 * DAY, online: false, refund: 20,
        rejectReason: 'Di luar jam ketersediaan.', createdAt: now - 4 * DAY,
    }));

    return s;
}

function ulasanAwal(now) {
    return [
        {
            id: 'rv-1', sessionId: 'bk-0990', direction: 'mentee->mentor',
            mentorId: 2, mentorNama: 'Kelly Victor', menteeNama: ME.nama,
            rating: 5, text: 'Materi design system dijelaskan runtut dan contoh latihannya sangat membantu.',
            createdAt: now - 2 * DAY, status: 'normal',
        },
        {
            id: 'rv-2', sessionId: 'bk-0970', direction: 'mentee->mentor',
            mentorId: 6, mentorNama: 'Amira Zahra', menteeNama: ME.nama,
            rating: 5, text: 'Sesi penulisan ilmiah berjalan jelas dan sesuai topik yang saya butuhkan.',
            createdAt: now - 12 * DAY, status: 'normal',
        },
        {
            id: 'rv-m1', sessionId: 'bk-1970', direction: 'mentee->me',
            mentorId: ME_ID, mentorNama: ME.nama, menteeNama: 'Farhan Akbar',
            rating: 5, text: 'Penjelasannya runtut dan contoh latihannya sangat membantu. Konsep limit akhirnya terasa jauh lebih mudah.',
            createdAt: now - 3 * DAY, status: 'normal',
        },
        {
            id: 'rv-m2', sessionId: 'bk-1960', direction: 'mentee->me',
            mentorId: ME_ID, mentorNama: ME.nama, menteeNama: 'Ilham Ramadhan',
            rating: 4, text: 'Mentor sabar dan tepat waktu. Semoga ke depan ada lebih banyak latihan soal.',
            createdAt: now - 9 * DAY, status: 'normal',
        },
        {
            id: 'rv-m3', sessionId: 'bk-1950', direction: 'mentee->me',
            mentorId: ME_ID, mentorNama: ME.nama, menteeNama: 'Raka Pradipta',
            rating: 2, text: '', createdAt: now - 17 * DAY, status: 'ditindak',
        },
    ];
}

const MISI_AWAL = [
    { id: 1, title: 'Lengkapi Profil & Pilih Topik', xp: 20, claimed: false },
    { id: 2, title: 'Atur Jadwal Luang Mingguan', xp: 20, claimed: false },
    { id: 3, title: 'Top-Up atau Pesan Sesi Perdana', xp: 50, claimed: false },
];

const PROFIL_AWAL = {
    nama: ME.nama,
    email: 'nadine.amalia@umrah.ac.id',
    prodi: ME.prodi,
    bio: 'Mahasiswi semester 3 yang sedang mendalami matematika dasar dan analisis data. Senang belajar bersama dan memecahkan soal algoritma yang rumit! ✌️',
    avatarId: 1,
    topik: ['Pemrograman Web', 'Desain UI/UX', 'Metodologi Penelitian'],
    updatedAt: null,
    syncedAt: null,
};

function buatDbAwal() {
    const now = Date.now();
    const sessions = buatSesiAwal(now);
    return {
        version: 2,
        createdAt: now,
        sessions,
        reviews: ulasanAwal(now),
        gamification: {
            missions: MISI_AWAL,
            chestClaimed: false,
            quizResults: {},
            xpLog: [],
            activeDays: [],
        },
        profiles: { mentor: { ...PROFIL_AWAL }, mentee: { ...PROFIL_AWAL } },
        availability: { mentor: null },
        notifications: notifAwal(now),
        verifications: verifikasiAwal(now),
        wallet: { koinAwal: SALDO_AWAL_MENTEE + koinTerpakai(sessions) },
    };
}

let state = null;
const listeners = new Set();

function bacaStorage() {
    try {
        const raw = localStorage.getItem(DB_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.version !== 2 || !Array.isArray(parsed.sessions)) return null;
        const notifLama = !Array.isArray(parsed.notifications) || parsed.notifications.some((x) => !x.role);
        if (notifLama) parsed.notifications = notifAwal(Date.now());
        if (!Array.isArray(parsed.verifications)) parsed.verifications = verifikasiAwal(Date.now());
        if (!parsed.wallet) parsed.wallet = { koinAwal: SALDO_AWAL_MENTEE + koinTerpakai(parsed.sessions) };
        return parsed;
    } catch {
        return null;
    }
}

function tulisStorage(next) {
    try {
        localStorage.setItem(DB_KEY, JSON.stringify(next));
        return true;
    } catch {
        return false;
    }
}

function init() {
    if (state) return state;
    state = bacaStorage() || buatDbAwal();
    tulisStorage(state);
    return state;
}

function commit(updater) {
    const current = init();
    const next = updater(current);
    if (next === current) return;
    state = next;
    tulisStorage(state);
    listeners.forEach((l) => l());
}

function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
        if (e.key !== DB_KEY) return;
        const fresh = bacaStorage();
        if (fresh) {
            state = fresh;
            listeners.forEach((l) => l());
        }
    });
}

export function useDb() {
    return useSyncExternalStore(subscribe, init, init);
}

export function getDb() {
    return init();
}

export function useNow(ms = 30000) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const t = setInterval(() => setNow(Date.now()), ms);
        return () => clearInterval(t);
    }, [ms]);
    return now;
}

function tambahNotif(s, role, icon, title, detail = '') {
    const item = { id: newId('nt'), role, icon, title, detail, at: Date.now(), read: false };
    return { ...s, notifications: [item, ...(s.notifications || [])].slice(0, 60) };
}

function notifAwal(now) {
    const n = (id, role, icon, title, detail, menitLalu) => ({
        id, role, icon, title, detail, at: now - menitLalu * MIN, read: false,
    });
    return [
        n('nt-s1', 'mentee', 'kalender', 'Sesi dikonfirmasi', 'Mentor menerima permintaanmu. Cek jadwal sesi untuk tautan pertemuan.', 5),
        n('nt-s2', 'mentee', 'kalender', 'Ingat jadwal sesimu', 'Siapkan pertanyaanmu sebelum sesi dimulai.', 60),
        n('nt-s3', 'mentee', 'koin', 'Selamat datang di Mentlify', `Saldo awal ${SALDO_AWAL_MENTEE} koin sudah masuk ke dompetmu.`, 24 * 60),
        n('nt-r1', 'mentor', 'kalender', 'Permintaan sesi baru', 'Ada mentee yang mengajukan sesi. Respons paling lambat sebelum batas waktu.', 10),
        n('nt-r2', 'mentor', 'dompet', 'Payout sedang diproses', 'Pendapatan sesi akan masuk ke rekeningmu dalam 1-2 hari kerja.', 120),
        n('nt-r3', 'mentor', 'bintang', 'Ulasan baru diterima', 'Seorang mentee memberi rating untuk sesi bimbinganmu.', 24 * 60),
    ];
}

export const BATAS_PENGAJUAN_VERIFIKASI = 3;

const WARNA_AVATAR = ['#F4694C', '#E91E8C', '#2F5FD0', '#1F8A70', '#8E5BD9', '#D9822B', '#0E9AA7', '#C0392B'];
export function warnaAvatar(teks = '') {
    let h = 0;
    for (const c of String(teks)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return WARNA_AVATAR[h % WARNA_AVATAR.length];
}

function verifikasiAwal(now) {
    const v = (n, nama, email, tipe, jurusan, nomorInduk, detailAkademik, ipk, organisasi, keahlian, rejectCount, jamLalu) => ({
        id: `vr-${n}`,
        applicantEmail: email,
        applicantIsMe: false,
        nama,
        tipe,
        jurusan,
        nomorInduk,
        detailAkademik,
        ipk,
        organisasi,
        keahlian,
        motivasi: '',
        documents: [
            { id: `vr-${n}-id`, kind: 'identitas', label: tipe === 'mahasiswa' ? 'KTM / Surat Aktif' : 'Ijazah / SKL', name: `${tipe === 'mahasiswa' ? 'KTM' : 'Ijazah'}_${nama.split(' ')[0]}.pdf`, size: 412000, type: 'application/pdf', seed: true },
            { id: `vr-${n}-cv`, kind: 'cv', label: 'CV', name: `CV_${nama.split(' ')[0]}.pdf`, size: 236000, type: 'application/pdf', seed: true },
        ],
        submittedAt: now - jamLalu * 60 * MIN,
        status: 'menunggu',
        rejectCount,
        catatan: '',
        reviewedAt: null,
        reviewedBy: '',
    });
    return [
        v(1, 'Nadia Putri', 'nadia.putri@umrah.ac.id', 'mahasiswa', 'Manajemen', '2201020048', 'AKTIF · SEMESTER 6', '3.82', ['Himpunan Mahasiswa Manajemen (Bendahara)', 'UMRAH Entrepreneur Club'], ['Akuntansi dasar', 'Manajemen proyek', 'Presentasi'], 0, 2),
        v(2, 'Rizky Hidayat', 'rizky.hidayat@gmail.com', 'alumni', 'Teknik Informatika', '1901020012', 'LULUS · 2023', '3.67', ['Komunitas Developer Kepri', 'Asisten Lab Pemrograman'], ['React JS', 'Basis data', 'Algoritma'], 0, 3),
        v(3, 'Sarah Amelia', 'sarah.amelia@umrah.ac.id', 'mahasiswa', 'Akuntansi', '2101030031', 'AKTIF · SEMESTER 8', '3.91', ['BEM Fakultas Ekonomi', 'Tutor Sebaya Akuntansi'], ['Laporan keuangan', 'Excel lanjutan', 'Pajak dasar'], 0, 14),
        v(4, 'Bima Pratama', 'bima.pratama@gmail.com', 'alumni', 'Ilmu Kelautan', '1801040007', 'LULUS · 2022', '3.45', ['Mapala Samudra', 'Relawan Konservasi Terumbu Karang'], ['Oseanografi', 'Survei lapangan', 'GIS dasar'], 2, 18),
        v(5, 'Dewi Lestari', 'dewi.lestari@umrah.ac.id', 'mahasiswa', 'Ilmu Pemerintahan', '2201050019', 'AKTIF · SEMESTER 6', '3.74', ['Forum Diskusi Kebijakan Publik'], ['Analisis kebijakan', 'Penulisan ilmiah'], 0, 22),
        v(6, 'Fajar Nugroho', 'fajar.nugroho@gmail.com', 'alumni', 'Teknik Elektro', '1901060003', 'LULUS · 2023', '3.58', ['Robotika UMRAH', 'Asisten Lab Elektronika'], ['Mikrokontroler', 'Rangkaian digital'], 0, 30),
        v(7, 'Putri Ayuningtyas', 'putri.ayu@umrah.ac.id', 'mahasiswa', 'Manajemen Sumber Daya Perairan', '2101070022', 'AKTIF · SEMESTER 8', '3.79', ['Himpunan Perairan', 'Asisten Praktikum Biologi Laut'], ['Budidaya perairan', 'Statistika dasar'], 0, 40),
        v(8, 'Andika Saputra', 'andika.saputra@gmail.com', 'alumni', 'Sistem Informasi', '1901080015', 'LULUS · 2023', '3.60', ['Komunitas UI/UX Batam'], ['Analisis kebutuhan', 'UML', 'SQL'], 0, 52),
    ];
}

export function verifikasiPelamar(database, email) {
    if (!email) return undefined;
    const e = String(email).toLowerCase();
    return (database.verifications || []).find((x) => x.applicantEmail.toLowerCase() === e);
}

export function mentorTerverifikasi(database, email) {
    return verifikasiPelamar(database, email)?.status === 'disetujui';
}

export const SALDO_AWAL_MENTEE = 60;
function koinTerpakai(sessions) {
    return sessions
        .filter((x) => x.menteeId === ME_ID)
        .reduce((total, x) => {
            const harga = x.escrow ?? HARGA_SESI_DEFAULT;
            if (x.status === 'menunggu' || x.status === 'dikonfirmasi' || x.status === 'selesai') return total + harga;
            if (x.status === 'dibatalkan') return total + Math.max(0, harga - (x.refund ?? 0));
            return total;
        }, 0);
}
export function saldoMentee(database) {
    return (database.wallet?.koinAwal ?? 0) - koinTerpakai(database.sessions);
}

export const XP_PER_LEVEL = 100;
export const CHEST_BONUS_XP = 10;
export const XP_SESI_SELESAI = 25;
export const XP_ULASAN = 10;

const kunciHari = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export function hitungGamifikasi(db) {
    const g = db.gamification;
    const missionXp = g.missions.filter((m) => m.claimed).reduce((a, m) => a + m.xp, 0);
    const quizXp = Object.values(g.quizResults).reduce((a, q) => a + (q.xp || 0), 0);
    const chestXp = g.chestClaimed ? CHEST_BONUS_XP : 0;
    const logXp = g.xpLog.reduce((a, l) => a + l.xp, 0);
    const totalXp = missionXp + quizXp + chestXp + logXp;

    const hari = new Set(g.activeDays);
    let streak = 0;
    let cursor = Date.now();
    if (!hari.has(kunciHari(cursor))) cursor -= DAY;
    while (hari.has(kunciHari(cursor))) {
        streak += 1;
        cursor -= DAY;
    }

    return {
        totalXp,
        level: Math.floor(totalXp / XP_PER_LEVEL) + 1,
        xpInLevel: totalXp % XP_PER_LEVEL,
        streak,
        missionXp,
        quizXp,
        chestXp,
        logXp,
    };
}

function tandaiAktif(g) {
    const k = kunciHari(Date.now());
    return g.activeDays.includes(k) ? g : { ...g, activeDays: [...g.activeDays, k].slice(-60) };
}

function ubahSesi(id, fn, buatNotif) {
    commit((s) => {
        const idx = s.sessions.findIndex((x) => x.id === id);
        if (idx === -1) return s;
        const lama = s.sessions[idx];
        const baru = fn(lama, s);
        if (!baru || baru === lama) return s;
        const sessions = s.sessions.slice();
        sessions[idx] = baru;
        let next = { ...s, sessions };
        const notif = buatNotif ? buatNotif(baru) : null;
        if (notif) next = tambahNotif(next, notif.role, notif.icon, notif.title, notif.detail);
        return next;
    });
}

export const db = {
    bookSession({ mentorId, topik, startAt, durationMin = 60, harga }) {
        const m = mentorById(mentorId);
        const id = newId('bk');
        const now = Date.now();
        const respondBy = Math.max(now + 30 * MIN, Math.min(now + 24 * HOUR, startAt - 2 * HOUR));
        commit((s) => {
            const sesi = {
                id,
                menteeId: ME_ID,
                menteeNama: ME.nama,
                menteeProdi: ME.prodi,
                menteeEmail: 'nadine.amalia@umrah.ac.id',
                mentorId,
                mentorNama: m?.nama ?? 'Mentor',
                mentorProdi: m?.prodi ?? '',
                mentorRespons: m?.respons ?? '',
                topik,
                startAt,
                durationMin,
                escrow: harga,
                status: 'menunggu',
                online: true,
                createdAt: now,
                createdAtByUser: now,
                respondBy,
            };
            return tambahNotif({ ...s, sessions: [sesi, ...s.sessions] }, 'mentee', 'kalender', 'Pengajuan sesi terkirim', `Menunggu konfirmasi ${sesi.mentorNama} untuk topik ${topik}.`);
        });
        return id;
    },

    acceptSession(id, meetLink) {
        ubahSesi(
            id,
            (x) => (x.status === 'menunggu' ? { ...x, status: 'dikonfirmasi', meetLink, confirmedAt: Date.now() } : x),
            (x) => (x.menteeId === ME_ID ? { role: 'mentee', icon: 'kalender', title: `Sesi ${x.topik} dikonfirmasi`, detail: `${x.mentorNama} menerima permintaanmu.` } : null),
        );
    },

    rejectSession(id, reason = '') {
        ubahSesi(
            id,
            (x) =>
            x.status === 'menunggu'
                ? { ...x, status: 'ditolak', refund: x.escrow ?? HARGA_SESI_DEFAULT, rejectReason: reason, closedAt: Date.now() }
                : x,
            (x) => (x.menteeId === ME_ID ? { role: 'mentee', icon: 'koin', title: `Pengajuan ${x.topik} ditolak`, detail: `${x.mentorNama} belum bisa. Koin dikembalikan 100%.` } : null),
        );
    },

    cancelSession(id, by, reason = '') {
        ubahSesi(
            id,
            (x) => {
                if (!STATUS_AKTIF.includes(x.status)) return x;
                const r = hitungRefund(x);
                const refund = by === 'mentor' ? x.escrow ?? HARGA_SESI_DEFAULT : r.refund;
                return {
                    ...x,
                    status: 'dibatalkan',
                    refund,
                    cancelledBy: by,
                    cancelNote:
                        by === 'mentor'
                            ? 'Dibatalkan oleh Mentor. Refund 100% telah diproses'
                            : `Refund ${r.persen}% (${refund} Koin) telah diproses`,
                    cancelReason: reason,
                    closedAt: Date.now(),
                };
            },
            (x) => {
                if (by === 'mentor' && x.menteeId === ME_ID) {
                    return { role: 'mentee', icon: 'koin', title: `Sesi ${x.topik} dibatalkan mentor`, detail: `Refund ${x.refund} koin sudah dikembalikan ke saldomu.` };
                }
                if (by === 'mentee' && x.mentorId === ME_ID) {
                    return { role: 'mentor', icon: 'kalender', title: `Sesi ${x.topik} dibatalkan mentee`, detail: `${x.menteeNama} membatalkan sesi ini.` };
                }
                if (by === 'mentee' && x.menteeId === ME_ID) {
                    return { role: 'mentee', icon: 'koin', title: `Sesi ${x.topik} dibatalkan`, detail: `${x.refund} koin dikembalikan ke saldomu.` };
                }
                return null;
            },
        );
    },

    sweepExpired() {
        const now = Date.now();
        commit((s) => {
            let next = s;
            const sessions = s.sessions.map((x) => {
                if (x.status === 'menunggu' && (now > x.respondBy || now > x.startAt)) {
                    if (x.menteeId === ME_ID) {
                        next = tambahNotif(next, 'mentee', 'koin', `Pengajuan ${x.topik} kedaluwarsa`, `${x.mentorNama} tidak merespons. Koin dikembalikan 100%.`);
                    }
                    return { ...x, status: 'kedaluwarsa', refund: x.escrow ?? HARGA_SESI_DEFAULT, closedAt: now };
                }
                return x;
            });
            return sessions.some((x, i) => x !== s.sessions[i]) ? { ...next, sessions } : s;
        });
    },

    simulateMentorReply(id, accept) {
        if (accept) {
            const kode = Math.random().toString(36).slice(2, 5) + '-' + Math.random().toString(36).slice(2, 6) + '-' + Math.random().toString(36).slice(2, 5);
            this.acceptSession(id, `https://meet.google.com/${kode}`);
        } else {
            this.rejectSession(id, 'Mentor belum bisa pada jadwal ini.');
        }
    },

    completeSession(id) {
        commit((s) => {
            const idx = s.sessions.findIndex((x) => x.id === id);
            if (idx === -1 || s.sessions[idx].status !== 'dikonfirmasi') return s;
            const sesi = { ...s.sessions[idx], status: 'selesai', closedAt: Date.now(), reviewed: false };
            const sessions = s.sessions.slice();
            sessions[idx] = sesi;
            let next = { ...s, sessions };
            if (sesi.menteeId === ME_ID) {
                next = {
                    ...next,
                    gamification: tandaiAktif({
                        ...next.gamification,
                        xpLog: [...next.gamification.xpLog, { id: `sesi-${id}`, label: `Sesi ${sesi.topik} selesai`, xp: XP_SESI_SELESAI, at: Date.now() }],
                    }),
                };
            }
            return tambahNotif(
                next,
                sesi.mentorId === ME_ID ? 'mentor' : 'mentee',
                'kalender',
                `Sesi ${sesi.topik} selesai`,
                sesi.mentorId === ME_ID ? 'Pendapatan sesi dicatat ke saldo payout.' : `+${XP_SESI_SELESAI} XP. Jangan lupa beri ulasan untuk mentormu.`,
            );
        });
    },

    markAttended(id) {
        ubahSesi(id, (x) => (x.hadir ? x : { ...x, hadir: true, hadirAt: Date.now() }));
        commit((s) => ({ ...s, gamification: tandaiAktif(s.gamification) }));
    },

    reportNoShow(id) {
        ubahSesi(id, (x) => (x.status === 'dikonfirmasi' ? { ...x, noShowReported: true, noShowAt: Date.now() } : x));
    },

    addReview({ sessionId, rating, text }) {
        commit((s) => {
            const sesi = s.sessions.find((x) => x.id === sessionId);
            if (!sesi || sesi.status !== 'selesai' || sesi.reviewed) return s;
            const ulasan = {
                id: newId('rv'),
                sessionId,
                direction: 'mentee->mentor',
                mentorId: sesi.mentorId,
                mentorNama: sesi.mentorNama,
                menteeNama: sesi.menteeNama,
                rating,
                text: (text || '').trim(),
                createdAt: Date.now(),
                status: 'normal',
            };
            const sessions = s.sessions.map((x) => (x.id === sessionId ? { ...x, reviewed: true } : x));
            return {
                ...s,
                sessions,
                reviews: [ulasan, ...s.reviews],
                gamification: tandaiAktif({
                    ...s.gamification,
                    xpLog: [...s.gamification.xpLog, { id: `ulasan-${sessionId}`, label: 'Mengirim ulasan', xp: XP_ULASAN, at: Date.now() }],
                }),
            };
        });
    },

    reportReview(id) {
        commit((s) => ({
            ...s,
            reviews: s.reviews.map((r) => (r.id === id && r.status === 'normal' ? { ...r, status: 'dilaporkan' } : r)),
        }));
    },

    claimMission(id) {
        commit((s) => {
            const g = s.gamification;
            const target = g.missions.find((m) => m.id === id);
            if (!target || target.claimed) return s;
            return {
                ...s,
                gamification: tandaiAktif({ ...g, missions: g.missions.map((m) => (m.id === id ? { ...m, claimed: true } : m)) }),
            };
        });
    },

    claimAllMissions() {
        commit((s) => ({
            ...s,
            gamification: tandaiAktif({ ...s.gamification, missions: s.gamification.missions.map((m) => ({ ...m, claimed: true })) }),
        }));
    },

    claimChest() {
        commit((s) => {
            const g = s.gamification;
            if (g.chestClaimed || !g.missions.every((m) => m.claimed)) return s;
            return { ...s, gamification: tandaiAktif({ ...g, chestClaimed: true }) };
        });
    },

    saveQuizResult(quizId, res) {
        commit((s) => {
            const g = s.gamification;
            if (g.quizResults[quizId]) return s;
            return {
                ...s,
                gamification: tandaiAktif({ ...g, quizResults: { ...g.quizResults, [quizId]: { ...res, at: Date.now() } } }),
            };
        });
    },

    resetGamification() {
        commit((s) => ({
            ...s,
            gamification: { ...s.gamification, missions: MISI_AWAL.map((m) => ({ ...m })), chestClaimed: false, quizResults: {}, xpLog: [], activeDays: [] },
        }));
    },

    saveProfile(role, data) {
        const key = role === 'mentor' ? 'mentor' : 'mentee';
        commit((s) => ({
            ...s,
            profiles: { ...s.profiles, [key]: { ...s.profiles[key], ...data, updatedAt: Date.now() } },
        }));
    },

    markProfileSynced(role) {
        const key = role === 'mentor' ? 'mentor' : 'mentee';
        commit((s) => ({
            ...s,
            profiles: { ...s.profiles, [key]: { ...s.profiles[key], syncedAt: Date.now() } },
        }));
    },

    saveAvailability(slots) {
        commit((s) => ({ ...s, availability: { ...s.availability, mentor: slots } }));
    },

    submitVerification(data) {
        const email = String(data.applicantEmail || '').trim();
        if (!email) return { ok: false, error: 'Email pemohon tidak diketahui.' };
        const ada = verifikasiPelamar(getDb(), email);
        if (ada) {
            if (ada.status === 'menunggu') return { ok: false, error: 'Pengajuanmu masih menunggu tinjauan admin.' };
            if (ada.status === 'disetujui') return { ok: false, error: 'Akunmu sudah terverifikasi sebagai Mentor.' };
            if (ada.status === 'terkunci' || ada.rejectCount >= BATAS_PENGAJUAN_VERIFIKASI) {
                return { ok: false, error: 'Batas pengajuan habis. Hanya System Administrator yang dapat membukanya kembali.' };
            }
        }
        const id = ada?.id ?? newId('vr');
        const rekam = {
            ...(ada || { rejectCount: 0 }),
            id,
            applicantEmail: email,
            applicantIsMe: data.applicantIsMe !== false,
            nama: data.nama,
            tipe: data.tipe,
            jurusan: data.jurusan || '-',
            nomorInduk: data.nomorInduk || '-',
            detailAkademik: data.detailAkademik || (data.tipe === 'mahasiswa' ? 'AKTIF' : 'LULUS'),
            ipk: data.ipk || '-',
            organisasi: data.organisasi || [],
            keahlian: data.keahlian || [],
            motivasi: data.motivasi || '',
            documents: data.documents || [],
            submittedAt: Date.now(),
            status: 'menunggu',
            catatan: '',
            reviewedAt: null,
            reviewedBy: '',
        };
        commit((s) => {
            const list = ada ? s.verifications.map((x) => (x.id === id ? rekam : x)) : [rekam, ...s.verifications];
            let next = { ...s, verifications: list };
            if (rekam.applicantIsMe) {
                next = tambahNotif(next, 'mentee', 'kalender', 'Berkas verifikasi mentor terkirim', 'Mentor Verifier akan meninjau CV dan dokumenmu.');
            }
            return next;
        });
        return { ok: true, id };
    },

    reviewVerification(id, aksi, catatan = '', reviewer = '') {
        commit((s) => {
            const x = s.verifications.find((v) => v.id === id);
            if (!x || x.status !== 'menunggu') return s;
            let baru;
            if (aksi === 'setuju') {
                baru = { ...x, status: 'disetujui', catatan: catatan || '', reviewedAt: Date.now(), reviewedBy: reviewer };
            } else {
                const jumlah = x.rejectCount + 1;
                baru = {
                    ...x,
                    rejectCount: jumlah,
                    status: jumlah >= BATAS_PENGAJUAN_VERIFIKASI ? 'terkunci' : 'ditolak',
                    catatan,
                    reviewedAt: Date.now(),
                    reviewedBy: reviewer,
                };
            }
            let next = { ...s, verifications: s.verifications.map((v) => (v.id === id ? baru : v)) };
            if (x.applicantIsMe) {
                next = tambahNotif(
                    next,
                    'mentee',
                    'bintang',
                    baru.status === 'disetujui' ? 'Verifikasi mentor disetujui' : 'Verifikasi mentor ditolak',
                    baru.status === 'disetujui'
                        ? 'Selamat! Kamu kini bisa beralih ke mode Mentor di halaman Profil.'
                        : baru.status === 'terkunci'
                        ? `Ditolak ke-${baru.rejectCount}: ${catatan}. Pengajuan terkunci sampai dibuka System Administrator.`
                        : `Catatan admin: ${catatan}. Kamu bisa mengirim ulang berkas.`,
                );
            }
            return next;
        });
    },

    reopenVerification(id, reviewer = '') {
        commit((s) => {
            const x = s.verifications.find((v) => v.id === id);
            if (!x || x.status !== 'terkunci') return s;
            const baru = { ...x, status: 'ditolak', rejectCount: 0, catatan: 'Dibuka kembali oleh System Administrator. Silakan kirim ulang berkas.', reviewedBy: reviewer, reviewedAt: Date.now() };
            return { ...s, verifications: s.verifications.map((v) => (v.id === id ? baru : v)) };
        });
    },

    markNotifRead(id) {
        commit((s) => ({ ...s, notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) }));
    },

    markAllNotifRead(role) {
        commit((s) => {
            if (!s.notifications.some((n) => n.role === role && !n.read)) return s;
            return { ...s, notifications: s.notifications.map((n) => (n.role === role ? { ...n, read: true } : n)) };
        });
    },

    reset() {
        state = buatDbAwal();
        tulisStorage(state);
        listeners.forEach((l) => l());
    },
};

export function sesiUntukPeran(database, role) {
    const peran = role === 'mentor' ? 'mentor' : 'mentee';
    const daftar = database.sessions.filter((x) => (peran === 'mentor' ? x.mentorId === ME_ID : x.menteeId === ME_ID));
    return daftar.slice().sort((a, b) => a.startAt - b.startAt);
}

export function sesiSelesaiBelumDiulas(database) {
    return database.sessions
        .filter((x) => x.menteeId === ME_ID && x.status === 'selesai' && !x.reviewed)
        .sort((a, b) => b.startAt - a.startAt);
}

export function sesiHariIni(database, role, now = Date.now()) {
    const hariIni = new Date(now);
    return sesiUntukPeran(database, role).filter((x) => {
        if (x.status !== 'dikonfirmasi') return false;
        const d = new Date(x.startAt);
        return sameDay(d, hariIni) && x.startAt + x.durationMin * MIN >= now;
    });
}

export function ringkasanMentor(database) {
    const ulasan = database.reviews.filter((r) => r.direction === 'mentee->me');
    const total = ulasan.length;
    const rata = total ? ulasan.reduce((a, r) => a + r.rating, 0) / total : 0;
    const distribusi = [5, 4, 3, 2, 1].map((star) => ({ star, count: ulasan.filter((r) => r.rating === star).length }));
    const bulanIni = new Date();
    const sesiSelesai = database.sessions.filter((x) => x.mentorId === ME_ID && x.status === 'selesai');
    const sesiBulanIni = database.sessions.filter((x) => {
        const d = new Date(x.startAt);
        return x.mentorId === ME_ID && ['selesai', 'dikonfirmasi'].includes(x.status) && d.getMonth() === bulanIni.getMonth() && d.getFullYear() === bulanIni.getFullYear();
    });
    return { ulasan, total, rata, distribusi, sesiSelesai: sesiSelesai.length, sesiBulanIni: sesiBulanIni.length };
}

export { MENTEES, mentorById, menteeById, kunciHari };
