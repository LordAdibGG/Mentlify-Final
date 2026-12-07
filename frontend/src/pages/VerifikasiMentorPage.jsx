import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    AlertCircle,
    ArrowLeft,
    BadgeCheck,
    Check,
    Clock,
    FileText,
    Lock,
    RefreshCw,
    ShieldCheck,
    UploadCloud,
    X,
    XCircle,
} from 'lucide-react';
import { useSession, refreshSessionProfile } from '../api/session.js';
import { tokenStore } from '../api/client.js';
import { getMyVerification, submitMentorVerification } from '../api/verification.js';
import { saveFile } from '../api/fileStore.js';
import { BATAS_PENGAJUAN_VERIFIKASI, db, useDb, verifikasiPelamar } from '../store/db.js';

const MAX_BYTES = 5 * 1024 * 1024;
const FORMAT_OK = /\.(pdf|jpe?g|png)$/i;

const ukuranTeks = (b) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const waktuTeks = (ms) =>
    new Date(ms).toLocaleString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const daftar = (teks, pemisah) => teks.split(pemisah).map((x) => x.trim()).filter(Boolean);

const INPUT =
    'mt-1.5 w-full rounded-xl border border-slate-200 bg-lightBg/60 px-4 py-2.5 text-sm text-primary transition focus:border-secondary focus:bg-white focus:outline-none';

function Field({ label, hint, error, children, htmlFor }) {
    return (
        <div>
            <label htmlFor={htmlFor} className="text-sm font-bold text-primary">{label}</label>
            {children}
            {hint && !error && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
            {error && <p role="alert" className="mt-1 text-xs font-semibold text-red-500">{error}</p>}
        </div>
    );
}

function FilePicker({ id, label, required, file, onPick, onRemove, error }) {
    const ref = useRef(null);
    return (
        <div>
            <p className="text-sm font-bold text-primary">
                {label} {required ? <span className="text-red-500">*</span> : <span className="font-normal text-slate-400">(opsional)</span>}
            </p>
            {file ? (
                <div className="mt-1.5 flex items-center gap-3 rounded-xl border border-accent bg-accent/10 p-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-secondary">
                        <FileText className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-primary">{file.name}</span>
                        <span className="block text-xs text-slate-500">{ukuranTeks(file.size)}</span>
                    </span>
                    <button
                        type="button"
                        aria-label={`Hapus ${label}`}
                        onClick={onRemove}
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-red-200 bg-white text-red-400 hover:bg-red-50"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
            ) : (
                <button
                    type="button"
                    onClick={() => ref.current?.click()}
                    className="mt-1.5 flex w-full items-center gap-3 rounded-xl border-2 border-dashed border-accent bg-lightBg/50 p-3.5 text-left transition hover:border-secondary"
                >
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white text-secondary shadow-sm">
                        <UploadCloud className="h-5 w-5" />
                    </span>
                    <span>
                        <span className="block text-sm font-semibold text-primary">Pilih berkas {label}</span>
                        <span className="block text-xs text-slate-500">PDF, JPG, PNG · maks 5 MB</span>
                    </span>
                </button>
            )}
            <input
                id={id}
                ref={ref}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                className="hidden"
                onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onPick(f);
                    e.target.value = '';
                }}
            />
            {error && <p role="alert" className="mt-1 text-xs font-semibold text-red-500">{error}</p>}
        </div>
    );
}

function KartuStatus({ tone, Icon, judul, children }) {
    const warna = {
        info: 'border-amber-200 bg-amber-50 text-amber-900',
        ok: 'border-emerald-200 bg-emerald-50 text-emerald-900',
        bad: 'border-red-200 bg-red-50 text-red-800',
    }[tone];
    return (
        <div role="status" className={`mt-6 rounded-2xl border p-5 ${warna}`}>
            <p className="flex items-center gap-2 text-base font-extrabold">
                <Icon className="h-5 w-5" /> {judul}
            </p>
            <div className="mt-2 text-sm">{children}</div>
        </div>
    );
}

export default function VerifikasiMentorPage({ onSwitchToMentor }) {
    const session = useSession();
    const database = useDb();
    const hasToken = !!tokenStore.get() && !session?.demo && (session?.role === 'mentor' || session?.role === 'mentee');
    const email = session?.email || '';
    const nama = session?.name || database.profiles?.mentee?.nama || 'Calon Mentor';

    const [serverVerif, setServerVerif] = useState(null);
    const [loadingServer, setLoadingServer] = useState(hasToken);
    const rekam = verifikasiPelamar(database, email);

    const [form, setForm] = useState(() => ({
        tipe: rekam?.tipe || (/@([a-z0-9-]+\.)*umrah\.ac\.id$/i.test(email) ? 'mahasiswa' : 'alumni'),
        nomorInduk: rekam?.nomorInduk && rekam.nomorInduk !== '-' ? rekam.nomorInduk : '',
        jurusan: (rekam?.jurusan && rekam.jurusan !== '-' ? rekam.jurusan : '') || session?.prodi || '',
        detailAkademik: '',
        ipk: rekam?.ipk && rekam.ipk !== '-' ? rekam.ipk : '',
        organisasi: (rekam?.organisasi || []).join('\n'),
        keahlian: (rekam?.keahlian || []).join(', '),
        motivasi: rekam?.motivasi || '',
    }));
    const prefilledSubIdRef = useRef(null);
    const [files, setFiles] = useState({ cv: null, identitas: null, transkrip: null });
    const [errors, setErrors] = useState({});
    const [kirim, setKirim] = useState(false);
    const [galat, setGalat] = useState('');

    const muatStatusServer = useCallback(async () => {
        if (!hasToken) return;
        try {
            const res = await getMyVerification();
            setServerVerif(res);
            const sub = res?.latest_submission;
            if (sub && prefilledSubIdRef.current !== sub.id) {
                prefilledSubIdRef.current = sub.id;
                const rawDetail = (sub.detail_akademik || '').replace(/^(AKTIF\s*·\s*SEMESTER|LULUS\s*·)\s*/i, '').trim();
                setForm((f) => ({
                    tipe: sub.mentor_type || f.tipe,
                    nomorInduk: sub.nomor_induk || f.nomorInduk,
                    jurusan: sub.jurusan || f.jurusan || session?.prodi || '',
                    detailAkademik: rawDetail || f.detailAkademik,
                    ipk: sub.ipk !== null && sub.ipk !== undefined ? Number(sub.ipk).toFixed(2) : f.ipk,
                    organisasi: Array.isArray(sub.organisasi) && sub.organisasi.length > 0 ? sub.organisasi.join('\n') : f.organisasi,
                    keahlian: Array.isArray(sub.keahlian) && sub.keahlian.length > 0 ? sub.keahlian.join(', ') : f.keahlian,
                    motivasi: sub.motivasi || f.motivasi,
                }));
            } else if (!sub && session?.prodi) {
                setForm((f) => (f.jurusan ? f : { ...f, jurusan: session.prodi }));
            }
            if (res?.verification_status === 'disetujui') {
                await refreshSessionProfile();
            }
        } catch {
            // abaikan galat jaringan sementara saat polling
        } finally {
            setLoadingServer(false);
        }
    }, [hasToken, session?.prodi]);

    useEffect(() => {
        if (hasToken) muatStatusServer();
    }, [hasToken, muatStatusServer]);

    let status = rekam?.status || 'belum';
    let sisa = Math.max(0, BATAS_PENGAJUAN_VERIFIKASI - (rekam?.rejectCount || 0));
    let submittedAtMs = rekam?.submittedAt || Date.now();
    let catatanTolak = rekam?.catatan || '-';
    let rejectCount = rekam?.rejectCount || 0;

    if (hasToken && serverVerif) {
        sisa = serverVerif.remaining_submissions ?? 0;
        rejectCount = serverVerif.submission_count ?? 0;
        if (!serverVerif.latest_submission && rejectCount === 0) {
            status = 'belum';
        } else if (serverVerif.verification_status === 'ditolak' && sisa <= 0) {
            status = 'terkunci';
        } else {
            status = serverVerif.verification_status || 'belum';
        }
        if (serverVerif.latest_submission?.submitted_at) {
            submittedAtMs = new Date(serverVerif.latest_submission.submitted_at).getTime();
        }
        catatanTolak = serverVerif.latest_submission?.review_note || '-';
    }

    useEffect(() => {
        if (!hasToken || status !== 'menunggu') return undefined;
        const t = setInterval(muatStatusServer, 5000);
        return () => clearInterval(t);
    }, [hasToken, status, muatStatusServer]);

    const labelIdentitas = form.tipe === 'mahasiswa' ? 'KTM / Surat Aktif Kuliah' : 'Ijazah / SKL';
    const setField = (k) => (e) => {
        setForm((f) => ({ ...f, [k]: e.target.value }));
        setErrors((er) => ({ ...er, [k]: '' }));
    };

    const pilihFile = (kunci) => (f) => {
        if (!FORMAT_OK.test(f.name)) return setErrors((er) => ({ ...er, [kunci]: 'Format harus PDF, JPG, atau PNG.' }));
        if (f.size > MAX_BYTES) return setErrors((er) => ({ ...er, [kunci]: 'Ukuran berkas melebihi 5 MB.' }));
        setErrors((er) => ({ ...er, [kunci]: '' }));
        setFiles((x) => ({ ...x, [kunci]: f }));
    };
    const hapusFile = (kunci) => () => setFiles((x) => ({ ...x, [kunci]: null }));

    const validasi = () => {
        const e = {};
        if (!form.nomorInduk.trim()) e.nomorInduk = form.tipe === 'mahasiswa' ? 'NIM wajib diisi.' : 'NIM / nomor ijazah wajib diisi.';
        if (!form.jurusan.trim()) e.jurusan = 'Jurusan wajib diisi.';
        if (!form.detailAkademik.trim()) e.detailAkademik = form.tipe === 'mahasiswa' ? 'Isi semester saat ini.' : 'Isi tahun lulus.';
        const ipk = Number(String(form.ipk).replace(',', '.'));
        if (!form.ipk.trim() || Number.isNaN(ipk) || ipk < 0 || ipk > 4) e.ipk = 'IPK harus angka 0 – 4, contoh 3.75.';
        if (daftar(form.keahlian, ',').length === 0) e.keahlian = 'Isi minimal satu bidang yang dikuasai.';
        if (form.motivasi.trim().length < 30) e.motivasi = 'Ceritakan motivasimu minimal 30 karakter.';
        if (!files.identitas) e.identitas = `${labelIdentitas} wajib diunggah.`;
        if (!files.cv) e.cv = 'CV wajib diunggah.';
        setErrors(e);
        return Object.keys(e).length === 0;
    };

    const handleSubmit = async (ev) => {
        ev.preventDefault();
        setGalat('');
        if (!validasi()) return;
        setKirim(true);
        try {
            const ipkNorm = Number(String(form.ipk).replace(',', '.')).toFixed(2);
            const detailAkademikNorm = `${form.tipe === 'mahasiswa' ? 'AKTIF · SEMESTER' : 'LULUS ·'} ${form.detailAkademik.trim()}`.toUpperCase();
            const organisasiList = daftar(form.organisasi, '\n');
            const keahlianList = daftar(form.keahlian, ',');

            if (hasToken) {
                await submitMentorVerification({
                    mentorType: form.tipe,
                    documentType: form.tipe === 'mahasiswa' ? 'ktm' : 'ijazah',
                    documentFile: files.identitas,
                    cvFile: files.cv,
                    transcriptFile: files.transkrip,
                    nomorInduk: form.nomorInduk.trim(),
                    jurusan: form.jurusan.trim(),
                    detailAkademik: detailAkademikNorm,
                    ipk: ipkNorm,
                    organisasi: organisasiList,
                    keahlian: keahlianList,
                    motivasi: form.motivasi.trim(),
                });
                setFiles({ cv: null, identitas: null, transkrip: null });
                await muatStatusServer();
                await refreshSessionProfile();
                return;
            }

            const dokumen = [];
            const tambah = async (kind, label, f) => {
                if (!f) return;
                const id = `file-${Date.now().toString(36)}-${kind}`;
                await saveFile(id, f);
                dokumen.push({ id, kind, label, name: f.name, size: f.size, type: f.type || '' });
            };
            await tambah('identitas', labelIdentitas, files.identitas);
            await tambah('cv', 'CV', files.cv);
            await tambah('transkrip', 'Transkrip Nilai', files.transkrip);

            const hasil = db.submitVerification({
                applicantEmail: email,
                nama,
                tipe: form.tipe,
                jurusan: form.jurusan.trim(),
                nomorInduk: form.nomorInduk.trim(),
                detailAkademik: detailAkademikNorm,
                ipk: ipkNorm,
                organisasi: organisasiList,
                keahlian: keahlianList,
                motivasi: form.motivasi.trim(),
                documents: dokumen,
            });
            if (!hasil.ok) setGalat(hasil.error);
            else setFiles({ cv: null, identitas: null, transkrip: null });
        } catch (err) {
            setGalat(err?.message || 'Berkas gagal dikirim. Coba lagi.');
        } finally {
            setKirim(false);
        }
    };

    const tampilForm = !loadingServer && (status === 'belum' || (status === 'ditolak' && sisa > 0));
    const dokumenRekam = useMemo(() => {
        if (hasToken && serverVerif?.latest_submission) {
            const sub = serverVerif.latest_submission;
            const docs = [{
                id: `srv-${sub.id}`,
                label: sub.document_type === 'ijazah' ? 'Ijazah / SKL' : 'KTM / Surat Aktif Kuliah',
                name: `Dokumen (${sub.document_type.toUpperCase()}) · Terenkripsi`,
            }];
            if (sub.has_cv) {
                docs.push({
                    id: `srv-cv-${sub.id}`,
                    label: 'CV',
                    name: 'Curriculum Vitae · Terenkripsi',
                });
            }
            if (sub.has_transcript) {
                docs.push({
                    id: `srv-tr-${sub.id}`,
                    label: 'Transkrip Nilai',
                    name: 'Transkrip Nilai · Terenkripsi',
                });
            }
            return docs;
        }
        return rekam?.documents || [];
    }, [hasToken, serverVerif, rekam]);

    return (
        <div className="min-h-screen bg-lightBg px-4 py-8 sm:px-8">
            <div className="mx-auto max-w-3xl">
                {session?.role !== 'mentor' && (
                    <Link
                        to="/mentee/profil"
                        className="inline-flex items-center gap-2 rounded-full border border-secondary/40 bg-white px-4 py-2 text-xs font-bold text-secondary shadow-sm hover:bg-secondary/10"
                    >
                        <ArrowLeft size={14} /> Kembali ke Profil
                    </Link>
                )}

                <p className="mt-6 text-xs font-bold uppercase tracking-[0.2em] text-secondary">Verifikasi Mentor</p>
                <h1 className="mt-2 text-3xl font-extrabold text-primary sm:text-4xl">Ajukan Jadi Mentor</h1>
                <p className="mt-2 text-sm text-primary/70">
                    Untuk menjadi Mentor, kamu perlu diverifikasi dulu oleh Mentor Verifier. Unggah dokumen pendukung;
                    berkasmu bersifat privat dan hanya bisa dilihat admin. Kesempatan mengajukan maksimal{' '}
                    {BATAS_PENGAJUAN_VERIFIKASI} kali.
                </p>

                {loadingServer && (
                    <p className="mt-6 text-sm font-semibold text-slate-500">Memuat status verifikasi...</p>
                )}

                {!loadingServer && status === 'menunggu' && (
                    <KartuStatus tone="info" Icon={Clock} judul="Menunggu tinjauan Mentor Verifier">
                        <p>Berkas dikirim {waktuTeks(submittedAtMs)}. Kamu akan langsung bisa masuk ke dasbor mentor setelah disetujui.</p>
                        {hasToken && (
                            <button
                                type="button"
                                onClick={muatStatusServer}
                                className="mt-3 inline-flex items-center gap-2 rounded-full border border-amber-400 bg-white px-4 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
                            >
                                <RefreshCw className="h-3.5 w-3.5" /> Periksa Status Sekarang
                            </button>
                        )}
                    </KartuStatus>
                )}
                {!loadingServer && status === 'disetujui' && (
                    <KartuStatus tone="ok" Icon={BadgeCheck} judul="Verifikasi disetujui">
                        <p>Selamat! Akunmu sudah terverifikasi sebagai Mentor{rekam?.reviewedBy ? ` oleh ${rekam.reviewedBy}` : ''}.</p>
                        <button
                            type="button"
                            onClick={onSwitchToMentor}
                            className="mt-3 inline-flex items-center gap-2 rounded-full bg-secondary px-5 py-2.5 text-sm font-bold text-white hover:brightness-110"
                        >
                            {session?.role === 'mentor' ? 'Masuk ke Dasbor Mentor' : 'Beralih ke Mode Mentor'} <Check className="h-4 w-4" />
                        </button>
                    </KartuStatus>
                )}
                {!loadingServer && status === 'ditolak' && (
                    <KartuStatus tone="bad" Icon={XCircle} judul={`Pengajuan ditolak (${rejectCount} dari ${BATAS_PENGAJUAN_VERIFIKASI})`}>
                        <p>
                            <span className="font-bold">Catatan admin:</span> {catatanTolak}
                        </p>
                        <p className="mt-1">Sisa kesempatan mengajukan: {sisa}. Perbaiki berkas lalu kirim ulang di bawah.</p>
                    </KartuStatus>
                )}
                {!loadingServer && status === 'terkunci' && (
                    <KartuStatus tone="bad" Icon={Lock} judul="Pengajuan terkunci">
                        <p>
                            Pengajuanmu sudah ditolak {BATAS_PENGAJUAN_VERIFIKASI} kali. Hanya System Administrator yang dapat membukanya
                            kembali. Terakhir: {catatanTolak}
                        </p>
                    </KartuStatus>
                )}

                {dokumenRekam.length > 0 && status !== 'belum' && (
                    <section className="mt-6 rounded-2xl border border-accent bg-white p-5 shadow-sm">
                        <h2 className="text-sm font-bold text-primary">Berkas yang dikirim</h2>
                        <ul className="mt-3 space-y-2">
                            {dokumenRekam.map((d) => (
                                <li key={d.id} className="flex items-center gap-3 text-sm text-primary">
                                    <FileText className="h-4 w-4 text-secondary" />
                                    <span className="font-semibold">{d.label}</span>
                                    <span className="truncate text-slate-500">{d.name}</span>
                                </li>
                            ))}
                        </ul>
                        {hasToken && serverVerif?.latest_submission?.nomor_induk && (
                            <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
                                <span className="font-bold text-primary">Portofolio tercatat:</span>{' '}
                                {serverVerif.latest_submission.nomor_induk}
                                {serverVerif.latest_submission.jurusan ? ` · ${serverVerif.latest_submission.jurusan}` : ''}
                                {serverVerif.latest_submission.ipk !== null && serverVerif.latest_submission.ipk !== undefined
                                    ? ` · IPK ${Number(serverVerif.latest_submission.ipk).toFixed(2)}`
                                    : ''}
                            </p>
                        )}
                    </section>
                )}

                {tampilForm && (
                    <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5 rounded-3xl border border-accent bg-white p-6 shadow-sm">
                        <div role="radiogroup" aria-label="Status akademik" className="grid grid-cols-2 gap-1.5 rounded-full bg-lightBg p-1.5">
                            {[
                                { k: 'mahasiswa', l: 'Mahasiswa Aktif' },
                                { k: 'alumni', l: 'Alumni' },
                            ].map((o) => (
                                <button
                                    key={o.k}
                                    type="button"
                                    role="radio"
                                    aria-checked={form.tipe === o.k}
                                    onClick={() => {
                                        setForm((f) => ({ ...f, tipe: o.k }));
                                        setFiles((x) => ({ ...x, identitas: null }));
                                    }}
                                    className={`rounded-full px-3 py-2.5 text-sm font-bold transition-all ${
                                        form.tipe === o.k ? 'bg-secondary text-white shadow-sm' : 'text-primary/70 hover:text-primary'
                                    }`}
                                >
                                    {o.l}
                                </button>
                            ))}
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label={form.tipe === 'mahasiswa' ? 'NIM' : 'NIM / Nomor Ijazah'} htmlFor="vm-nim" error={errors.nomorInduk}>
                                <input id="vm-nim" className={INPUT} value={form.nomorInduk} onChange={setField('nomorInduk')} />
                            </Field>
                            <Field label="Jurusan" htmlFor="vm-jurusan" error={errors.jurusan}>
                                <input id="vm-jurusan" className={INPUT} value={form.jurusan} onChange={setField('jurusan')} />
                            </Field>
                            <Field
                                label={form.tipe === 'mahasiswa' ? 'Semester saat ini' : 'Tahun lulus'}
                                htmlFor="vm-detail"
                                error={errors.detailAkademik}
                            >
                                <input
                                    id="vm-detail"
                                    className={INPUT}
                                    value={form.detailAkademik}
                                    onChange={setField('detailAkademik')}
                                    placeholder={form.tipe === 'mahasiswa' ? 'Contoh: 6' : 'Contoh: 2023'}
                                />
                            </Field>
                            <Field label="IPK terakhir" htmlFor="vm-ipk" error={errors.ipk}>
                                <input id="vm-ipk" className={INPUT} value={form.ipk} onChange={setField('ipk')} placeholder="3.75" inputMode="decimal" />
                            </Field>
                        </div>

                        <Field label="Pengalaman organisasi" htmlFor="vm-org" hint="Satu pengalaman per baris (opsional).">
                            <textarea id="vm-org" rows={3} className={INPUT} value={form.organisasi} onChange={setField('organisasi')} />
                        </Field>
                        <Field label="Bidang yang dikuasai" htmlFor="vm-skill" hint="Pisahkan dengan koma, contoh: React JS, Basis data." error={errors.keahlian}>
                            <input id="vm-skill" className={INPUT} value={form.keahlian} onChange={setField('keahlian')} />
                        </Field>
                        <Field label="Motivasi menjadi Mentor" htmlFor="vm-motivasi" error={errors.motivasi} hint={`${form.motivasi.trim().length}/30 karakter minimal`}>
                            <textarea id="vm-motivasi" rows={4} className={INPUT} value={form.motivasi} onChange={setField('motivasi')} />
                        </Field>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <FilePicker
                                id="vm-identitas"
                                label={labelIdentitas}
                                required
                                file={files.identitas}
                                onPick={pilihFile('identitas')}
                                onRemove={hapusFile('identitas')}
                                error={errors.identitas}
                            />
                            <FilePicker id="vm-cv" label="CV" required file={files.cv} onPick={pilihFile('cv')} onRemove={hapusFile('cv')} error={errors.cv} />
                            <FilePicker id="vm-transkrip" label="Transkrip Nilai" file={files.transkrip} onPick={pilihFile('transkrip')} onRemove={hapusFile('transkrip')} error={errors.transkrip} />
                        </div>

                        {galat && (
                            <p role="alert" className="flex items-center gap-2 text-sm font-semibold text-red-500">
                                <AlertCircle className="h-4 w-4" /> {galat}
                            </p>
                        )}

                        <div className="flex items-start gap-2 rounded-xl bg-lightBg p-3 text-xs text-primary/80">
                            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
                            Berkas hanya dilihat Mentor Verifier dan setiap akses dicatat. Setelah disetujui, kamu bisa langsung masuk ke dasbor Mentor.
                        </div>

                        <button
                            type="submit"
                            disabled={kirim}
                            className="w-full rounded-full bg-secondary px-6 py-3 text-sm font-bold text-white shadow-md transition hover:brightness-110 disabled:opacity-60"
                        >
                            {kirim ? 'Mengirim...' : status === 'ditolak' ? 'Kirim Ulang Berkas' : 'Kirim untuk Diverifikasi'}
                        </button>
                    </form>
                )}
            </div>
        </div>
    );
}
