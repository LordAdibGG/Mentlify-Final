import { useCallback, useEffect, useRef, useState } from 'react';
import {
    ArrowLeft,
    Check,
    Clock,
    FileText,
    Lock,
    Paperclip,
    ShieldCheck,
    UploadCloud,
    AlertCircle,
    ArrowUpRight,
    Send,
} from 'lucide-react';
import { tokenStore } from '../../api/client.js';
import { useSession } from '../../api/session.js';
import {
    addDisputeNote,
    fetchDisputeAttachmentBlob,
    getDispute,
    listDisputes,
    reportNoShow,
} from '../../api/booking.js';

function formatWaktu(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function formatSisaSla(seconds, overdue) {
    if (overdue) return 'Melewati batas SLA';
    if (seconds == null) return '-';
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    if (hours >= 24) {
        return `Tersisa ${Math.floor(hours / 24)} hari ${hours % 24} jam`;
    }
    return `Tersisa ${hours} jam ${mins} menit`;
}

export default function AjuBandingPage({
    disputeId: propDisputeId = null,
    booking: propBooking = null,
    onRefresh,
    onBack,
    onBackToJadwal,
}) {
    const session = useSession();
    const hasToken = Boolean(tokenStore.get()) && !session?.demo;

    const [activeDisputeId, setActiveDisputeId] = useState(propDisputeId ?? propBooking?.disputeId ?? null);
    const [dispute, setDispute] = useState(null);
    const [loading, setLoading] = useState(hasToken);
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [noticeMsg, setNoticeMsg] = useState('');

    const [step, setStep] = useState(propDisputeId || propBooking?.disputeId ? 3 : 1);
    const [jenisKonflik, setJenisKonflik] = useState('Ketidakhadiran');
    const [kronologi, setKronologi] = useState('');
    const [selectedFile, setSelectedFile] = useState(null);
    const fileInputRef = useRef(null);

    const [clarifyBody, setClarifyBody] = useState('');
    const [clarifyFile, setClarifyFile] = useState(null);
    const clarifyFileRef = useRef(null);

    const loadDisputeData = useCallback(async (idToLoad) => {
        if (!hasToken) {
            setLoading(false);
            return;
        }
        setLoading(true);
        setErrorMsg('');
        try {
            let targetId = idToLoad;
            if (!targetId && !propBooking) {
                const listRes = await listDisputes();
                const list = Array.isArray(listRes?.data) ? listRes.data : [];
                targetId = list[0]?.id ?? null;
                setActiveDisputeId(targetId);
            }
            if (targetId) {
                const res = await getDispute(targetId);
                const d = res?.dispute || null;
                setDispute(d);
                if (d) {
                    setStep(d.status === 'diputus' ? 4 : 3);
                }
            }
        } catch (err) {
            setErrorMsg(err?.message || 'Gagal memuat data sengketa.');
        } finally {
            setLoading(false);
        }
    }, [hasToken, propBooking]);

    useEffect(() => {
        const nextId = propDisputeId ?? propBooking?.disputeId ?? null;
        setActiveDisputeId(nextId);
        loadDisputeData(nextId);
    }, [propDisputeId, propBooking, loadDisputeData]);

    const handlePickFile = (event, setter) => {
        const file = event.target.files?.[0];
        if (!file) return;
        const okExt = /\.(pdf|jpe?g|png)$/i.test(file.name);
        if (!okExt) {
            setErrorMsg('Format bukti harus PDF, JPG, atau PNG.');
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            setErrorMsg('Ukuran berkas maksimal 5 MB.');
            return;
        }
        setErrorMsg('');
        setter(file);
    };

    const handleSubmitNewDispute = async () => {
        if (!propBooking?.id || submitting) return;
        const desc = `[${jenisKonflik}] ${kronologi.trim()}`;
        if (kronologi.trim().length < 10) {
            setErrorMsg('Kronologi minimal 10 karakter.');
            return;
        }
        setSubmitting(true);
        setErrorMsg('');
        try {
            const res = await reportNoShow(propBooking.id, desc, selectedFile);
            const newId = res?.dispute_id;
            setNoticeMsg('Pengaduan & bukti terkirim ke Trust & Safety Admin.');
            if (onRefresh) await onRefresh();
            if (newId) {
                setActiveDisputeId(newId);
                await loadDisputeData(newId);
            } else {
                setStep(3);
            }
        } catch (err) {
            setErrorMsg(err?.message || 'Gagal mengirim pengaduan sengketa.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleSubmitClarification = async (e) => {
        e.preventDefault();
        if (!activeDisputeId || submitting) return;
        if (clarifyBody.trim().length < 5) {
            setErrorMsg('Catatan klarifikasi minimal 5 karakter.');
            return;
        }
        setSubmitting(true);
        setErrorMsg('');
        try {
            await addDisputeNote(activeDisputeId, clarifyBody.trim(), clarifyFile);
            setClarifyBody('');
            setClarifyFile(null);
            if (clarifyFileRef.current) clarifyFileRef.current.value = '';
            setNoticeMsg('Klarifikasi & bukti tambahan berhasil dikirim.');
            await loadDisputeData(activeDisputeId);
        } catch (err) {
            setErrorMsg(err?.message || 'Gagal mengirim klarifikasi.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleViewAttachment = async (noteId) => {
        if (!activeDisputeId) return;
        try {
            const { blob } = await fetchDisputeAttachmentBlob(activeDisputeId, noteId, false);
            const url = URL.createObjectURL(blob);
            window.open(url, '_blank', 'noopener,noreferrer');
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch (err) {
            setErrorMsg(err?.message || 'Gagal membuka berkas bukti.');
        }
    };

    const bookingInfo = dispute?.booking || propBooking;
    const kodeBooking = bookingInfo?.id ? `#BK-${bookingInfo.id}` : '#SENGKETA';

    if (hasToken && loading) {
        return (
            <div className="min-h-screen bg-lightBg px-4 py-10">
                <div className="mx-auto max-w-4xl rounded-2xl border border-accent/70 bg-white p-8 text-center text-sm text-slate-500">
                    Memuat detail sengketa dan bukti...
                </div>
            </div>
        );
    }

    if (hasToken && !dispute && !propBooking) {
        return (
            <div className="min-h-screen bg-lightBg px-4 py-10">
                <div className="mx-auto max-w-3xl rounded-3xl border border-accent/70 bg-white p-8 text-center space-y-4">
                    <h2 className="text-xl font-extrabold text-primary">Belum Ada Kasus Sengketa</h2>
                    <p className="text-sm text-slate-500">
                        Pengaduan atau banding sesi akan tampil di sini saat kamu melaporkan ketidakhadiran dari Jadwal Sesi.
                    </p>
                    <button
                        type="button"
                        onClick={onBackToJadwal || onBack}
                        className="inline-flex items-center gap-2 rounded-full bg-secondary px-5 py-2.5 text-sm font-bold text-white"
                    >
                        <ArrowLeft size={15} /> Kembali ke Jadwal Sesi
                    </button>
                </div>
            </div>
        );
    }

    const canSubmitStep1And2 = Boolean(propBooking && !dispute);

    return (
        <div className="min-h-screen bg-lightBg pb-16 font-sans">
            <div className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 lg:px-8">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <button
                        type="button"
                        onClick={onBackToJadwal || onBack}
                        className="inline-flex items-center gap-2 rounded-full border border-secondary/40 bg-white px-4 py-2 text-xs font-bold text-secondary shadow-sm transition-all hover:bg-secondary/10"
                    >
                        <ArrowLeft size={14} />
                        Kembali ke Jadwal Sesi
                    </button>

                    <span className="text-xs font-bold text-slate-500">
                        ID Sesi Bimbingan: <strong className="text-primary">{kodeBooking}</strong>
                    </span>
                </div>

                {errorMsg && (
                    <div role="alert" className="mb-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 flex items-center gap-2">
                        <AlertCircle size={15} className="shrink-0" />
                        {errorMsg}
                    </div>
                )}

                {noticeMsg && (
                    <div role="status" className="mb-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 flex items-center gap-2">
                        <Check size={15} className="shrink-0" />
                        {noticeMsg}
                    </div>
                )}

                <nav aria-label="Progres Pengaduan" className="mb-6 rounded-2xl border border-accent/70 bg-white p-2.5 shadow-sm">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {[
                            { num: 1, label: 'Pengaduan', sub: 'Jenis & kronologi', disabled: !canSubmitStep1And2 },
                            { num: 2, label: 'Unggah Bukti', sub: 'Dokumen pendukung', disabled: !canSubmitStep1And2 },
                            { num: 3, label: 'Sedang Ditinjau', sub: 'SLA & klarifikasi', disabled: !dispute },
                            { num: 4, label: 'Putusan Keluar', sub: 'Hasil final', disabled: dispute?.status !== 'diputus' },
                        ].map((s) => (
                            <button
                                key={s.num}
                                type="button"
                                disabled={s.disabled}
                                onClick={() => setStep(s.num)}
                                className={`flex items-center gap-2.5 rounded-xl p-2 text-left transition-all ${
                                    step === s.num
                                        ? 'bg-secondary text-white shadow-sm'
                                        : s.disabled
                                        ? 'text-slate-300 cursor-not-allowed'
                                        : 'text-slate-600 hover:bg-lightBg'
                                }`}
                            >
                                <span
                                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                                        step === s.num ? 'bg-white text-secondary' : 'bg-slate-100 text-slate-500'
                                    }`}
                                >
                                    0{s.num}
                                </span>
                                <div className="min-w-0">
                                    <p className="truncate text-xs font-bold leading-tight">{s.label}</p>
                                    <p className="truncate text-[10px] opacity-80">{s.sub}</p>
                                </div>
                            </button>
                        ))}
                    </div>
                </nav>

                {step === 1 && canSubmitStep1And2 && (
                    <div className="space-y-6">
                        <div className="rounded-3xl bg-primary p-6 text-white shadow-md sm:p-8">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                                • Langkah 1 dari 2 sebelum kirim
                            </span>
                            <h2 className="mt-3 text-2xl font-bold sm:text-3xl">
                                Ceritakan Masalah Sesi Bimbingan
                            </h2>
                            <p className="mt-2 text-xs text-white/80 sm:text-sm">
                                Sesi bersama {propBooking?.mentorNama} ({propBooking?.topik}). Dana sesi akan ditahan sementara sampai Trust &amp; Safety Admin memberi putusan.
                            </p>
                        </div>

                        <div className="rounded-3xl border border-accent/70 bg-white p-6 shadow-sm">
                            <label className="mb-2 block text-sm font-bold text-primary">Jenis Konflik</label>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                {['Ketidakhadiran', 'Sesi Tidak Sesuai', 'Kendala Teknis Parah'].map((k) => (
                                    <button
                                        key={k}
                                        type="button"
                                        onClick={() => setJenisKonflik(k)}
                                        className={`rounded-2xl border p-4 text-left transition-all ${
                                            jenisKonflik === k
                                                ? 'border-secondary bg-secondary/10'
                                                : 'border-accent bg-lightBg hover:border-secondary/40'
                                        }`}
                                    >
                                        <p className="text-sm font-bold text-primary">{k}</p>
                                    </button>
                                ))}
                            </div>

                            <label className="mb-2 mt-5 block text-sm font-bold text-primary">
                                Kronologi Singkat (min. 10 karakter)
                            </label>
                            <textarea
                                rows={4}
                                value={kronologi}
                                onChange={(e) => setKronologi(e.target.value)}
                                className="w-full rounded-2xl border border-accent bg-lightBg p-3 text-sm text-slate-800 focus:border-secondary focus:outline-none"
                                placeholder="Jelaskan kronologi kejadian secara objektif, misal jam hadir di ruang pertemuan dan tanggapan mentor..."
                            />

                            <div className="mt-6 flex justify-end">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (kronologi.trim().length < 10) {
                                            setErrorMsg('Tuliskan kronologi minimal 10 karakter.');
                                            return;
                                        }
                                        setErrorMsg('');
                                        setStep(2);
                                    }}
                                    className="inline-flex items-center gap-2 rounded-full bg-secondary px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:brightness-110"
                                >
                                    Lanjut ke Unggah Bukti
                                    <ArrowUpRight size={16} />
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {step === 2 && canSubmitStep1And2 && (
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                        <div className="space-y-4 lg:col-span-8">
                            <div className="rounded-3xl border border-accent/70 bg-white p-6 shadow-sm">
                                <h3 className="text-xl font-extrabold text-primary flex items-center gap-2">
                                    <ShieldCheck size={20} className="text-secondary" />
                                    Unggah Bukti Pendukung (Opsional)
                                </h3>
                                <p className="text-xs text-slate-500 mt-1">
                                    Format PDF, JPG, atau PNG maksimal 5 MB. Berkas dikirim ke penyimpanan privat Trust &amp; Safety Admin.
                                </p>

                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept=".pdf,.jpg,.jpeg,.png"
                                    onChange={(e) => handlePickFile(e, setSelectedFile)}
                                    className="hidden"
                                />

                                <div
                                    role="button"
                                    tabIndex={0}
                                    aria-label="Pilih berkas bukti PDF, JPG, atau PNG"
                                    onClick={() => fileInputRef.current?.click()}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            fileInputRef.current?.click();
                                        }
                                    }}
                                    className="mt-5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-lightBg/50 p-7 text-center transition-all hover:border-secondary hover:bg-lightBg focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
                                >
                                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary text-white shadow-sm">
                                        <UploadCloud size={24} />
                                    </div>
                                    <p className="mt-3 text-sm font-bold text-primary">
                                        {selectedFile ? selectedFile.name : 'Klik untuk memilih berkas bukti'}
                                    </p>
                                    <p className="mt-1 text-xs text-slate-400">
                                        {selectedFile
                                            ? `${(selectedFile.size / 1024).toFixed(0)} KB · Siap dikirim`
                                            : 'PDF, JPG, atau PNG (maks. 5 MB)'}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="lg:col-span-4">
                            <div className="rounded-3xl border border-accent/70 bg-white p-6 shadow-sm space-y-4">
                                <h3 className="text-lg font-extrabold text-primary">Ringkasan Pengaduan</h3>
                                <dl className="divide-y divide-slate-100 text-xs">
                                    <div className="flex justify-between py-2">
                                        <dt className="text-slate-500">Jenis konflik</dt>
                                        <dd className="font-bold text-primary">{jenisKonflik}</dd>
                                    </div>
                                    <div className="flex justify-between py-2">
                                        <dt className="text-slate-500">Lampiran</dt>
                                        <dd className="font-bold text-primary">{selectedFile ? '1 berkas' : 'Tanpa lampiran'}</dd>
                                    </div>
                                    <div className="flex justify-between py-2">
                                        <dt className="text-slate-500">Dana ditahan</dt>
                                        <dd className="font-bold text-secondary">{propBooking?.escrow ?? 0} Koin</dd>
                                    </div>
                                </dl>

                                <div className="rounded-xl bg-lightBg p-3 text-xs text-slate-600 flex items-start gap-2">
                                    <Lock size={15} className="shrink-0 text-slate-400 mt-0.5" />
                                    <p>Setelah dikirim, laporan dikunci hingga Trust &amp; Safety Admin menerbitkan putusan (maks. 3 hari kerja).</p>
                                </div>

                                <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={handleSubmitNewDispute}
                                    className="flex w-full items-center justify-center gap-2 rounded-full bg-secondary py-3 text-sm font-bold text-white shadow-md hover:brightness-110 disabled:opacity-60"
                                >
                                    {submitting ? 'Mengirim Pengaduan...' : 'Kirim Pengaduan ke Admin'}
                                    <ArrowUpRight size={16} />
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {step === 3 && dispute && (
                    <div className="space-y-6">
                        <div className="rounded-3xl bg-primary p-6 text-white shadow-md sm:p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                            <div>
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                                    • {dispute.status === 'ditinjau' ? 'Sedang ditinjau admin' : 'Menunggu tinjauan admin'}
                                </span>
                                <h2 className="mt-3 text-2xl font-bold sm:text-3xl">
                                    Sengketa #{dispute.id} Dalam Proses
                                </h2>
                                <p className="mt-2 text-xs text-white/80 sm:text-sm">
                                    Dana sesi tetap aman tertahan sampai Trust &amp; Safety Admin menerbitkan putusan resmi.
                                </p>
                            </div>
                            <div className="rounded-2xl border border-white/20 bg-white/10 p-4 sm:w-64 shrink-0">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-accent flex items-center gap-1.5">
                                    <Clock size={12} /> TENGGAT PENYELESAIAN · 3 HARI KERJA WIB
                                </p>
                                <p className="mt-1 text-sm font-bold text-white">{formatWaktu(dispute.sla_due_at)}</p>
                                <p className="mt-1 text-[11px] text-white/75">
                                    {formatSisaSla(dispute.sla_remaining_seconds, dispute.overdue)}
                                </p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                            <div className="space-y-4 lg:col-span-7">
                                <div className="rounded-3xl border border-accent/70 bg-white p-6 shadow-sm space-y-4">
                                    <div>
                                        <p className="text-xs font-bold uppercase tracking-wider text-secondary">Kronologi Awal</p>
                                        <p className="mt-1 text-sm text-slate-700">{dispute.description || '-'}</p>
                                    </div>

                                    <div className="border-t border-slate-100 pt-4">
                                        <h3 className="text-sm font-extrabold text-primary mb-3">
                                            Linimasa Klarifikasi &amp; Bukti ({(dispute.notes || []).length})
                                        </h3>
                                        {(dispute.notes || []).length === 0 ? (
                                            <p className="text-xs text-slate-500">Belum ada klarifikasi tambahan.</p>
                                        ) : (
                                            <ul className="space-y-3">
                                                {dispute.notes.map((n) => (
                                                    <li key={n.id} className="rounded-2xl border border-slate-200 bg-[#F8FAF9] p-3.5 text-xs">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className="font-bold uppercase text-secondary">
                                                                {n.author_role} · {n.kind === 'permintaan_klarifikasi' ? 'Admin' : 'Klarifikasi'}
                                                            </span>
                                                            <span className="text-slate-400">{formatWaktu(n.created_at)}</span>
                                                        </div>
                                                        <p className="mt-1.5 text-slate-700">{n.body}</p>
                                                        {n.has_attachment && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleViewAttachment(n.id)}
                                                                className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-accent bg-white px-3 py-1 text-[11px] font-bold text-primary hover:border-secondary"
                                                            >
                                                                <Paperclip size={12} /> {n.attachment_name || 'Lihat Bukti'}
                                                            </button>
                                                        )}
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div className="lg:col-span-5">
                                <form onSubmit={handleSubmitClarification} className="rounded-3xl border border-accent/70 bg-white p-6 shadow-sm space-y-4">
                                    <h3 className="text-lg font-extrabold text-primary">Kirim Klarifikasi / Bukti</h3>
                                    <p className="text-xs text-slate-500">
                                        Baik Mentee maupun Mentor dapat mengirim penjelasan atau berkas bukti tambahan (tidak menghentikan hitungan SLA).
                                    </p>

                                    <textarea
                                        rows={4}
                                        value={clarifyBody}
                                        onChange={(e) => setClarifyBody(e.target.value)}
                                        placeholder="Tulis klarifikasi (minimal 5 karakter)..."
                                        className="w-full rounded-2xl border border-accent bg-lightBg p-3 text-xs text-primary focus:border-secondary focus:outline-none"
                                    />

                                    <div>
                                        <input
                                            ref={clarifyFileRef}
                                            type="file"
                                            accept=".pdf,.jpg,.jpeg,.png"
                                            onChange={(e) => handlePickFile(e, setClarifyFile)}
                                            className="hidden"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => clarifyFileRef.current?.click()}
                                            className="inline-flex items-center gap-2 rounded-full border border-accent bg-lightBg px-4 py-2 text-xs font-bold text-primary hover:border-secondary"
                                        >
                                            <FileText size={14} />
                                            {clarifyFile ? clarifyFile.name : 'Lampirkan Bukti (Opsional, PDF/JPG/PNG)'}
                                        </button>
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={submitting}
                                        className="flex w-full items-center justify-center gap-2 rounded-full bg-secondary py-2.5 text-sm font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-60"
                                    >
                                        <Send size={15} /> {submitting ? 'Mengirim...' : 'Kirim Klarifikasi'}
                                    </button>
                                </form>
                            </div>
                        </div>
                    </div>
                )}

                {step === 4 && dispute && (
                    <div className="rounded-3xl border border-accent/70 bg-white p-6 sm:p-8 shadow-sm space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                                    • Putusan Final Diterbitkan
                                </span>
                                <h2 className="mt-2 text-2xl font-extrabold text-primary">
                                    {dispute.resolution === 'refund_penuh'
                                        ? 'Refund Penuh 100% ke Mentee'
                                        : dispute.resolution === 'distribusi'
                                        ? `Pembagian Dana Sesi (${dispute.mentee_percent}% Mentee / ${100 - (dispute.mentee_percent ?? 0)}% Mentor)`
                                        : 'Laporan Ditolak (Dana Diteruskan ke Mentor)'}
                                </h2>
                            </div>
                            <span className="text-xs text-slate-500">Diputus: {formatWaktu(dispute.resolved_at)}</span>
                        </div>

                        <div className="rounded-2xl border border-accent/60 bg-lightBg p-4 text-sm text-slate-700">
                            <p className="font-bold text-primary flex items-center gap-1.5 text-xs uppercase">
                                <ShieldCheck size={15} className="text-secondary" /> Dasar Pertimbangan Trust &amp; Safety Admin
                            </p>
                            <p className="mt-1.5">{dispute.resolution_note || '-'}</p>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
