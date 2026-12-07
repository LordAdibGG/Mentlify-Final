import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    User,
    Target,
    Lock,
    Pencil,
    Check,
    CheckCircle2,
    X,
    Plus,
    ArrowUpRight,
} from 'lucide-react';

import { db, useDb, ringkasanMentor, verifikasiPelamar } from '../../store/db.js';
import { useSession, refreshSessionProfile } from '../../api/session.js';
import { tokenStore } from '../../api/client.js';
import { getMe, listTopics, syncMyTopics, updateMenteeProfile, updateMentorProfile } from '../../api/profile.js';
import { Link } from 'react-router-dom';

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

const MAX_BIO = 500;

const DAFTAR_AVATAR = [
    { id: 1, foto: umrah01, nama: 'Avatar Mahasiswa 01' },
    { id: 2, foto: umrah02, nama: 'Avatar Mahasiswa 02' },
    { id: 3, foto: umrah03, nama: 'Avatar Mahasiswa 03' },
    { id: 4, foto: umrah04, nama: 'Avatar Mahasiswa 04' },
    { id: 5, foto: umrah05, nama: 'Avatar Mahasiswa 05' },
    { id: 6, foto: umrah06, nama: 'Avatar Mahasiswa 06' },
    { id: 7, foto: umrah07, nama: 'Avatar Mahasiswa 07' },
    { id: 8, foto: umrah08, nama: 'Avatar Mahasiswa 08' },
    { id: 9, foto: umrah09, nama: 'Avatar Mahasiswa 09' },
    { id: 10, foto: umrah10, nama: 'Avatar Mahasiswa 10' },
    { id: 11, foto: umrah11, nama: 'Avatar Mahasiswa 11' },
    { id: 12, foto: umrah12, nama: 'Avatar Mahasiswa 12' },
];

function AvatarBulat({ avatarId, ukuran = 'w-12 h-12', ukuranIkon = 24, bingkai = '' }) {
    const avatar = DAFTAR_AVATAR.find((a) => a.id === Number(avatarId));
    return (
        <div
            className={`${ukuran} ${bingkai} rounded-full overflow-hidden bg-white shrink-0 flex items-center justify-center shadow-inner`}
        >
            {avatar ? (
                <img
                    src={avatar.foto}
                    alt={avatar.nama}
                    className="h-full w-full object-cover object-center"
                />
            ) : (
                <User size={ukuranIkon} className="text-secondary/60" />
            )}
        </div>
    );
}

function JudulSeksi({ ikon: Ikon, eyebrow, judul }) {
    return (
        <div className="flex items-center gap-3">
            <div className="bg-lightBg rounded-xl p-2.5 text-secondary">
                <Ikon size={18} />
            </div>
            <div>
                <p className="text-[11px] font-bold text-secondary tracking-widest uppercase">{eyebrow}</p>
                <h3 className="text-lg font-extrabold text-primary leading-tight">{judul}</h3>
            </div>
        </div>
    );
}

function StatistikMentor({ topikCount, serverStats }) {
    const database = useDb();
    const ringkas = ringkasanMentor(database);
    const sesiSelesai = serverStats ? serverStats.completed_sessions : ringkas.sesiSelesai;
    const ratingTotal = serverStats ? serverStats.rating_count : ringkas.total;
    const ratingRata = serverStats ? Number(serverStats.rating_avg || 0) : ringkas.rata;

    const statistik = [
        { id: 'sesi', nilai: String(sesiSelesai), label: 'Sesi Selesai' },
        {
            id: 'rating',
            nilai: ratingTotal > 0 ? ratingRata.toFixed(2).replace('.', ',') : '—',
            label: ratingTotal > 0 ? `Rating (${ratingTotal} ulasan)` : 'Belum ada rating',
        },
        { id: 'topik', nilai: String(topikCount), label: 'Topik Dikuasai' },
    ];
    return (
        <div className="grid grid-cols-3 divide-x divide-white/20 rounded-2xl border border-white/20 bg-white/10 overflow-hidden">
            {statistik.map((stat) => (
                <div key={stat.id} className="px-4 py-3 text-center min-w-[104px]">
                    <p className="text-2xl font-bold text-white leading-none">{stat.nilai}</p>
                    <p className="text-xs text-accent mt-1.5">{stat.label}</p>
                </div>
            ))}
        </div>
    );
}

function HeaderProfil({ userRole, onGantiRole, isEditing, hasToken }) {
    const session = useSession();
    const database = useDb();
    const verif = verifikasiPelamar(database, session?.email);
    const statusVerif = hasToken ? session?.verificationStatus : verif?.status;
    const sudahMentor = Boolean(session?.mentorOk || statusVerif === 'disetujui');
    const teksStatus = {
        menunggu: 'Verifikasi mentor sedang ditinjau admin.',
        ditolak: 'Verifikasi ditolak. Kirim ulang berkas.',
        terkunci: 'Verifikasi terkunci. Hubungi System Administrator.',
    }[statusVerif] || 'Ingin jadi Mentor? Verifikasi dulu dengan dokumenmu.';
    const daftarRole = [
        { id: 'mentor', label: 'Mentor' },
        { id: 'mentee', label: 'Mentee' },
    ];

    return (
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
            <div>
                <p className="text-[11px] font-bold text-secondary tracking-widest uppercase">
                    Identitas Akun
                </p>
                <h1 className="text-3xl font-extrabold text-primary mt-1">Profil Utama</h1>
                <p className="text-sm text-slate-500 mt-1">
                    Avatar, profil akademik, dan topik bimbingan Anda dalam satu tampilan.
                </p>
            </div>

            {!isEditing && (
                <div className="flex flex-wrap items-center gap-3">
                    <span className="text-xs font-bold text-slate-500 tracking-wider uppercase">Mode Akun</span>
                    <div className="flex items-center rounded-full border border-accent bg-white p-1 shadow-sm">
                        {daftarRole.map((role) => {
                            const isAktif = userRole === role.id;
                            return (
                                <button
                                    key={role.id}
                                    type="button"
                                    onClick={() => onGantiRole(role.id)}
                                    className={`rounded-full px-5 py-1.5 text-sm font-bold transition-all duration-200 ${isAktif
                                            ? 'bg-secondary text-white shadow-sm hover:brightness-110'
                                            : 'text-slate-500 hover:text-secondary'
                                        }`}
                                >
                                    {role.label}
                                </button>
                            );
                        })}
                    </div>
                    {!sudahMentor && (
                        <Link
                            to={userRole === 'mentor' ? '/mentor/verifikasi' : '/mentee/verifikasi-mentor'}
                            className="rounded-full border border-secondary/40 bg-white px-3 py-1.5 text-xs font-bold text-secondary hover:bg-secondary/10"
                        >
                            {teksStatus}
                        </Link>
                    )}
                </div>
            )}
        </div>
    );
}

function FormBiodata({ userRole, isEditing, onStartEdit, onEndEdit }) {
    const database = useDb();
    const session = useSession();
    const hasToken = !!tokenStore.get() && !session?.demo;
    const kunciProfil = userRole === 'mentor' ? 'mentor' : 'mentee';
    const localProfil = database.profiles[kunciProfil];
    const isMentor = userRole === 'mentor';

    const [serverProfil, setServerProfil] = useState(null);
    const [rateLimits, setRateLimits] = useState({ min: 5, max: 100 });
    const [allTopics, setAllTopics] = useState([]);
    const [loadingServer, setLoadingServer] = useState(hasToken);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');

    const muatProfilServer = useCallback(async () => {
        if (!hasToken) return;
        try {
            const [meRes, topicList] = await Promise.all([getMe(kunciProfil), listTopics()]);
            const u = meRes?.user || {};
            const p = meRes?.profile || {};
            const topics = Array.isArray(p.topics) ? p.topics : [];
            setAllTopics(Array.isArray(topicList) ? topicList : []);
            if (meRes?.rate_limits) {
                setRateLimits({
                    min: Math.max(1, Number(meRes.rate_limits.min ?? 5)),
                    max: Math.max(1, Number(meRes.rate_limits.max ?? 100)),
                });
            }
            setServerProfil({
                id: u.id,
                nama: u.name || '',
                email: u.email || '',
                prodi: u.prodi || '',
                bio: p.bio || '',
                avatarId: u.avatar_id ?? null,
                mentorType: p.mentor_type || 'mahasiswa',
                ratePerSession: p.rate_per_session || 15,
                topik: topics.map((t) => t.name),
                topikIds: topics.map((t) => t.id),
                completed_sessions: p.completed_sessions || 0,
                rating_count: p.rating_count || 0,
                rating_avg: p.rating_avg || 0,
                syncedAt: Date.now(),
            });
        } catch {
        } finally {
            setLoadingServer(false);
        }
    }, [hasToken, kunciProfil]);

    useEffect(() => {
        if (hasToken) muatProfilServer();
    }, [hasToken, muatProfilServer]);

    const profil = hasToken
        ? (serverProfil || {
            nama: session?.name || '',
            email: session?.email || '',
            prodi: '',
            bio: '',
            avatarId: null,
            mentorType: 'mahasiswa',
            ratePerSession: 15,
            topik: [],
            topikIds: [],
        })
        : localProfil;

    const [draft, setDraft] = useState(profil);
    const [selectedJurusan, setSelectedJurusan] = useState('');
    const [tampilInputTopik, setTampilInputTopik] = useState(false);
    const [topikBaru, setTopikBaru] = useState('');
    const [tersimpan, setTersimpan] = useState(false);

    const jurusanList = useMemo(() => {
        const set = new Set(allTopics.map((t) => t.category).filter(Boolean));
        return Array.from(set);
    }, [allTopics]);

    const activeJurusan =
        selectedJurusan && jurusanList.includes(selectedJurusan)
            ? selectedJurusan
            : jurusanList.includes(draft.prodi)
                ? draft.prodi
                : jurusanList[0] || '';

    const activeJurusanTopics = useMemo(
        () => allTopics.filter((t) => t.category === activeJurusan),
        [allTopics, activeJurusan]
    );

    const selectedTopicObjects = useMemo(() => {
        const idSet = new Set(draft.topikIds || []);
        return allTopics.filter((t) => idSet.has(t.id));
    }, [allTopics, draft.topikIds]);

    useEffect(() => {
        if (!isEditing) {
            setDraft(profil);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [serverProfil, isEditing]);

    const rateNum = Number(draft.ratePerSession);
    const rateValid =
        !isMentor ||
        !hasToken ||
        (Number.isInteger(rateNum) && rateNum >= rateLimits.min && rateNum <= rateLimits.max);

    const formValid = hasToken
        ? draft.nama.trim() !== '' && (draft.topikIds?.length || 0) <= 10 && rateValid
        : draft.nama.trim() !== '' && draft.email.trim() !== '';

    const profilLengkapMisi = hasToken
        ? draft.nama.trim() !== '' && draft.prodi.trim() !== '' && Boolean(draft.avatarId) && draft.bio.trim() !== '' && (draft.topikIds?.length || 0) > 0
        : true;

    const mulaiEdit = () => {
        setDraft(profil);
        setTampilInputTopik(false);
        setTopikBaru('');
        setTersimpan(false);
        setSaveError('');
        if (onStartEdit) onStartEdit();
    };

    const batalEdit = () => {
        setDraft(profil);
        setTampilInputTopik(false);
        setTopikBaru('');
        setSaveError('');
        if (onEndEdit) onEndEdit();
    };

    const simpanPerubahan = async () => {
        if (!formValid || saving) return;
        setSaveError('');

        if (hasToken) {
            setSaving(true);
            try {
                const payload = {
                    name: draft.nama.trim(),
                    bio: draft.bio.trim(),
                    prodi: draft.prodi.trim() || null,
                };
                if (draft.avatarId) {
                    payload.avatar_id = Number(draft.avatarId);
                }
                if (isMentor) {
                    payload.rate_per_session = Number(draft.ratePerSession || 15);
                    await updateMentorProfile(payload);
                } else {
                    await updateMenteeProfile(payload);
                }
                await syncMyTopics(draft.topikIds || [], kunciProfil);
                await Promise.all([muatProfilServer(), refreshSessionProfile()]);
                if (onEndEdit) onEndEdit();
                setTersimpan(true);
                setTimeout(() => setTersimpan(false), 6000);
            } catch (err) {
                setSaveError(err?.message || 'Gagal menyimpan profil ke server.');
            } finally {
                setSaving(false);
            }
            return;
        }

        db.saveProfile(kunciProfil, {
            nama: draft.nama.trim(),
            email: draft.email.trim(),
            prodi: draft.prodi.trim(),
            bio: draft.bio,
            avatarId: draft.avatarId,
            topik: draft.topik,
        });
        setTampilInputTopik(false);
        setTopikBaru('');
        if (onEndEdit) onEndEdit();
        setTersimpan(true);
        setTimeout(() => setTersimpan(false), 6000);
    };

    const ubahField = (field, nilai) => setDraft((prev) => ({ ...prev, [field]: nilai }));

    const toggleServerTopic = (topic) => {
        setDraft((prev) => {
            const ids = prev.topikIds || [];
            const exists = ids.includes(topic.id);
            if (!exists && ids.length >= 10) {
                return prev;
            }
            const nextIds = exists ? ids.filter((id) => id !== topic.id) : [...ids, topic.id];
            const nextNames = allTopics.filter((t) => nextIds.includes(t.id)).map((t) => t.name);
            return { ...prev, topikIds: nextIds, topik: nextNames };
        });
    };

    const hapusTopik = (topik) =>
        setDraft((prev) => ({ ...prev, topik: prev.topik.filter((t) => t !== topik) }));

    const tambahTopik = () => {
        const bersih = topikBaru.trim();
        if (bersih === '' || draft.topik.includes(bersih)) {
            setTopikBaru('');
            return;
        }
        setDraft((prev) => ({ ...prev, topik: [...prev.topik, bersih] }));
        setTopikBaru('');
        setTampilInputTopik(false);
    };

    const kelasInputBanner =
        'w-full rounded-lg bg-sky-50 text-slate-700 text-sm px-4 py-2.5 border border-transparent focus:border-accent focus:outline-none transition-all duration-200';

    if (loadingServer) {
        return (
            <div className="bg-white rounded-3xl border border-accent/70 p-8 text-center text-sm font-semibold text-slate-500">
                Memuat profil akun...
            </div>
        );
    }

    return (
        <div className="space-y-3">
            {tersimpan && (
                <div className="flex">
                    <span className="rounded-full bg-secondary text-white px-3 py-1 text-xs font-semibold flex items-center gap-1 shadow-sm">
                        <CheckCircle2 size={14} />
                        Perubahan profil berhasil disimpan
                    </span>
                </div>
            )}

            {saveError && (
                <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                    {saveError}
                </div>
            )}

            <div className="bg-white rounded-3xl border border-accent/70 shadow-sm overflow-hidden transition-all duration-200">
                <div className="relative bg-secondary text-white px-6 py-7 overflow-hidden">
                    <div className="absolute -top-20 -right-12 w-56 h-56 rounded-full border-[32px] border-white/10 pointer-events-none" />

                    <div
                        className={`relative flex flex-col lg:flex-row gap-5 ${isEditing ? 'lg:items-start' : 'lg:items-center'}`}
                    >
                        <AvatarBulat
                            avatarId={isEditing ? draft.avatarId : profil.avatarId}
                            ukuran="w-28 h-28"
                            ukuranIkon={48}
                            bingkai="border-4 border-accent shadow-md"
                        />

                        {!isEditing ? (
                            <div className="flex-1 min-w-0">
                                <p className="text-[11px] font-bold text-accent tracking-widest uppercase">
                                    {profil.id ? `Mentlify #${String(profil.id).padStart(2, '0')}` : 'Mentlify #01'}
                                </p>
                                <h2 className="text-3xl font-light mt-0.5">{profil.nama || 'Nama belum diisi'}</h2>
                                <div className="flex flex-wrap items-center gap-3 mt-2">
                                    <span className="rounded-full bg-lightBg text-secondary px-3 py-1 text-xs font-semibold inline-flex items-center gap-1">
                                        <Check size={12} />
                                        {isMentor ? 'Mentor Terverifikasi' : 'Mahasiswa Terverifikasi'}
                                    </span>
                                    <span className="text-sm font-semibold">
                                        {profil.prodi ? profil.prodi : <span className="text-white/70 italic">Program studi belum diisi</span>}
                                    </span>
                                </div>
                                <p className="text-sm mt-3 text-white/90">{profil.email}</p>
                            </div>
                        ) : (
                            <div className="flex-1 min-w-0 grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-semibold text-accent mb-1">Nama Lengkap</label>
                                    <input
                                        type="text"
                                        value={draft.nama}
                                        onChange={(e) => ubahField('nama', e.target.value)}
                                        className={kelasInputBanner}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-accent mb-1">Email UMRAH</label>
                                    <input
                                        type="email"
                                        value={draft.email}
                                        disabled={hasToken}
                                        onChange={(e) => ubahField('email', e.target.value)}
                                        className={`${kelasInputBanner} ${hasToken ? 'opacity-75 cursor-not-allowed' : ''}`}
                                    />
                                </div>
                                <div className={isMentor && hasToken ? '' : 'md:col-span-2'}>
                                    <label className="block text-xs font-semibold text-accent mb-1">Program Studi</label>
                                    {hasToken && jurusanList.length > 0 ? (
                                        <select
                                            value={draft.prodi}
                                            onChange={(e) => ubahField('prodi', e.target.value)}
                                            className={`${kelasInputBanner} text-primary`}
                                        >
                                            <option value="">Pilih program studi</option>
                                            {draft.prodi && !jurusanList.includes(draft.prodi) && (
                                                <option value={draft.prodi}>{draft.prodi}</option>
                                            )}
                                            {jurusanList.map((j) => (
                                                <option key={j} value={j}>
                                                    {j}
                                                </option>
                                            ))}
                                        </select>
                                    ) : (
                                        <input
                                            type="text"
                                            value={draft.prodi}
                                            onChange={(e) => ubahField('prodi', e.target.value)}
                                            placeholder="Masukkan program studi"
                                            className={kelasInputBanner}
                                        />
                                    )}
                                </div>
                                {isMentor && hasToken && (
                                    <div>
                                        <label className="block text-xs font-semibold text-accent mb-1">
                                            Tarif per Sesi ({rateLimits.min}–{rateLimits.max} Koin)
                                        </label>
                                        <input
                                            type="number"
                                            min={rateLimits.min}
                                            max={rateLimits.max}
                                            value={draft.ratePerSession ?? 15}
                                            onChange={(e) => ubahField('ratePerSession', e.target.value)}
                                            className={kelasInputBanner}
                                        />
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="flex flex-col items-stretch lg:items-end gap-3 lg:self-start shrink-0">
                            {isMentor && (
                                <StatistikMentor
                                    topikCount={profil.topik?.length || 0}
                                    serverStats={hasToken ? serverProfil : null}
                                />
                            )}

                            {!isEditing ? (
                                <button
                                    type="button"
                                    onClick={mulaiEdit}
                                    className="self-start lg:self-end rounded-full border border-white/70 text-white bg-white/10 hover:bg-white/20 font-medium px-4 py-2 text-sm flex items-center justify-center gap-2 transition-all duration-200"
                                >
                                    Edit Profil
                                    <Pencil size={14} />
                                </button>
                            ) : (
                                <div className="flex items-center gap-2 self-start lg:self-end">
                                    <button
                                        type="button"
                                        onClick={batalEdit}
                                        className="rounded-full bg-primary/40 hover:bg-primary/60 text-white font-bold px-5 py-2 text-sm transition-all duration-200"
                                    >
                                        Batal
                                    </button>
                                    <button
                                        type="button"
                                        onClick={simpanPerubahan}
                                        disabled={!formValid || saving}
                                        className={`rounded-full font-bold px-5 py-2 text-sm transition-all duration-200 ${formValid && !saving
                                            ? 'bg-white text-secondary hover:brightness-95 shadow-sm'
                                            : 'bg-slate-200 text-slate-400 cursor-not-allowed select-none'
                                            }`}
                                    >
                                        {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>

                    {isEditing && (
                        <div className="relative mt-5 pt-5 border-t border-white/20 flex flex-col lg:flex-row lg:items-center gap-4">
                            <div className="lg:w-44 shrink-0">
                                <p className="text-sm font-bold">Pilih foto avatar</p>
                                <p className="text-xs text-white/80 mt-1">Gunakan salah satu dari 12 foto profil resmi mahasiswa UMRAH.</p>
                            </div>
                            <div className="flex flex-wrap gap-2.5">
                                {DAFTAR_AVATAR.map((avatar) => {
                                    const terpilih = Number(draft.avatarId) === avatar.id;
                                    return (
                                        <button
                                            key={avatar.id}
                                            type="button"
                                            onClick={() => ubahField('avatarId', avatar.id)}
                                            aria-label={`Pilih ${avatar.nama}`}
                                            className={`relative rounded-full p-0.5 transition-all duration-200 hover:scale-110 ${terpilih
                                                    ? 'ring-4 ring-accent shadow-md scale-105'
                                                    : 'opacity-85 hover:opacity-100 hover:ring-2 hover:ring-white/80'
                                                }`}
                                        >
                                            <AvatarBulat avatarId={avatar.id} ukuran="w-12 h-12" />
                                            {terpilih && (
                                                <span className="absolute -top-1 -right-1 rounded-full bg-secondary text-white w-5 h-5 flex items-center justify-center border-2 border-white shadow">
                                                    <Check size={11} strokeWidth={3} />
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>

                <div className="px-6 py-6 border-b border-slate-100">
                    <JudulSeksi ikon={User} eyebrow="Tentang Saya" judul="Bio Singkat" />

                    {!isEditing ? (
                        <p className="text-sm md:text-base text-slate-600 mt-4 leading-relaxed">
                            {profil.bio ? profil.bio : <span className="text-slate-400 italic">Bio belum diisi. Klik "Edit Profil" untuk melengkapi bio kamu.</span>}
                        </p>
                    ) : (
                        <div className="mt-4">
                            <textarea
                                value={draft.bio}
                                maxLength={MAX_BIO}
                                rows={4}
                                placeholder={isMentor ? 'Ceritakan pengalaman dan bidang yang bisa kamu ajarkan...' : 'Ceritakan tujuan belajar dan mata kuliah yang ingin kamu pelajari...'}
                                onChange={(e) => ubahField('bio', e.target.value)}
                                className="w-full rounded-xl border border-secondary bg-lightBg text-slate-700 text-sm px-4 py-3 focus:outline-none focus:border-secondary resize-none transition-all duration-200"
                            />
                            <p className="text-xs text-slate-500 text-right mt-2">
                                {draft.bio.length}/{MAX_BIO} karakter
                            </p>
                        </div>
                    )}
                </div>

                <div className="px-6 py-6">
                    <JudulSeksi
                        ikon={Target}
                        eyebrow={isMentor ? 'Topik Bimbingan' : 'Minat Belajar'}
                        judul={isMentor ? 'Topik yang Dikuasai' : 'Topik yang Diminati'}
                    />

                    {!isEditing ? (
                        <div className="flex flex-wrap items-center gap-2 mt-4">
                            {(profil.topik || []).length === 0 ? (
                                <p className="text-sm text-slate-400 italic">
                                    Belum ada topik dipilih. Klik "Edit Profil" untuk memilih topik.
                                </p>
                            ) : (
                                (profil.topik || []).map((topik) => (
                                    <span
                                        key={topik}
                                        className="rounded-full bg-secondary text-white px-3.5 py-1.5 text-sm font-semibold inline-flex items-center gap-1.5"
                                    >
                                        {topik}
                                    </span>
                                ))
                            )}
                        </div>
                    ) : hasToken ? (
                        <div className="mt-4 space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex-1">
                                    <label htmlFor="profil-jurusan-minat" className="block text-xs font-bold text-primary mb-1">
                                        Pilih Jurusan untuk Melihat Topik
                                    </label>
                                    <select
                                        id="profil-jurusan-minat"
                                        value={activeJurusan}
                                        onChange={(e) => setSelectedJurusan(e.target.value)}
                                        className="w-full rounded-xl border border-accent bg-lightBg px-3.5 py-2 text-sm font-medium text-primary focus:border-secondary focus:outline-none"
                                    >
                                        {jurusanList.map((j) => (
                                            <option key={j} value={j}>
                                                {j}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="shrink-0 sm:self-end">
                                    <span
                                        className={`inline-flex items-center rounded-full px-3.5 py-2 text-xs font-bold ${
                                            selectedTopicObjects.length >= 10
                                                ? 'bg-amber-100 text-amber-800'
                                                : 'bg-lightBg text-secondary'
                                        }`}
                                    >
                                        Dipilih: {selectedTopicObjects.length} / 10 topik
                                    </span>
                                </div>
                            </div>

                            {selectedTopicObjects.length > 0 && (
                                <div className="rounded-xl bg-lightBg/70 border border-accent/60 p-3">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-secondary mb-2">
                                        Topik Terpilih ({selectedTopicObjects.length}/10)
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {selectedTopicObjects.map((t) => (
                                            <span
                                                key={t.id}
                                                className="rounded-full bg-secondary text-white px-3 py-1 text-xs font-semibold inline-flex items-center gap-1.5"
                                            >
                                                {t.name}
                                                <button
                                                    type="button"
                                                    onClick={() => toggleServerTopic(t)}
                                                    aria-label={`Hapus topik ${t.name}`}
                                                    className="rounded-full hover:bg-white/20"
                                                >
                                                    <X size={12} />
                                                </button>
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div>
                                <p className="text-xs font-semibold text-slate-500 mb-2">
                                    Topik inti jurusan {activeJurusan}:
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    {activeJurusanTopics.map((t) => {
                                        const aktif = (draft.topikIds || []).includes(t.id);
                                        const penuh = !aktif && (draft.topikIds?.length || 0) >= 10;
                                        return (
                                            <button
                                                key={t.id}
                                                type="button"
                                                disabled={penuh}
                                                onClick={() => toggleServerTopic(t)}
                                                className={`rounded-full px-3.5 py-1.5 text-sm font-semibold inline-flex items-center gap-1.5 transition-all duration-200 ${
                                                    aktif
                                                        ? 'bg-secondary text-white shadow-sm'
                                                        : penuh
                                                            ? 'border border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                                                            : 'border border-accent bg-lightBg text-primary hover:border-secondary'
                                                }`}
                                            >
                                                {aktif && <Check size={14} />}
                                                {t.name}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="flex flex-wrap items-center gap-2 mt-4">
                                {(draft.topik || []).map((topik) => (
                                    <span
                                        key={topik}
                                        className="rounded-full bg-secondary text-white px-3.5 py-1.5 text-sm font-semibold inline-flex items-center gap-1.5"
                                    >
                                        {topik}
                                        <button
                                            type="button"
                                            onClick={() => hapusTopik(topik)}
                                            aria-label={`Hapus topik ${topik}`}
                                            className="rounded-full hover:bg-white/20 transition-all duration-200"
                                        >
                                            <X size={14} />
                                        </button>
                                    </span>
                                ))}
                            </div>

                            <div className="mt-3">
                                {tampilInputTopik ? (
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="text"
                                            autoFocus
                                            value={topikBaru}
                                            placeholder="Nama topik baru"
                                            onChange={(e) => setTopikBaru(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') tambahTopik();
                                            }}
                                            className="rounded-full border border-secondary bg-white px-4 py-1.5 text-sm text-slate-700 focus:outline-none transition-all duration-200"
                                        />
                                        <button
                                            type="button"
                                            onClick={tambahTopik}
                                            className="rounded-full bg-secondary hover:brightness-110 text-white font-medium px-4 py-1.5 text-sm transition-all duration-200 shadow-sm"
                                        >
                                            Tambah
                                        </button>
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => setTampilInputTopik(true)}
                                        className="rounded-full border border-dashed border-secondary text-secondary bg-white hover:bg-secondary/10 font-bold px-3.5 py-1.5 text-sm inline-flex items-center gap-1.5 transition-all duration-200"
                                    >
                                        <Plus size={14} />
                                        Tambah Topik
                                    </button>
                                )}
                            </div>
                        </>
                    )}

                    {isEditing && hasToken && !formValid && (
                        <p className="text-xs font-semibold text-amber-700 mt-3">
                            {!rateValid
                                ? `Tarif per sesi harus bilangan bulat antara ${rateLimits.min} hingga ${rateLimits.max} Koin.`
                                : 'Nama wajib diisi dan maksimal 10 topik yang dapat dipilih.'}
                        </p>
                    )}

                    {isEditing && hasToken && formValid && !profilLengkapMisi && (
                        <p className="text-xs font-semibold text-secondary mt-3">
                            Tips: Lengkapi Program Studi, Avatar, Bio, dan minimal 1 topik untuk otomatis menyelesaikan Misi Profil.
                        </p>
                    )}

                    <p className="text-xs text-slate-500 mt-4">Digunakan untuk rekomendasi sistem dan misi profil otomatis.</p>
                </div>
            </div>
        </div>
    );
}

function KartuPengaturan({ onBukaPengaturan }) {
    const bukaPengaturan = () => {
        if (onBukaPengaturan) {
            onBukaPengaturan();
        }
    };

    return (
        <div className="bg-white rounded-2xl border border-accent/70 p-5 shadow-sm hover:border-accent transition-all duration-200 flex items-center justify-between gap-4">
            <div className="flex items-center gap-4">
                <div className="bg-lightBg rounded-xl p-3 text-secondary">
                    <Lock size={18} />
                </div>
                <div>
                    <h3 className="text-base font-bold text-primary">Keamanan Akun</h3>
                    <p className="text-sm text-slate-500 mt-0.5">Kelola kata sandi dan penghapusan akun</p>
                </div>
            </div>

            <button
                type="button"
                onClick={bukaPengaturan}
                className="rounded-full border border-secondary text-secondary bg-white hover:bg-secondary/10 font-medium px-4 py-2 text-sm flex items-center justify-center gap-1.5 transition-all duration-200 shrink-0"
            >
                Buka Pengaturan
                <ArrowUpRight size={14} />
            </button>
        </div>
    );
}

export default function ProfilData({ onBukaPengaturan, userRole: externalRole, onGantiRole }) {
    const session = useSession();
    const hasToken = !!tokenStore.get() && !session?.demo;
    const [internalRole, setInternalRole] = useState(externalRole || 'mentee');
    const [isEditing, setIsEditing] = useState(false);
    const userRole = externalRole ?? internalRole;

    const gantiRole = (role) => {
        setInternalRole(role);
        if (onGantiRole) onGantiRole(role);
    };

    return (
        <div className="bg-lightBg min-h-screen px-4 py-6 md:px-8">
            <div className="max-w-5xl mx-auto space-y-6">
                <HeaderProfil userRole={userRole} onGantiRole={gantiRole} isEditing={isEditing} hasToken={hasToken} />
                <FormBiodata
                    userRole={userRole}
                    isEditing={isEditing}
                    onStartEdit={() => setIsEditing(true)}
                    onEndEdit={() => setIsEditing(false)}
                />
                <KartuPengaturan onBukaPengaturan={onBukaPengaturan} />
            </div>
        </div>
    );
}
