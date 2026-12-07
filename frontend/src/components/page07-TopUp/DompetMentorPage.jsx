import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { PaketTopUp, ModalInvoice, TabelRiwayat, formatTxWaktu, PAKET_LIST, WAKTU_BAYAR_AWAL } from "./DompetMenteePage.jsx";
import { tokenStore } from "../../api/client.js";
import { refreshSessionProfile, useSession } from "../../api/session.js";
import {
    getWallet,
    getWalletPackages,
    getWalletTransactions,
    createTopup,
    getTopupDetail,
    simulatePayTopup,
    getMentorBankAccount,
    saveMentorBankAccount,
    listMentorPayouts,
    createMentorPayout,
} from "../../api/wallet.js";
import {
    ArrowUpRight,
    ArrowLeft,
    Wallet,
    Sparkles,
    Lock,
    Coins,
    ShieldCheck,
    ShieldAlert,
    Clock,
    Check,
    CheckCircle2,
    AlertCircle,
} from "lucide-react";

const HEAD_FONT = {};

const KURS_PER_KOIN = 1000;
const MIN_TARIK = 100;
const FEE_PERCENT_DEFAULT = 5;
const NAMA_MENTOR = "Farhan Akbar";

const SALDO_AWAL = {
    utama: 120,
    promo: 17,
    tertahan: 20,
    redeemable: 340,
    payoutTertahan: 100,
};

const PENYEDIA = {
    bank: ["Bank Mandiri", "Bank BCA", "Bank BNI", "Bank BRI", "Bank Syariah Indonesia"],
    ewallet: ["GoPay", "OVO", "DANA", "ShopeePay"],
};

const REKENING_AWAL = {
    tipe: "bank",
    penyedia: "Bank Mandiri",
    nomor: "1230004829",
    nama: NAMA_MENTOR,
    terverifikasi: true,
};

const RIWAYAT_AWAL = [
    { id: "#PY-9021", tanggal: "18 Mei 2026", koin: 100, status: "menunggu_admin", catatan: null },
    { id: "#PY-8894", tanggal: "08 Mei 2026", koin: 150, status: "diproses", catatan: null },
    { id: "#PY-8818", tanggal: "01 Mei 2026", koin: 120, status: "disetujui", catatan: null },
    { id: "#PY-8740", tanggal: "21 Apr 2026", koin: 200, status: "berhasil", catatan: null },
    { id: "#PY-8512", tanggal: "02 Apr 2026", koin: 100, status: "ditolak", catatan: "Nama rekening tidak sesuai. Koin dikembalikan." },
    { id: "#PY-8404", tanggal: "18 Mar 2026", koin: 100, status: "gagal", catatan: null },
];

const STATUS_STYLE = {
    menunggu_admin: "bg-amber-100 text-amber-800",
    diproses: "bg-slate-200 text-slate-700",
    disetujui: "bg-sky-100 text-secondary",
    berhasil: "bg-secondary text-white",
    ditolak: "bg-red-100 text-red-700",
    gagal: "bg-red-500 text-white",
};

const formatRupiah = (angka) => "Rp " + Number(angka).toLocaleString("id-ID");

const sensorNomor = (nomor = "", last4 = "") => {
    const akhir = String(last4 || nomor).slice(-4);
    return akhir ? `•••• •••• ${akhir}` : "•••• ••••";
};

const hitungPayout = (koin, kurs = KURS_PER_KOIN, feePercent = FEE_PERCENT_DEFAULT) => {
    const bruto = koin * kurs;
    const biaya = Math.floor((bruto * feePercent) / 100);
    return { bruto, biaya, bersih: bruto - biaya };
};

function BannerKoin({ onTopUp, kurs = KURS_PER_KOIN }) {
    return (
        <section className="relative overflow-hidden bg-secondary text-white rounded-3xl p-8 shadow-sm">
            <div className="absolute -top-24 right-40 w-72 h-72 rounded-full border-[28px] border-white/10 pointer-events-none" />
            <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="max-w-xl">
                    <h1 className="text-3xl md:text-4xl font-semibold" style={HEAD_FONT}>
                        Dompet Koin Mentlify
                    </h1>
                    <p className="text-sm mt-4 text-white/90 leading-relaxed">
                        Kelola saldo, rincian koin promo, pembelian paket, dan seluruh mutasi transaksi dalam satu tempat.
                    </p>
                </div>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 self-start lg:self-center">
                    <div className="bg-white/10 border border-white/25 rounded-xl px-5 py-4 flex items-center gap-3">
                        <Coins size={18} className="text-accent" />
                        <div>
                            <p className="text-[11px] font-bold text-accent tracking-wider uppercase" style={HEAD_FONT}>
                                Kurs Resmi
                            </p>
                            <p className="text-xl font-bold mt-0.5" style={HEAD_FONT}>
                                1 Koin = {formatRupiah(kurs)}
                            </p>
                        </div>
                    </div>
                    {onTopUp && (
                        <button
                            type="button"
                            onClick={onTopUp}
                            className="rounded-full bg-[#F9C74F] hover:bg-[#F3B728] text-slate-900 font-bold px-5 py-3 text-sm flex items-center gap-2 shadow-sm transition-transform hover:scale-105"
                            style={HEAD_FONT}
                        >
                            Beli Paket Koin
                            <ArrowUpRight size={16} />
                        </button>
                    )}
                </div>
            </div>
        </section>
    );
}

function GridSaldoMentor({ saldo, onTarikDana, kurs = KURS_PER_KOIN, minTarik = MIN_TARIK }) {
    return (
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-accent/70 p-5 shadow-sm flex flex-col transition-all duration-200 hover:border-accent hover:shadow-md">
                <span className="w-10 h-10 rounded-xl bg-lightBg text-secondary flex items-center justify-center">
                    <Wallet size={18} />
                </span>
                <p className="mt-5 text-xs font-bold text-slate-500 tracking-wider uppercase" style={HEAD_FONT}>
                    Koin Utama
                </p>
                <p className="mt-2 text-primary">
                    <span className="text-3xl font-bold">{saldo.utama}</span>{" "}
                    <span className="text-sm text-slate-500">Koin</span>
                </p>
                <p className="mt-auto pt-6 text-sm text-slate-500 leading-relaxed">
                    Hasil top-up uang asli, tidak kedaluwarsa dan tidak dapat dicairkan tunai.
                </p>
            </div>

            <div className="bg-lightBg rounded-2xl border border-secondary p-5 shadow-sm flex flex-col transition-all duration-200 hover:shadow-md">
                <span className="w-10 h-10 rounded-xl bg-secondary text-white flex items-center justify-center">
                    <Sparkles size={18} />
                </span>
                <p className="mt-5 text-xs font-bold text-slate-500 tracking-wider uppercase" style={HEAD_FONT}>
                    Koin Promo Aktif
                </p>
                <p className="mt-2 text-primary">
                    <span className="text-3xl font-bold">{saldo.promo}</span>{" "}
                    <span className="text-sm text-slate-500">Koin</span>
                </p>
                <p className="mt-auto pt-6 text-sm text-slate-500 leading-relaxed">
                    Dipakai otomatis paling awal saat booking, berlaku 90 hari per lot.
                </p>
            </div>

            <div className="bg-white rounded-2xl border border-accent/70 p-5 shadow-sm flex flex-col transition-all duration-200 hover:border-accent hover:shadow-md">
                <span className="w-10 h-10 rounded-xl bg-lightBg text-secondary flex items-center justify-center">
                    <Lock size={18} />
                </span>
                <p className="mt-5 text-xs font-bold text-slate-500 tracking-wider uppercase" style={HEAD_FONT}>
                    Koin Tertahan
                </p>
                <p className="mt-2 text-primary">
                    <span className="text-3xl font-bold">{saldo.tertahan}</span>{" "}
                    <span className="text-sm text-slate-500">Koin</span>
                </p>
                <p className="mt-auto pt-6 text-sm text-slate-500 leading-relaxed">
                    Dikunci sementara pada booking aktif dan tidak kedaluwarsa selama ditahan.
                </p>
            </div>

            <div className="bg-primary text-white rounded-2xl border border-primary p-5 shadow-sm flex flex-col transition-all duration-200 hover:shadow-md">
                <span className="w-10 h-10 rounded-xl bg-accent text-primary flex items-center justify-center">
                    <Coins size={18} />
                </span>
                <p className="mt-5 text-xs font-bold text-accent tracking-wider uppercase" style={HEAD_FONT}>
                    Pendapatan Mentor
                </p>
                <p className="mt-2">
                    <span className="text-3xl font-bold">{saldo.redeemable}</span>{" "}
                    <span className="text-sm text-white/50">Koin</span>
                </p>
                <div className="mt-3 text-sm leading-relaxed">
                    <p className="font-bold">Setara {formatRupiah(saldo.redeemable * kurs)}</p>
                    <p className="text-accent">
                        Payout tertahan: <span className="text-white font-bold">{saldo.payoutTertahan} Koin</span>
                    </p>
                    <p className="text-accent">
                        Minimum tarik: <span className="text-white font-bold">{minTarik} Koin</span>
                    </p>
                </div>
                <button
                    type="button"
                    onClick={onTarikDana}
                    className="mt-auto rounded-full bg-white text-secondary hover:bg-lightBg font-bold px-4 py-2 text-sm flex items-center justify-center gap-2 transition-all duration-200 shadow-sm"
                    style={HEAD_FONT}
                >
                    <span className="mt-0">Tarik Dana (Payout)</span>
                    <ArrowUpRight size={16} />
                </button>
            </div>
        </section>
    );
}

function HeaderPayout({ saldo, onKembali, kurs = KURS_PER_KOIN }) {
    return (
        <div>
            <div className="mb-4">
                <button
                    type="button"
                    onClick={onKembali}
                    className="inline-flex items-center gap-2 rounded-full border border-secondary/40 bg-white px-4 py-2 text-xs font-bold text-secondary shadow-sm transition-all hover:bg-secondary/10"
                >
                    <ArrowLeft size={14} />
                    Kembali ke Dompet
                </button>
            </div>

            <div>
                <p className="text-xs font-bold text-secondary tracking-widest uppercase">
                    Pencairan Dana
                </p>
                <h1 className="text-3xl md:text-4xl font-normal text-primary mt-2">
                    Pencairan Dana Mentor
                </h1>
                <p className="text-sm text-slate-500 mt-2">
                    Konversi saldo pendapatan menjadi transfer bank atau e-wallet terverifikasi.
                </p>
            </div>

            <section className="mt-6 bg-primary text-white rounded-3xl p-7 shadow-sm grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-0">
                <div className="sm:pr-8 sm:border-r sm:border-white/20">
                    <p className="text-[11px] font-bold text-accent tracking-wider uppercase">
                        Saldo Siap Ditarik
                    </p>
                    <p className="mt-3">
                        <span className="text-4xl font-bold">{saldo.redeemable}</span>{" "}
                        <span className="text-lg text-accent">Koin</span>
                    </p>
                    <p className="text-sm mt-2 text-white/90">Setara {formatRupiah(saldo.redeemable * kurs)}</p>
                </div>
                <div className="sm:pl-8">
                    <p className="text-[11px] font-bold text-accent tracking-wider uppercase">
                        Saldo Dalam Proses
                    </p>
                    <p className="mt-3">
                        <span className="text-4xl font-bold">{saldo.payoutTertahan}</span>{" "}
                        <span className="text-lg text-accent">Koin</span>
                    </p>
                    <p className="text-sm mt-2 text-white/90">Sedang diproses oleh Finance Admin</p>
                </div>
            </section>
        </div>
    );
}

function KartuRekening({ rekening, onTambah, payoutAktif = false }) {
    return (
        <section className="bg-white rounded-2xl border border-accent/70 p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                    <span className="w-10 h-10 shrink-0 rounded-xl bg-lightBg text-secondary flex items-center justify-center mt-1">
                        <Wallet size={18} />
                    </span>
                    <div>
                        <p className="text-[11px] font-bold text-secondary tracking-wider uppercase">
                            Rekening Tujuan Aktif
                        </p>
                        <h2 className="text-xl font-bold text-primary mt-1">
                            {rekening
                                ? `${rekening.tipe === "bank" ? "Bank Transfer" : "E-Wallet"} • ${rekening.penyedia}`
                                : "Belum ada rekening"}
                        </h2>
                    </div>
                </div>

                {rekening &&
                    (rekening.terverifikasi ? (
                        <span className="rounded-full bg-lightBg text-primary text-xs font-bold px-3 py-1.5 flex items-center gap-1.5 shrink-0">
                            <Check size={14} />
                            Terverifikasi Finance Admin
                        </span>
                    ) : (
                        <span className="rounded-full bg-amber-100 text-amber-800 text-xs font-semibold px-3 py-1.5 flex items-center gap-1.5 shrink-0">
                            <Clock size={14} />
                            Menunggu verifikasi payout pertama
                        </span>
                    ))}
            </div>

            {rekening ? (
                <>
                    <div className="grid grid-cols-[1fr_auto] gap-3 mt-6">
                        <div className="bg-lightBg rounded-xl p-4">
                            <p className="text-xs text-slate-500">Nomor rekening</p>
                            <p className="text-xl text-primary mt-1 tracking-wide">{rekening.masked || sensorNomor(rekening.nomor, rekening.last4)}</p>
                        </div>
                        <div className="bg-lightBg rounded-xl p-4">
                            <p className="text-xs text-slate-500">Nama Pemilik</p>
                            <p className="text-sm font-bold text-primary mt-2">{rekening.nama}</p>
                        </div>
                    </div>
                    <div className="mt-4 flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-slate-100">
                        <button
                            type="button"
                            onClick={onTambah}
                            disabled={payoutAktif}
                            className={`rounded-full border font-bold px-4 py-2 text-xs transition-all duration-200 ${
                                payoutAktif
                                    ? "border-slate-200 text-slate-400 bg-slate-50 cursor-not-allowed"
                                    : "border-secondary text-secondary bg-white hover:bg-secondary/10"
                            }`}
                        >
                            Tambah / Ganti Rekening
                        </button>
                        {payoutAktif && (
                            <span className="text-[11px] font-medium text-amber-700">
                                Terkunci sementara selama ada pengajuan payout yang masih diproses.
                            </span>
                        )}
                    </div>
                </>
            ) : (
                <div className="mt-6 rounded-xl border border-dashed border-accent bg-[#F8FAF9] p-6 flex flex-col items-center text-center gap-2">
                    <span className="w-10 h-10 rounded-xl bg-lightBg text-secondary flex items-center justify-center">
                        <ShieldAlert size={18} />
                    </span>
                    <p className="text-sm font-bold text-primary">
                        Rekening tujuan belum ditambahkan
                    </p>
                    <p className="text-xs text-slate-500 max-w-xs">
                        Tambahkan rekening bank atau e-wallet atas namamu sebelum mengajukan penarikan dana.
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onTambah}
                            className="rounded-full bg-secondary hover:brightness-110 text-white font-medium px-4 py-2 text-xs flex items-center justify-center gap-2 transition-all duration-200 shadow-sm"
                        >
                            Tambah Rekening
                            <ArrowUpRight size={14} />
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
}

function FormRekening({ onSimpan, fokusSignal, rekeningAda, defaultNama = NAMA_MENTOR, payoutAktif = false, saving = false, errorMsg = "" }) {
    const [tipe, setTipe] = useState("bank");
    const [penyedia, setPenyedia] = useState(PENYEDIA.bank[0]);
    const [nomor, setNomor] = useState("");
    const [nama, setNama] = useState(defaultNama);
    const [tersimpan, setTersimpan] = useState(false);
    const nomorRef = useRef(null);
    const wadahRef = useRef(null);

    useEffect(() => {
        if (defaultNama) setNama(defaultNama);
    }, [defaultNama]);

    useEffect(() => {
        if (fokusSignal === 0) return;
        if (wadahRef.current) wadahRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
        if (nomorRef.current) nomorRef.current.focus();
    }, [fokusSignal]);

    const ganti = (t) => {
        setTipe(t);
        setPenyedia(PENYEDIA[t][0]);
        setTersimpan(false);
    };

    const bisaSimpan = !payoutAktif && !saving && nomor.trim().length >= 5 && nama.trim().length > 0;

    const simpan = async () => {
        if (!bisaSimpan) return;
        const ok = await onSimpan({ tipe, penyedia, nomor, nama: nama.trim() });
        if (ok !== false) {
            setNomor("");
            setTersimpan(true);
        }
    };

    const inputKelas =
        "w-full rounded-lg border border-accent bg-lightBg px-4 py-3 text-sm font-bold text-primary placeholder:font-semibold placeholder:text-slate-400 focus:border-secondary focus:outline-none transition-all duration-200";

    return (
        <section ref={wadahRef} className="bg-white rounded-2xl border border-accent/70 p-5 shadow-sm">
            <div className="flex items-center gap-3">
                <span className="w-10 h-10 shrink-0 rounded-xl bg-lightBg text-secondary flex items-center justify-center">
                    <ShieldCheck size={18} />
                </span>
                <div>
                    <p className="text-[11px] font-bold text-secondary tracking-wider uppercase">
                        Rekening Tujuan
                    </p>
                    <h2 className="text-xl font-bold text-primary mt-1">
                        Tambah / Ganti Rekening Tujuan
                    </h2>
                </div>
            </div>

            <div className="mt-5 rounded-full bg-lightBg p-1 grid grid-cols-2 gap-1" style={HEAD_FONT}>
                {[
                    { id: "bank", label: "Rekening Bank" },
                    { id: "ewallet", label: "E-Wallet" },
                ].map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        onClick={() => ganti(t.id)}
                        className={
                            tipe === t.id
                                ? "rounded-full bg-secondary text-white font-bold py-2 text-sm shadow-sm transition-all duration-200"
                                : "rounded-full text-primary font-bold py-2 text-sm hover:bg-white/60 transition-all duration-200"
                        }
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            <label className="block mt-4 text-sm font-bold text-primary" htmlFor="penyedia">
                Penyedia
            </label>
            <select
                id="penyedia"
                value={penyedia}
                onChange={(e) => setPenyedia(e.target.value)}
                className={`${inputKelas} mt-1.5`}
            >
                {PENYEDIA[tipe].map((p) => (
                    <option key={p} value={p}>
                        {p}
                    </option>
                ))}
            </select>

            <label className="block mt-4 text-sm font-bold text-primary" htmlFor="nomor-rekening">
                {tipe === "bank" ? "Nomor Rekening Lengkap" : "Nomor E-Wallet"}
            </label>
            <input
                id="nomor-rekening"
                ref={nomorRef}
                type="text"
                inputMode="numeric"
                value={nomor}
                onChange={(e) => {
                    setNomor(e.target.value.replace(/\D/g, ""));
                    setTersimpan(false);
                }}
                placeholder={tipe === "bank" ? "Masukkan nomor rekening" : "Masukkan nomor e-wallet"}
                className={`${inputKelas} mt-1.5`}
            />
            <p className="text-xs text-slate-500 mt-2 flex items-center gap-1.5">
                <Lock size={12} />
                Disimpan secara aman dan terenkripsi
            </p>

            <label className="block mt-4 text-sm font-bold text-primary" htmlFor="nama-pemilik">
                Nama Pemilik Rekening
            </label>
            <input
                id="nama-pemilik"
                type="text"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                className={`${inputKelas} mt-1.5`}
            />
            <p className="text-xs text-slate-500 mt-2">Wajib sama persis dengan nama akun Mentor</p>

            <div className="mt-4 rounded-xl bg-lightBg p-3.5 flex items-start gap-2">
                <AlertCircle size={14} className="text-secondary mt-0.5 shrink-0" />
                <div>
                    <p className="text-xs font-bold text-primary">
                        Ketentuan Rekening
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                        {payoutAktif
                            ? "Pengubahan rekening dikunci sementara karena ada pengajuan payout yang masih menunggu proses Finance Admin."
                            : "Mengganti rekening tidak dapat dilakukan saat ada pengajuan payout aktif, dan status terverifikasi akan diperbarui setelah pencairan berikutnya berhasil."}
                    </p>
                </div>
            </div>

            {errorMsg && (
                <p className="mt-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-semibold">
                    {errorMsg}
                </p>
            )}

            {bisaSimpan ? (
                <button
                    type="button"
                    onClick={simpan}
                    className="mt-4 w-full rounded-full bg-secondary hover:brightness-110 text-white font-medium px-4 py-2.5 text-sm flex items-center justify-center gap-2 transition-all duration-200 shadow-sm"
                    style={HEAD_FONT}
                >
                    {saving ? "Menyimpan..." : "Simpan Rekening"}
                </button>
            ) : (
                <button
                    type="button"
                    disabled
                    className="mt-4 w-full rounded-full bg-slate-200 text-slate-400 font-medium px-4 py-2.5 text-sm cursor-not-allowed select-none"
                    style={HEAD_FONT}
                >
                    {saving ? "Menyimpan..." : "Simpan Rekening"}
                </button>
            )}

            {tersimpan && (
                <p className="mt-3 text-xs text-secondary flex items-center gap-1.5 font-semibold" style={HEAD_FONT}>
                    <CheckCircle2 size={14} />
                    {rekeningAda
                        ? "Rekening baru tersimpan. Status verifikasi akan diperbarui saat Finance Admin menyelesaikan pencairan."
                        : "Rekening tersimpan dan siap digunakan untuk mengajukan penarikan dana."}
                </p>
            )}
        </section>
    );
}

function FormPayout({
    saldo,
    rekening,
    nominal,
    onNominal,
    sukses,
    onAjukan,
    minTarik = MIN_TARIK,
    kurs = KURS_PER_KOIN,
    feePercent = FEE_PERCENT_DEFAULT,
    submitting = false,
    errorMsg = "",
}) {
    const koin = parseInt(nominal, 10) || 0;
    const { bruto, biaya, bersih } = hitungPayout(koin, kurs, feePercent);

    let galat = null;
    if (nominal !== "" && koin < minTarik) galat = `Minimum penarikan ${minTarik} Koin.`;
    else if (koin > saldo.redeemable) galat = `Melebihi saldo tersedia (${saldo.redeemable} Koin).`;

    let blokir = null;
    if (!rekening) blokir = "Tambahkan rekening tujuan terlebih dahulu.";

    const bisaAjukan = !submitting && !sukses && !galat && !blokir && koin >= minTarik;

    return (
        <section className="bg-white rounded-2xl border border-accent/70 p-5 shadow-sm">
            <div className="flex items-center gap-3">
                <span className="w-10 h-10 shrink-0 rounded-xl bg-lightBg text-secondary flex items-center justify-center">
                    <Coins size={18} />
                </span>
                <div>
                    <p className="text-[11px] font-bold text-secondary tracking-wider uppercase">
                        Penarikan Dana
                    </p>
                    <h2 className="text-xl font-bold text-primary mt-1">
                        Ajukan Penarikan Dana
                    </h2>
                </div>
            </div>

            <div className="flex items-center justify-between mt-5">
                <label htmlFor="nominal-koin" className="text-sm font-bold text-primary">
                    Nominal Koin
                </label>
                <span className="text-xs font-bold text-secondary" style={HEAD_FONT}>
                    Minimum {minTarik} Koin
                </span>
            </div>

            <div
                className={`mt-1.5 flex items-center rounded-lg border bg-lightBg px-4 transition-all duration-200 focus-within:border-secondary ${galat ? "border-red-400" : "border-secondary"
                    } ${sukses ? "opacity-70" : ""}`}
            >
                <input
                    id="nominal-koin"
                    type="text"
                    inputMode="numeric"
                    value={nominal}
                    disabled={sukses}
                    onChange={(e) => onNominal(e.target.value.replace(/\D/g, ""))}
                    placeholder="0"
                    className="flex-1 bg-transparent py-3 text-lg font-bold text-primary focus:outline-none disabled:cursor-not-allowed"
                    style={HEAD_FONT}
                />
                <span className="text-sm font-bold text-secondary" style={HEAD_FONT}>
                    Koin
                </span>
            </div>

            {galat ? (
                <p className="mt-2 text-xs text-red-600 flex items-center gap-1.5">
                    <AlertCircle size={13} />
                    {galat}
                </p>
            ) : (
                <p className="mt-2 text-xs text-slate-500">
                    Maksimal satu pengajuan aktif per Mentor • Saldo tersedia {saldo.redeemable} Koin
                </p>
            )}

            <div className="mt-4 rounded-xl bg-lightBg p-4">
                <div className="flex items-center justify-between py-2 border-b border-accent/60 text-sm">
                    <span className="text-slate-500">Jumlah Koin Diajukan</span>
                    <span className="font-bold text-primary">{koin} Koin</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-accent/60 text-sm">
                    <span className="text-slate-500">Nominal Bruto</span>
                    <span className="font-bold text-primary">{formatRupiah(bruto)}</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-accent/60 text-sm">
                    <span className="text-slate-500">Biaya Administrasi Payout ({feePercent}%)</span>
                    <span className="font-bold text-red-600">- {formatRupiah(biaya)}</span>
                </div>
                <div className="mt-3 rounded-xl bg-white px-4 py-3 flex items-center justify-between">
                    <span className="text-sm font-bold text-primary">Nominal Bersih Diterima</span>
                    <span className="text-xl font-bold text-secondary" style={HEAD_FONT}>
                        {formatRupiah(bersih)}
                    </span>
                </div>
            </div>

            {blokir && !sukses && (
                <p className="mt-3 text-xs text-amber-800 bg-amber-100 rounded-xl px-3 py-2 flex items-center gap-1.5">
                    <AlertCircle size={14} className="shrink-0" />
                    {blokir}
                </p>
            )}

            {errorMsg && (
                <p className="mt-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
                    <AlertCircle size={14} className="shrink-0" />
                    {errorMsg}
                </p>
            )}

            {sukses ? (
                <>
                    <button
                        type="button"
                        disabled
                        className="mt-4 w-full rounded-full bg-slate-200 text-slate-400 font-medium px-4 py-2.5 text-sm flex items-center justify-center gap-2 cursor-not-allowed select-none"
                        style={HEAD_FONT}
                    >
                        Pengajuan Berhasil Dibuat
                        <Check size={16} />
                    </button>
                    <p
                        className="mt-3 text-xs text-secondary bg-secondary/10 rounded-xl px-3 py-2 flex items-center gap-1.5 font-semibold"
                    >
                        <CheckCircle2 size={14} className="shrink-0" />
                        Pengajuan sedang menunggu verifikasi Finance Admin dan koin telah dipindahkan ke saldo proses penarikan.
                    </p>
                </>
            ) : bisaAjukan ? (
                <button
                    type="button"
                    onClick={() => onAjukan(koin)}
                    className="mt-4 w-full rounded-full bg-secondary hover:brightness-110 text-white font-medium px-4 py-2.5 text-sm flex items-center justify-center gap-2 transition-all duration-200 shadow-sm"
                    style={HEAD_FONT}
                >
                    Ajukan Penarikan Dana
                    <ArrowUpRight size={16} />
                </button>
            ) : (
                <button
                    type="button"
                    disabled
                    className="mt-4 w-full rounded-full bg-slate-200 text-slate-400 font-medium px-4 py-2.5 text-sm cursor-not-allowed select-none"
                    style={HEAD_FONT}
                >
                    {submitting ? "Mengirim Pengajuan..." : "Ajukan Penarikan Dana"}
                </button>
            )}
        </section>
    );
}

function RiwayatPayout({ data }) {
    return (
        <section className="bg-white rounded-2xl border border-accent/70 p-5 shadow-sm">
            <div className="flex items-center gap-3">
                <span className="w-10 h-10 shrink-0 rounded-xl bg-lightBg text-secondary flex items-center justify-center">
                    <Clock size={18} />
                </span>
                <div>
                    <p className="text-[11px] font-bold text-secondary tracking-wider uppercase" style={HEAD_FONT}>
                        Audit Payout
                    </p>
                    <h2 className="text-xl font-bold text-primary mt-1" style={HEAD_FONT}>
                        Riwayat Payout
                    </h2>
                </div>
            </div>

            <ul className="mt-5">
                {data.length === 0 ? (
                    <li className="py-8 text-center text-sm text-slate-500">
                        Belum ada pengajuan penarikan dana.
                    </li>
                ) : (
                    data.map((item, index) => (
                        <li
                            key={item.id}
                            className={`py-3.5 transition-colors duration-200 hover:bg-[#F8FAF9] ${index > 0 ? "border-t border-slate-100" : ""
                                }`}
                        >
                            <div className="flex items-center justify-between gap-3">
                                <div>
                                    <p className="text-sm font-bold text-primary" style={HEAD_FONT}>
                                        {item.id}
                                    </p>
                                    <p className="text-xs text-slate-500 mt-1">{item.tanggal}</p>
                                </div>
                                <div className="flex items-center gap-3">
                                    <span className="text-sm font-bold text-primary" style={HEAD_FONT}>
                                        {item.koin} Koin
                                    </span>
                                    <span
                                        className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS_STYLE[item.status] || "bg-slate-100 text-slate-700"}`}
                                        style={HEAD_FONT}
                                    >
                                        {item.status}
                                    </span>
                                </div>
                            </div>
                            {item.catatan && <p className="mt-2 text-xs text-slate-600">{item.catatan}</p>}
                        </li>
                    ))
                )}
            </ul>
        </section>
    );
}

export default function DompetMentorPage({ initialHalaman = "dompet" }) {
    const session = useSession();
    const hasToken = Boolean(tokenStore.get()) && !session?.demo;
    const [halaman, setHalaman] = useState(initialHalaman);

    useEffect(() => {
        if (initialHalaman) {
            setHalaman(initialHalaman);
        }
    }, [initialHalaman]);

    const [rekening, setRekening] = useState(() => (hasToken ? null : REKENING_AWAL));
    const [hasActivePayout, setHasActivePayout] = useState(false);
    const [savingBank, setSavingBank] = useState(false);
    const [bankError, setBankError] = useState("");
    const [saldo, setSaldo] = useState(() =>
        hasToken
            ? { utama: 0, promo: 0, tertahan: 0, redeemable: 0, payoutTertahan: 0 }
            : SALDO_AWAL
    );
    const [riwayat, setRiwayat] = useState(() => (hasToken ? [] : RIWAYAT_AWAL));
    const [txList, setTxList] = useState([]);
    const [filterTx, setFilterTx] = useState("Semua");
    const [packagesData, setPackagesData] = useState(PAKET_LIST);
    const [minTarik, setMinTarik] = useState(MIN_TARIK);
    const [kursKoin, setKursKoin] = useState(KURS_PER_KOIN);
    const [feePercent, setFeePercent] = useState(FEE_PERCENT_DEFAULT);
    const [nominal, setNominal] = useState("100");
    const [sukses, setSukses] = useState(false);
    const [submittingPayout, setSubmittingPayout] = useState(false);
    const [payoutError, setPayoutError] = useState("");
    const [fokusSignal, setFokusSignal] = useState(0);

    const [modalTopupTerbuka, setModalTopupTerbuka] = useState(false);
    const [paketTerpilih, setPaketTerpilih] = useState(null);
    const [topupAktif, setTopupAktif] = useState(null);
    const [sisaDetik, setSisaDetik] = useState(WAKTU_BAYAR_AWAL);
    const [statusBayar, setStatusBayar] = useState("pending");
    const [errorBayar, setErrorBayar] = useState("");
    const paketRef = useRef(null);

    const loadAll = useCallback(async () => {
        if (!hasToken) return;
        try {
            const [mentorW, menteeW, payoutRes, pkgRes, txRes, bankRes] = await Promise.all([
                getWallet("mentor"),
                getWallet("mentee").catch(() => null),
                listMentorPayouts(),
                getWalletPackages(),
                getWalletTransactions("Semua"),
                getMentorBankAccount().catch(() => null),
            ]);
            setSaldo({
                utama: Number(menteeW?.main ?? 0),
                promo: Number(menteeW?.promo ?? 0),
                tertahan: Number(menteeW?.held ?? 0),
                redeemable: Number(mentorW?.redeemable ?? payoutRes?.balance?.redeemable ?? 0),
                payoutTertahan: Number(mentorW?.held_payout ?? payoutRes?.balance?.held_payout ?? 0),
            });
            if (payoutRes?.rules?.min_coins != null) {
                setMinTarik(Number(payoutRes.rules.min_coins));
            }
            if (payoutRes?.rules?.idr_per_coin != null) {
                setKursKoin(Number(payoutRes.rules.idr_per_coin));
            } else if (mentorW?.kurs_per_koin != null) {
                setKursKoin(Number(mentorW.kurs_per_koin));
            }
            if (payoutRes?.rules?.fee_percent != null) {
                setFeePercent(Number(payoutRes.rules.fee_percent));
            }
            const rawPayouts = Array.isArray(payoutRes?.data) ? payoutRes.data : [];
            setRiwayat(
                rawPayouts.map((p) => ({
                    id: `#PY-${String(p.id).padStart(4, "0")}`,
                    tanggal: p.created_at
                        ? new Date(p.created_at).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })
                        : "-",
                    koin: Number(p.coins ?? 0),
                    status: p.status === "menunggu" ? "menunggu_admin" : p.status === "dibayar" ? "berhasil" : "ditolak",
                    catatan: p.review_note || (p.transfer_ref ? `Ref Transfer: ${p.transfer_ref}` : null),
                }))
            );
            if (bankRes && "bank_account" in bankRes) {
                const b = bankRes.bank_account;
                setRekening(
                    b
                        ? {
                              id: b.id,
                              tipe: b.account_type || "bank",
                              penyedia: b.bank_name,
                              nama: b.account_name,
                              last4: b.account_number_last4,
                              masked: b.account_number_masked,
                              terverifikasi: Boolean(b.is_verified),
                          }
                        : null
                );
                setHasActivePayout(Boolean(bankRes.has_active_payout));
            } else {
                setHasActivePayout(rawPayouts.some((p) => p.status === "menunggu"));
            }
            if (Array.isArray(pkgRes?.packages) && pkgRes.packages.length > 0) {
                setPackagesData(
                    pkgRes.packages.map((p, idx) => ({
                        id: p.id,
                        harga: Number(p.harga),
                        utama: Number(p.utama),
                        bonus: Number(p.bonus),
                        label: p.label ?? null,
                        orderNo: String(8821 + idx),
                    }))
                );
            }
            const rawTx = Array.isArray(txRes?.data) ? txRes.data : [];
            setTxList(
                rawTx.map((t) => ({
                    id: t.id,
                    waktu: formatTxWaktu(t.created_at),
                    jenis: t.type,
                    saldoJenis: t.balance_type || "-",
                    mutasi: Number(t.amount),
                    rupiah: t.amount_idr != null ? Number(t.amount_idr) : null,
                    sesudah: Number(t.balance_after),
                }))
            );
        } catch {
        }
    }, [hasToken]);

    useEffect(() => {
        if (hasToken) {
            loadAll();
        }
    }, [hasToken, loadAll]);

    useEffect(() => {
        if (!modalTopupTerbuka) return undefined;
        const timer = setInterval(() => {
            setSisaDetik((prev) => (prev > 0 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(timer);
    }, [modalTopupTerbuka]);

    const filteredTx = useMemo(() => {
        if (filterTx === "Semua") return txList;
        return txList.filter((r) => r.jenis === filterTx);
    }, [txList, filterTx]);

    const [creatingTopup, setCreatingTopup] = useState(false);

    const bukaModalTopup = async (paket) => {
        if (creatingTopup) return;
        setPaketTerpilih(paket);
        setTopupAktif(null);
        setErrorBayar("");
        setSisaDetik(WAKTU_BAYAR_AWAL);
        setStatusBayar("pending");
        setModalTopupTerbuka(true);

        if (hasToken) {
            setCreatingTopup(true);
            try {
                const res = await createTopup(paket.id);
                const topup = res?.topup;
                if (topup) {
                    setTopupAktif(topup);
                    if (topup.expires_at) {
                        const sec = Math.max(
                            60,
                            Math.floor((new Date(topup.expires_at).getTime() - Date.now()) / 1000)
                        );
                        setSisaDetik(sec);
                    }
                }
            } catch (err) {
                setErrorBayar(err?.message || "Gagal membuat invoice top-up.");
            } finally {
                setCreatingTopup(false);
            }
        }
    };

    const [checkingStatus, setCheckingStatus] = useState(false);

    const handleCekStatusTopup = useCallback(async (silent = false) => {
        if (!hasToken || !topupAktif?.id) return;
        if (!silent) {
            setCheckingStatus(true);
            setErrorBayar("");
        }
        try {
            const res = await getTopupDetail(topupAktif.id);
            const t = res?.topup;
            if (t?.status === "success") {
                setTopupAktif(t);
                await loadAll();
                await refreshSessionProfile().catch(() => {});
                setStatusBayar("paid");
            } else if (t?.status === "expired") {
                setSisaDetik(0);
            } else if (!silent) {
                setErrorBayar("Pembayaran belum terdeteksi lunas di Midtrans. Selesaikan pembayaran lalu coba cek lagi.");
            }
        } catch (err) {
            if (!silent) setErrorBayar(err?.message || "Gagal memeriksa status pembayaran.");
        } finally {
            if (!silent) setCheckingStatus(false);
        }
    }, [hasToken, topupAktif?.id, loadAll]);

    useEffect(() => {
        if (!modalTopupTerbuka || statusBayar !== "awaiting_gateway" || !topupAktif?.id) return undefined;
        const poll = setInterval(() => {
            handleCekStatusTopup(true);
        }, 4000);
        return () => clearInterval(poll);
    }, [modalTopupTerbuka, statusBayar, topupAktif?.id, handleCekStatusTopup]);

    const tutupModalTopup = () => setModalTopupTerbuka(false);

    const handleLanjutBayar = async () => {
        setErrorBayar("");
        if (creatingTopup) return;
        if (!hasToken) {
            setStatusBayar("redirect");
            return;
        }
        if (!topupAktif?.id) {
            setErrorBayar("Invoice belum siap atau gagal dibuat. Tutup modal lalu coba lagi.");
            return;
        }
        if (topupAktif.payment_url) {
            window.open(topupAktif.payment_url, "_blank", "noopener,noreferrer");
            setStatusBayar("awaiting_gateway");
            return;
        }
        if (topupAktif.can_simulate_pay === false) {
            setErrorBayar("Gateway pembayaran belum tersedia. Hubungi admin.");
            return;
        }
        setStatusBayar("redirect");
        try {
            await simulatePayTopup(topupAktif.id);
            await loadAll();
            await refreshSessionProfile().catch(() => {});
            setStatusBayar("paid");
        } catch (err) {
            setStatusBayar("pending");
            setErrorBayar(err?.message || "Gagal memproses pembayaran.");
        }
    };

    const scrollKePaket = () => {
        if (halaman !== "dompet") {
            setHalaman("dompet");
            setTimeout(() => {
                paketRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }, 100);
        } else {
            paketRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }
    };

    const bukaPayout = () => {
        setHalaman("payout");
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const kembaliKeDompet = () => {
        setHalaman("dompet");
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const kirimPayout = async (koin) => {
        setPayoutError("");
        if (!hasToken) {
            const idBaru = "#PY-9022";
            setSaldo((s) => ({
                ...s,
                redeemable: s.redeemable - koin,
                payoutTertahan: s.payoutTertahan + koin,
            }));
            setRiwayat((r) => [
                { id: idBaru, tanggal: "19 Mei 2026", koin, status: "menunggu_admin", catatan: null },
                ...r,
            ]);
            setSukses(true);
            return;
        }

        if (!rekening || submittingPayout) return;
        setSubmittingPayout(true);
        try {
            const payload = rekening.id ? { coins: koin } : {
                coins: koin,
                bank_name: rekening.penyedia,
                account_name: rekening.nama,
                account_number: rekening.nomor,
            };
            await createMentorPayout(payload);
            setSukses(true);
            await loadAll();
        } catch (err) {
            setPayoutError(err?.message || "Gagal mengajukan penarikan dana.");
        } finally {
            setSubmittingPayout(false);
        }
    };

    const simpanRekening = async (rekeningBaru) => {
        setBankError("");
        if (!hasToken) {
            setRekening({ ...rekeningBaru, terverifikasi: false });
            return true;
        }
        setSavingBank(true);
        try {
            const res = await saveMentorBankAccount({
                account_type: rekeningBaru.tipe,
                bank_name: rekeningBaru.penyedia,
                account_name: rekeningBaru.nama,
                account_number: rekeningBaru.nomor,
            });
            const b = res?.bank_account;
            if (b) {
                setRekening({
                    id: b.id,
                    tipe: b.account_type || "bank",
                    penyedia: b.bank_name,
                    nama: b.account_name,
                    last4: b.account_number_last4,
                    masked: b.account_number_masked,
                    terverifikasi: Boolean(b.is_verified),
                });
            }
            setHasActivePayout(Boolean(res?.has_active_payout));
            return true;
        } catch (err) {
            setBankError(err?.message || "Gagal menyimpan rekening tujuan.");
            return false;
        } finally {
            setSavingBank(false);
        }
    };

    return (
        <div className="min-h-screen bg-lightBg font-sans">
            <main className="max-w-7xl mx-auto px-4 md:px-8 py-6">
                {halaman === "dompet" ? (
                    <div className="space-y-6">
                        <BannerKoin onTopUp={scrollKePaket} kurs={kursKoin} />
                        <GridSaldoMentor saldo={saldo} onTarikDana={bukaPayout} kurs={kursKoin} minTarik={minTarik} />
                        <PaketTopUp
                            paketTerpilih={modalTopupTerbuka && paketTerpilih ? paketTerpilih.id : null}
                            onBeli={bukaModalTopup}
                            sectionRef={paketRef}
                            packages={packagesData}
                        />
                        {hasToken && (
                            <TabelRiwayat
                                data={filteredTx}
                                filterAktif={filterTx}
                                onFilter={setFilterTx}
                            />
                        )}
                    </div>
                ) : (
                    <div>
                        <HeaderPayout
                            saldo={saldo}
                            onKembali={kembaliKeDompet}
                            kurs={kursKoin}
                        />

                        <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
                            <div className="space-y-5">
                                <KartuRekening
                                    rekening={rekening}
                                    onTambah={() => setFokusSignal((n) => n + 1)}
                                    payoutAktif={hasActivePayout}
                                />
                                <FormPayout
                                    saldo={saldo}
                                    rekening={rekening}
                                    nominal={nominal}
                                    onNominal={(val) => {
                                        setNominal(val);
                                        if (sukses) setSukses(false);
                                        if (payoutError) setPayoutError("");
                                    }}
                                    sukses={sukses}
                                    onAjukan={kirimPayout}
                                    minTarik={minTarik}
                                    kurs={kursKoin}
                                    feePercent={feePercent}
                                    submitting={submittingPayout}
                                    errorMsg={payoutError}
                                />
                            </div>

                            <div className="space-y-5">
                                <FormRekening
                                    onSimpan={simpanRekening}
                                    fokusSignal={fokusSignal}
                                    rekeningAda={Boolean(rekening)}
                                    defaultNama={hasToken ? (session?.name || "") : NAMA_MENTOR}
                                    payoutAktif={hasActivePayout}
                                    saving={savingBank}
                                    errorMsg={bankError}
                                />
                                <RiwayatPayout data={riwayat} />
                            </div>
                        </div>
                    </div>
                )}
            </main>

            {modalTopupTerbuka && paketTerpilih && (
                <ModalInvoice
                    paket={paketTerpilih}
                    sisaDetik={sisaDetik}
                    status={statusBayar}
                    paymentUrl={topupAktif?.payment_url || null}
                    checkingStatus={checkingStatus}
                    creatingInvoice={creatingTopup}
                    canPay={!hasToken || Boolean(topupAktif?.id)}
                    onCekStatus={() => handleCekStatusTopup(false)}
                    orderNoLabel={topupAktif?.order_no ? `#${topupAktif.order_no}` : undefined}
                    errorMsg={errorBayar}
                    onTutup={tutupModalTopup}
                    onLanjutBayar={handleLanjutBayar}
                />
            )}
        </div>
    );
}