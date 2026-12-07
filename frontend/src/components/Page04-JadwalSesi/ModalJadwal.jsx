import { useState, useEffect } from "react";
import {
    X,
    Clock,
    Database,
    BookOpen,
    Calendar,
    Video,
    Lock,
    AlertCircle,
    ShieldCheck,
    Sparkles,
    ArrowUpRight,
} from "lucide-react";
import {
    db,
    hitungRefund,
    jadwalTeks,
    rentangJamTeks,
    sisaWaktuTeks,
    tanggalPanjang,
    HARGA_SESI_DEFAULT,
} from "../../store/db.js";
import { tokenStore } from "../../api/client.js";
import { cancelBooking, confirmBooking, rejectBooking, updateMeetingUrl } from "../../api/booking.js";

const inisial = (nama = "") =>
    nama
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((x) => x[0])
        .join("")
        .toUpperCase();

const ModalShell = ({ onClose, maxWidth = "max-w-lg", children }) => (
    <div
        className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 backdrop-blur-sm"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
    >
        <div
            className={`bg-white rounded-3xl overflow-hidden w-full ${maxWidth} shadow-2xl relative max-h-[90vh] overflow-y-auto border border-accent/70`}
            onClick={(e) => e.stopPropagation()}
        >
            {children}
        </div>
    </div>
);

const CloseButton = ({ onClose }) => (
    <button
        type="button"
        onClick={onClose}
        aria-label="Tutup"
        className="rounded-full border border-slate-200 text-slate-400 p-2 hover:bg-slate-100 transition-colors shrink-0"
    >
        <X size={16} />
    </button>
);

const KONDISI = [
    { id: "24", label: "≥ 24 Jam", persen: 100, teks: "Refund penuh (100%)", info: "Seluruh koin dikembalikan" },
    { id: "6-24", label: "6 - 24 Jam", persen: 50, teks: "Refund diterima (50%, ceil)", info: "Koin utama dikembalikan lebih dulu" },
    { id: "6", label: "< 6 Jam", persen: 0, teks: "Tidak ada refund (0%)", info: "Pembatalan mendadak tidak dikembalikan" },
];

const ModalBatalkan = ({ onClose, session, role, mode = "batalkan", onDone, onRefresh }) => {
    const [alasan, setAlasan] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");
    const isMentor = role === "mentor";
    const isTolak = mode === "tolak";
    const harga = session.escrow ?? HARGA_SESI_DEFAULT;

    const hitung = hitungRefund(session);
    const refund = isMentor ? harga : hitung.refund;
    const biaya = harga - refund;
    const sisaTeks = sisaWaktuTeks(session.startAt) || "sesi sudah dimulai";
    const belumDikonfirmasi = session.status === "menunggu";
    const kondisiAktif = isMentor
        ? { teks: "Refund penuh (100%) untuk mentee", info: "Pembatalan dari mentor tidak dikenai biaya ke mentee" }
        : belumDikonfirmasi
            ? { teks: "Refund penuh (100%)", info: "Pengajuan belum dikonfirmasi mentor, seluruh koin kembali" }
            : KONDISI.find((k) => k.id === hitung.kondisi);
    const valid = alasan.trim().length > 0;

    const judul = isTolak ? "Tolak Permintaan Sesi" : isMentor ? "Batalkan Sesi" : "Batalkan Pengajuan / Sesi";
    const tombol = isTolak ? "Konfirmasi Penolakan" : "Konfirmasi Pembatalan";

    const konfirmasi = async () => {
        if (!valid || submitting) return;
        setErrorMsg("");

        if (tokenStore.get() && session.isBackend) {
            setSubmitting(true);
            try {
                if (isTolak) {
                    await rejectBooking(session.id, alasan.trim());
                    onDone && onDone("Permintaan ditolak. Koin mentee dikembalikan 100%.");
                } else {
                    const res = await cancelBooking(session.id, alasan.trim());
                    const pct = res?.refund_percent ?? 100;
                    onDone && onDone(`Sesi dibatalkan. Refund ${pct}% diproses.`);
                }
                if (onRefresh) await onRefresh();
                onClose();
            } catch (err) {
                setErrorMsg(err?.message || "Gagal memproses permintaan.");
            } finally {
                setSubmitting(false);
            }
            return;
        }

        if (isTolak) {
            db.rejectSession(session.id, alasan.trim());
            onDone && onDone("Permintaan ditolak. Sesi dipindah ke Riwayat dan koin mentee dikembalikan 100%.");
        } else {
            db.cancelSession(session.id, role, alasan.trim());
            onDone && onDone(`Sesi dibatalkan. Refund ${refund} Koin diproses.`);
        }
        onClose();
    };

    return (
        <ModalShell onClose={onClose}>
            <div className="px-6 pt-6 pb-5 border-b border-accent bg-white">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <p className="font-head text-[11px] font-bold tracking-wider uppercase text-secondary">
                            Kalkulator Refund · Pembatalan Sesi
                        </p>
                        <h2 className="font-head text-2xl font-extrabold text-primary mt-1">{judul}</h2>
                    </div>
                    <CloseButton onClose={onClose} />
                </div>
                <p className="font-body text-sm text-slate-500 mt-2">
                    {session.topik} · {jadwalTeks(session.startAt)} ·{" "}
                    {isMentor ? session.menteeNama : session.mentorNama}
                </p>
            </div>

            <div className="bg-lightBg p-4">
                <div className="bg-white rounded-2xl border border-accent/70 p-5 shadow-sm">
                    <div className="flex items-center gap-3 mb-4">
                        <span className="font-head bg-secondary text-white text-xs font-bold w-8 h-8 rounded-lg flex items-center justify-center">
                            01
                        </span>
                        <h3 className="font-head text-lg text-primary">Hitung Refund Pembatalan</h3>
                    </div>

                    <div className="bg-lightBg rounded-full p-1 grid grid-cols-3 gap-1 mb-4" aria-label="Kebijakan refund">
                        {KONDISI.map((k) => {
                            const aktif = !isMentor && !belumDikonfirmasi && hitung.kondisi === k.id;
                            return (
                                <div
                                    key={k.id}
                                    className={`font-head rounded-full py-2 text-sm font-bold text-center ${aktif ? "bg-secondary text-white shadow-sm" : "text-slate-500"}`}
                                >
                                    {k.label}
                                </div>
                            );
                        })}
                    </div>

                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-900">
                        <p className="font-body text-xs font-bold flex items-center gap-2 text-amber-800 mb-3">
                            <Clock size={16} /> Kondisi aktif • tersisa {sisaTeks}
                        </p>
                        <div className="flex items-start justify-between gap-3 border-b border-amber-200 pb-2.5">
                            <div className="font-body">
                                <p className="text-sm">{kondisiAktif.teks}</p>
                                <p className="text-xs text-amber-800/80 mt-1">{kondisiAktif.info}</p>
                            </div>
                            <p className="font-body text-sm font-bold text-primary whitespace-nowrap">{refund} Koin</p>
                        </div>
                        <div className="flex items-start justify-between gap-3 pt-2.5">
                            <div className="font-body">
                                <p className="text-sm">Biaya pembatalan</p>
                                <p className="text-xs text-amber-800/80 mt-1">Dihitung otomatis sesuai kebijakan</p>
                            </div>
                            <p className="font-body text-sm font-bold text-primary whitespace-nowrap">{biaya} Koin</p>
                        </div>
                    </div>

                    <div className="bg-lightBg rounded-lg p-3 mt-3 flex items-start gap-2.5">
                        <Database size={16} className="text-secondary mt-0.5 shrink-0" />
                        <p className="font-body text-xs text-slate-600">
                            Jika lot Koin Promo sudah kedaluwarsa, sistem membuat lot refund baru yang berlaku{" "}
                            <strong className="text-primary">7 hari</strong>.
                        </p>
                    </div>

                    <label className="font-body block text-sm font-bold text-primary mt-4 mb-2" htmlFor="alasan-batal">
                        {isTolak ? "Alasan Penolakan" : "Alasan Pembatalan"}{" "}
                        <span className="text-red-500 text-xs font-bold">WAJIB</span>
                    </label>
                    <textarea
                        id="alasan-batal"
                        value={alasan}
                        onChange={(e) => setAlasan(e.target.value)}
                        rows={3}
                        placeholder={isTolak ? "Mis. jadwal bentrok, di luar jam ketersediaan..." : "Jelaskan alasan pembatalan secara ringkas..."}
                        className="font-head w-full bg-lightBg border border-accent rounded-lg px-3 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:border-secondary focus:outline-none resize-none"
                    />
                    {!valid && (
                        <p className="font-body text-xs text-slate-400 mt-1.5">Isi alasan agar tombol konfirmasi aktif.</p>
                    )}
                    {errorMsg && (
                        <p className="font-body text-xs font-semibold text-red-600 mt-2">{errorMsg}</p>
                    )}

                    <button
                        type="button"
                        disabled={!valid || submitting}
                        onClick={konfirmasi}
                        className={`font-head w-full mt-3 rounded-full py-2.5 text-sm font-bold transition-all duration-200 ${valid && !submitting
                                ? "bg-red-500 text-white hover:brightness-110 shadow-sm"
                                : "bg-slate-200 text-slate-400 border border-red-300 cursor-not-allowed select-none"
                            }`}
                    >
                        {submitting ? "Memproses..." : tombol}
                    </button>
                </div>
            </div>
        </ModalShell>
    );
};

const validasiUrl = (platform, value) => {
    try {
        const u = new URL(value.trim());
        if (u.protocol !== "https:") return false;
        if (u.username || u.password || u.port) return false;
        if (u.pathname === "/" || u.pathname === "") return false;
        const host = u.hostname.toLowerCase();
        if (platform === "meet") return host === "meet.google.com";
        return host === "zoom.us" || host.endsWith(".zoom.us");
    } catch {
        return false;
    }
};

const ModalKonfirmasi = ({ onClose, session, onDone, onRefresh }) => {
    const [platform, setPlatform] = useState("meet");
    const [url, setUrl] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");
    const valid = validasiUrl(platform, url);
    const harga = session.escrow ?? HARGA_SESI_DEFAULT;

    const kunciJadwal = async () => {
        if (!valid || submitting) return;
        setErrorMsg("");

        if (tokenStore.get() && session.isBackend) {
            setSubmitting(true);
            try {
                await confirmBooking(session.id, url.trim());
                if (onRefresh) await onRefresh();
                onDone && onDone(`Jadwal dikunci. Sesi dengan ${session.menteeNama} dikonfirmasi.`);
                onClose();
            } catch (err) {
                setErrorMsg(err?.message || "Gagal mengonfirmasi jadwal.");
            } finally {
                setSubmitting(false);
            }
            return;
        }

        db.acceptSession(session.id, url.trim());
        onDone && onDone(`Jadwal dikunci. Sesi dengan ${session.menteeNama} dikonfirmasi.`);
        onClose();
    };

    const tolak = async () => {
        if (submitting) return;
        setErrorMsg("");

        if (tokenStore.get() && session.isBackend) {
            setSubmitting(true);
            try {
                await rejectBooking(session.id, "Ditolak oleh mentor saat konfirmasi jadwal.");
                if (onRefresh) await onRefresh();
                onDone && onDone("Permintaan ditolak. Koin mentee dikembalikan 100%.");
                onClose();
            } catch (err) {
                setErrorMsg(err?.message || "Gagal menolak permintaan.");
            } finally {
                setSubmitting(false);
            }
            return;
        }

        db.rejectSession(session.id, "Ditolak oleh mentor saat konfirmasi jadwal.");
        onDone && onDone("Permintaan ditolak. Sesi dipindah ke Riwayat dan koin mentee dikembalikan 100%.");
        onClose();
    };

    const gantiPlatform = (p) => {
        setPlatform(p);
        setUrl("");
    };

    const buatOtomatis = () =>
        setUrl(
            platform === "meet"
                ? "https://meet.google.com/xyz-mnop-qrs"
                : "https://zoom.us/j/987654321"
        );

    return (
        <ModalShell onClose={onClose}>
            <div className="bg-lightBg px-6 pt-6 pb-5">
                <div className="flex items-start justify-between gap-4">
                    <h2 className="font-head text-2xl font-extrabold text-primary">
                        Konfirmasi &amp; Kunci Jadwal Bimbingan
                    </h2>
                    <CloseButton onClose={onClose} />
                </div>
                <p className="font-body text-sm text-slate-500 mt-2">
                    Periksa detail sesi dan pastikan tautan pertemuan valid sebelum mengunci jadwal.
                </p>
            </div>

            <div className="px-6 py-5 space-y-5">
                <div className="bg-white rounded-2xl border border-accent/70 p-4 shadow-sm">
                    <div className="flex items-center gap-3">
                        <div className="rounded-full w-14 h-14 border-2 border-accent bg-orange-300 flex items-center justify-center font-head font-extrabold text-white text-lg shrink-0">
                            {inisial(session.menteeNama)}
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="font-body text-[11px] font-bold text-secondary tracking-wider uppercase">
                                Mentee Terverifikasi
                            </p>
                            <p className="font-head text-base font-bold text-slate-800">{session.menteeNama}</p>
                            <p className="font-body text-xs text-slate-500 truncate">{session.menteeEmail}</p>
                        </div>
                        <div className="bg-lightBg rounded-xl px-3 py-2 text-right shrink-0">
                            <p className="font-body text-xs text-slate-500">Tarif Terkunci</p>
                            <p className="font-head text-sm font-bold text-secondary">{harga} Koin</p>
                        </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3 border-t border-accent/50 mt-4 pt-3">
                        <div>
                            <p className="font-body text-xs text-slate-500 flex items-center gap-1.5">
                                <BookOpen size={16} className="text-secondary" /> Topik
                            </p>
                            <p className="font-body text-xs font-bold text-slate-700 mt-1">{session.topik}</p>
                        </div>
                        <div>
                            <p className="font-body text-xs text-slate-500 flex items-center gap-1.5">
                                <Calendar size={16} className="text-secondary" /> Jadwal
                            </p>
                            <p className="font-body text-xs font-bold text-slate-700 mt-1">
                                {tanggalPanjang(session.startAt)} • {rentangJamTeks(session.startAt, session.durationMin)}
                            </p>
                        </div>
                        <div>
                            <p className="font-body text-xs text-slate-500 flex items-center gap-1.5">
                                <Clock size={16} className="text-secondary" /> Durasi
                            </p>
                            <p className="font-body text-xs font-bold text-slate-700 mt-1">{session.durationMin} Menit</p>
                        </div>
                    </div>
                </div>

                <div>
                    <p className="font-body text-sm font-bold text-primary mb-2">Platform Pertemuan</p>
                    <div className="bg-lightBg rounded-full p-1 grid grid-cols-2 gap-1">
                        {[
                            { id: "meet", label: "Google Meet" },
                            { id: "zoom", label: "Zoom Meeting" },
                        ].map((p) => (
                            <button
                                key={p.id}
                                type="button"
                                onClick={() => gantiPlatform(p.id)}
                                className={`font-head rounded-full py-2 text-sm font-bold flex items-center justify-center gap-2 transition-all ${platform === p.id ? "bg-secondary text-white shadow-sm" : "text-slate-500 hover:text-primary"
                                    }`}
                            >
                                <Video size={14} /> {p.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div>
                    <div className="flex items-end justify-between gap-3 mb-2">
                        <div>
                            <p className="font-body text-sm font-bold text-primary">Tautan Ruang Pertemuan</p>
                            <p className="font-body text-[11px] font-bold text-red-500 uppercase">Wajib diisi</p>
                        </div>
                        <button
                            type="button"
                            onClick={buatOtomatis}
                            className="font-head rounded-full bg-secondary hover:brightness-110 text-white font-bold px-4 py-2 text-xs flex items-center justify-center gap-2 transition-all duration-200 shadow-sm"
                        >
                            <Sparkles size={14} /> Gunakan Contoh Tautan
                        </button>
                    </div>
                    <div
                        className={`flex items-center gap-2 bg-lightBg rounded-lg border px-3 py-2.5 ${valid ? "border-secondary" : "border-red-400"
                            }`}
                    >
                        <Lock size={14} className="text-secondary shrink-0" />
                        <input
                            type="text"
                            value={url}
                            onChange={(e) => setUrl(e.target.value)}
                            placeholder="https://meet.google.com/abc-defg-hij"
                            className="font-head flex-1 bg-transparent text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none"
                        />
                    </div>
                </div>

                <div className="bg-red-100 border border-red-400 rounded-lg p-3.5 text-red-900">
                    <p className="font-body text-sm font-bold text-red-800 flex items-center gap-1.5">
                        <AlertCircle size={14} /> Aturan Validasi 5.14
                    </p>
                    <p className="font-body text-sm mt-1.5 leading-relaxed">
                        Wajib skema https://, domain resmi (meet.google.com, zoom.us, *.zoom.us), path tidak boleh
                        kosong, tanpa kredensial/port non-standar, dan dilarang memakai URL shortener.
                    </p>
                </div>

                <div className="bg-lightBg rounded-lg p-3.5 flex items-start gap-3">
                    <span className="bg-secondary text-white rounded-lg p-1.5 shrink-0">
                        <ShieldCheck size={16} />
                    </span>
                    <div>
                        <p className="font-body text-sm font-bold text-primary">Keamanan OTP Terenkripsi</p>
                        <p className="font-body text-sm text-slate-500 mt-0.5">
                            Sistem membangkitkan OTP 6 digit dengan CSPRNG dan AES-256-GCM pada SessionLog. Kode
                            hanya tampil di layar Mentor saat sesi dimulai.
                        </p>
                    </div>
                </div>
            </div>

            {errorMsg && (
                <div className="px-6 pb-2">
                    <p className="font-body text-xs font-semibold text-red-600">{errorMsg}</p>
                </div>
            )}
            <div className="bg-lightBg px-6 py-4 grid grid-cols-2 gap-3">
                <button
                    type="button"
                    disabled={submitting}
                    onClick={tolak}
                    className="font-head rounded-full border border-red-400 text-red-500 bg-white hover:bg-red-50 disabled:opacity-50 font-bold px-4 py-2.5 text-sm transition-all duration-200"
                >
                    Tolak Request (Refund 100%)
                </button>
                <button
                    type="button"
                    disabled={!valid || submitting}
                    onClick={kunciJadwal}
                    className={`font-head rounded-full font-bold px-4 py-2.5 text-sm flex items-center justify-center gap-2 transition-all duration-200 ${valid && !submitting
                            ? "bg-secondary hover:brightness-110 text-white shadow-sm"
                            : "bg-slate-200 text-slate-400 cursor-not-allowed select-none"
                        }`}
                >
                    {submitting ? "Menyimpan..." : "Konfirmasi & Kunci Jadwal"} <ArrowUpRight size={14} />
                </button>
            </div>
        </ModalShell>
    );
};

const ModalUbahTautan = ({ onClose, session, onDone, onRefresh }) => {
    const initialPlatform =
        session.meetingProvider ||
        (session.meetLink && session.meetLink.toLowerCase().includes("zoom.us") ? "zoom" : "meet");
    const [url, setUrl] = useState(
        session.meetLink ||
            (initialPlatform === "zoom"
                ? "https://zoom.us/j/"
                : "https://meet.google.com/")
    );
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");
    const valid = validasiUrl(initialPlatform, url);

    const simpan = async () => {
        if (!valid || submitting) return;
        setErrorMsg("");
        setSubmitting(true);
        try {
            await updateMeetingUrl(session.id, url.trim());
            if (onRefresh) await onRefresh();
            onDone && onDone("Tautan pertemuan diperbarui dan notifikasi dikirim ke Mentee.");
            onClose();
        } catch (err) {
            setErrorMsg(err?.message || "Gagal memperbarui tautan pertemuan.");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <ModalShell onClose={onClose}>
            <div className="bg-lightBg px-6 pt-6 pb-5">
                <div className="flex items-start justify-between gap-4">
                    <h2 className="font-head text-2xl font-extrabold text-primary">
                        Ubah Tautan Pertemuan
                    </h2>
                    <CloseButton onClose={onClose} />
                </div>
                <p className="font-body text-sm text-slate-500 mt-2">
                    Perbarui tautan {initialPlatform === "zoom" ? "Zoom Meeting" : "Google Meet"} sebelum sesi dimulai.
                    Domain harus tetap menggunakan platform yang sama ({initialPlatform === "zoom" ? "zoom.us" : "meet.google.com"}).
                </p>
            </div>

            <div className="px-6 py-5 space-y-4">
                <div>
                    <label htmlFor="ubah-tautan-input" className="font-body block text-sm font-bold text-primary mb-2">
                        Tautan Baru ({initialPlatform === "zoom" ? "Zoom" : "Google Meet"})
                    </label>
                    <div
                        className={`flex items-center gap-2 bg-lightBg rounded-lg border px-3 py-2.5 ${valid ? "border-secondary" : "border-red-400"}`}
                    >
                        <Lock size={14} className="text-secondary shrink-0" />
                        <input
                            id="ubah-tautan-input"
                            type="text"
                            value={url}
                            onChange={(e) => setUrl(e.target.value)}
                            placeholder={initialPlatform === "zoom" ? "https://zoom.us/j/123456789" : "https://meet.google.com/abc-defg-hij"}
                            className="font-head flex-1 bg-transparent text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none"
                        />
                    </div>
                </div>

                {errorMsg && (
                    <p role="alert" className="font-body text-xs font-semibold text-red-600">{errorMsg}</p>
                )}
            </div>

            <div className="bg-lightBg px-6 py-4 flex justify-end gap-3">
                <button
                    type="button"
                    disabled={submitting}
                    onClick={onClose}
                    className="font-head rounded-full border border-secondary text-secondary bg-white hover:bg-secondary/10 font-bold px-5 py-2.5 text-sm transition-all"
                >
                    Batal
                </button>
                <button
                    type="button"
                    disabled={!valid || submitting}
                    onClick={simpan}
                    className={`font-head rounded-full font-bold px-5 py-2.5 text-sm flex items-center justify-center gap-2 transition-all ${valid && !submitting
                        ? "bg-secondary hover:brightness-110 text-white shadow-sm"
                        : "bg-slate-200 text-slate-400 cursor-not-allowed select-none"
                        }`}
                >
                    {submitting ? "Menyimpan..." : "Simpan Tautan"} <ArrowUpRight size={14} />
                </button>
            </div>
        </ModalShell>
    );
};

export default function ModalJadwal({ modalAktif, session, role = "mentee", onClose, onDone, onRefresh }) {
    useEffect(() => {
        if (!modalAktif) return;
        const onKey = (e) => e.key === "Escape" && onClose && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [modalAktif, onClose]);

    if (!modalAktif || !session) return null;

    return (
        <>
            {(modalAktif === "batalkan" || modalAktif === "tolak") && (
                <ModalBatalkan onClose={onClose} session={session} role={role} mode={modalAktif} onDone={onDone} onRefresh={onRefresh} />
            )}
            {modalAktif === "konfirmasi" && <ModalKonfirmasi onClose={onClose} session={session} onDone={onDone} onRefresh={onRefresh} />}
            {modalAktif === "ubah-tautan" && <ModalUbahTautan onClose={onClose} session={session} onDone={onDone} onRefresh={onRefresh} />}
        </>
    );
}
