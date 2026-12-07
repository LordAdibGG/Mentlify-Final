import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    AlertCircle,
    ArrowLeft,
    ArrowRight,
    ArrowUpRight,
    Check,
    Lock,
    ShieldCheck,
} from "lucide-react";
import { ADMIN_LABEL, useSession } from "../../api/session.js";
import { tokenStore } from "../../api/client.js";
import {
    getAdminPayout,
    getAdminPayoutSummary,
    listAdminPayouts,
    payAdminPayout,
    rejectAdminPayout,
} from "../../api/wallet.js";

const INITIAL_ROWS = [];

const FILTERS = [
    { key: "menunggu_admin", label: "Menunggu Admin", showCount: true },
    { key: "berhasil", label: "Dibayar", showCount: false },
    { key: "ditolak_gagal", label: "Ditolak", showCount: false },
];

const STATUS_LABEL = {
    menunggu_admin: "menunggu admin",
    berhasil: "sudah dibayar",
    ditolak_gagal: "ditolak",
};

const TABLE_COLUMNS = [
    { label: "ID Payout", className: "w-[11%]" },
    { label: "Mentor", className: "w-[15%]" },
    { label: "Koin", className: "w-[8%]" },
    { label: "Bruto", className: "w-[12%]" },
    { label: "Biaya", className: "w-[11%]" },
    { label: "Bersih", className: "w-[12%]" },
    { label: "Status Rekening", className: "w-[17%]" },
    { label: "Pengajuan", className: "w-[14%]" },
];

const formatRupiah = (value) => "Rp" + value.toLocaleString("id-ID");

const pad2 = (n) => String(n).padStart(2, "0");

const normalizeName = (name) => name.trim().replace(/\s+/g, " ").toUpperCase();

function AdminHeader({ user, onLogout, isSuperAdmin, onNavigate }) {
    return (
        <header className="bg-white border-b border-accent/70 px-6 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
            <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-secondary text-white font-bold text-lg shadow-sm">
                    M
                </div>
                <div>
                    <h1 className="text-base font-extrabold text-primary">Portal Finance Admin</h1>
                    <p className="text-[11px] text-slate-500 font-medium">Divisi Rekonsiliasi &amp; Payout</p>
                </div>
            </div>

            {isSuperAdmin && (
                <nav aria-label="Navigasi Portal System Administrator" className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => onNavigate("/admin/super")}
                        className="rounded-full border border-accent bg-white px-3.5 py-1.5 text-xs font-bold text-secondary hover:bg-lightBg"
                    >
                        System Administrator
                    </button>
                    <button
                        type="button"
                        onClick={() => onNavigate("/admin/verifikasi-mentor")}
                        className="rounded-full border border-accent bg-white px-3.5 py-1.5 text-xs font-bold text-secondary hover:bg-lightBg"
                    >
                        Mentor Verifier
                    </button>
                    <button
                        type="button"
                        onClick={() => onNavigate("/admin/sengketa")}
                        className="rounded-full border border-accent bg-white px-3.5 py-1.5 text-xs font-bold text-secondary hover:bg-lightBg"
                    >
                        Trust &amp; Safety Admin
                    </button>
                    <button
                        type="button"
                        onClick={() => onNavigate("/admin/keuangan")}
                        className="rounded-full bg-secondary px-3.5 py-1.5 text-xs font-bold text-white shadow-sm"
                    >
                        Finance Admin
                    </button>
                </nav>
            )}

            <div className="flex items-center gap-3">
                <div className="hidden sm:block text-right leading-tight">
                    <p className="text-sm font-bold text-primary">{user.name}</p>
                    <p className="text-xs text-slate-500">{user.roleLabel}</p>
                </div>
                <button
                    type="button"
                    onClick={onLogout}
                    className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-white px-3.5 py-1.5 text-xs font-bold text-red-500 transition hover:bg-red-50 focus:outline-none"
                >
                    <ArrowLeft size={13} />
                    Keluar
                </button>
            </div>
        </header>
    );
}

function PageHeader({ totalMenunggu }) {
    return (
        <div className="flex items-start justify-between gap-4">
            <div>
                <h2 className="text-3xl font-normal text-primary">Persetujuan Payout</h2>
                <p className="text-sm text-slate-500 mt-2">
                    Validasi rekening, rekonsiliasi, dan eksekusi disbursement Mentor.
                </p>
            </div>

            <div className="rounded-xl bg-secondary px-5 py-4 flex items-center gap-4 shadow-sm shrink-0">
                <span className="text-sm text-accent">Total Menunggu</span>
                <span className="text-3xl font-extrabold text-white leading-none">
                    {pad2(totalMenunggu)}
                </span>
            </div>
        </div>
    );
}

function RekeningBadge({ status }) {
    const verified = status === "Terverifikasi";
    return (
        <span
            className={
                "rounded-xl inline-block px-3 py-1 text-xs font-bold " +
                (verified ? "bg-lightBg text-primary" : "bg-amber-100 text-amber-800")
            }
        >
            {status}
        </span>
    );
}

function PayoutQueueTable({
    rows,
    filters,
    activeFilter,
    onFilterChange,
    selectedId,
    onSelectRow,
    counts,
}) {
    return (
        <section className="rounded-xl bg-white border border-slate-200 min-w-0">
            <div className="px-5 pt-5 pb-4 border-b border-slate-100">
                <p className="text-[11px] font-bold text-secondary tracking-wider uppercase">
                    Payout Queue
                </p>
                <h3 className="text-xl font-bold text-primary mt-1">
                    Antrean Penarikan Dana
                </h3>
            </div>

            <div className="px-5 py-4 flex flex-wrap items-center gap-2">
                {filters.map((f) => {
                    const active = f.key === activeFilter;
                    return (
                        <button
                            key={f.key}
                            type="button"
                            onClick={() => onFilterChange(f.key)}
                            className={
                                "rounded-xl px-4 py-1.5 text-sm font-bold transition-all " +
                                (active
                                    ? "bg-secondary text-white shadow-sm"
                                    : "border border-accent bg-white text-secondary hover:bg-slate-50")
                            }
                        >
                            {f.label}
                            {f.showCount ? ` (${counts[f.key] ?? 0})` : ""}
                        </button>
                    );
                })}
            </div>

            <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] table-fixed text-left border-collapse">
                    <thead>
                        <tr className="bg-slate-100">
                            {TABLE_COLUMNS.map((col) => (
                                <th
                                    key={col.label}
                                    className={
                                        "px-4 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wide " +
                                        col.className
                                    }
                                >
                                    {col.label}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.length === 0 ? (
                            <tr>
                                <td
                                    colSpan={TABLE_COLUMNS.length}
                                    className="px-4 py-12 text-center text-sm text-slate-500 border-t border-accent/60"
                                >
                                    Tidak ada payout pada status ini.
                                </td>
                            </tr>
                        ) : (
                            rows.map((row) => {
                                const selected = row.id === selectedId;
                                return (
                                    <tr
                                        key={row.id}
                                        onClick={() => onSelectRow(row.id)}
                                        className={
                                            "cursor-pointer border-t border-accent/60 text-sm text-slate-700 transition-colors " +
                                            (selected ? "bg-lightBg" : "bg-white hover:bg-slate-50")
                                        }
                                    >
                                        <td
                                            className={
                                                "px-4 py-4 font-bold break-words " +
                                                (selected
                                                    ? "text-secondary border-l-4 border-secondary"
                                                    : "text-slate-600 border-l-4 border-transparent")
                                            }
                                        >
                                            {row.id}
                                        </td>
                                        <td className="px-4 py-4">{row.mentor}</td>
                                        <td className="px-4 py-4">{row.koin}</td>
                                        <td className="px-4 py-4">{formatRupiah(row.bruto)}</td>
                                        <td className="px-4 py-4">{formatRupiah(row.biaya)}</td>
                                        <td className="px-4 py-4">{formatRupiah(row.bersih)}</td>
                                        <td className="px-4 py-4">
                                            <RekeningBadge status={row.statusRekening} />
                                        </td>
                                        <td className="px-4 py-4">{row.pengajuan}</td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </section>
    );
}

function SquareCheckbox({ checked, disabled, onChange, id }) {
    return (
        <span className="relative inline-flex w-4 h-4 shrink-0 mt-0.5">
            <input
                id={id}
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={(e) => onChange(e.target.checked)}
                className="peer absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
            />
            <span
                aria-hidden="true"
                className={
                    "rounded-xl w-4 h-4 border flex items-center justify-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-secondary/50 " +
                    (checked
                        ? "bg-secondary border-secondary text-white"
                        : "bg-white border-slate-400")
                }
            >
                {checked && <Check size={12} strokeWidth={3} />}
            </span>
        </span>
    );
}

function ExecutionPanel({
    row,
    isVerified,
    onVerifiedChange,
    transferRef,
    onTransferRefChange,
    reason,
    onReasonChange,
    result,
    onApprove,
    onReject,
    canExecute,
    busy,
}) {
    if (!row) {
        return (
            <aside className="rounded-xl bg-white border border-slate-200 p-5">
                <p className="text-[11px] font-bold text-secondary tracking-wider uppercase">
                    Detail Payout
                </p>
                <h3 className="text-xl font-bold text-primary mt-1">Eksekusi Payout</h3>
                <p className="text-sm text-slate-500 mt-4">
                    Pilih salah satu baris pada antrean untuk melihat detail dan
                    mengeksekusi payout.
                </p>
            </aside>
        );
    }

    const pending = row.status === "menunggu_admin";
    const nameMatch = normalizeName(row.mentor) === normalizeName(row.namaPemilik);
    const canApprove = canExecute && !busy && pending && isVerified && transferRef.trim().length > 0;
    const canReject = canExecute && !busy && pending && reason.trim().length >= 5;

    const approveClass = canApprove
        ? "rounded-xl bg-secondary hover:brightness-110 text-white font-bold"
        : "rounded-xl bg-slate-200 text-slate-400 font-bold cursor-not-allowed select-none";

    const rejectClass = canReject
        ? "rounded-xl border border-red-400 bg-white hover:bg-red-50 text-red-500 font-bold"
        : "rounded-xl border border-red-400 bg-slate-200 text-slate-400 font-bold cursor-not-allowed select-none";

    return (
        <aside className="rounded-xl bg-white border border-slate-200 p-5">
            <div className="flex items-start gap-3">
                <span className="rounded-xl w-10 h-10 bg-lightBg flex items-center justify-center text-secondary shrink-0">
                    <ShieldCheck size={18} />
                </span>
                <div>
                    <p className="text-[11px] font-bold text-secondary tracking-wider uppercase">
                        Detail {row.id}
                    </p>
                    <h3 className="text-xl font-bold text-primary mt-0.5">
                        Eksekusi Payout
                    </h3>
                </div>
            </div>

            <div className="rounded-xl bg-lightBg p-4 mt-5">
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-xs text-slate-500 uppercase">Nama akun mentor</p>
                        <p className="text-sm font-bold text-primary mt-1 break-words">
                            {row.mentor.toUpperCase()}
                        </p>
                    </div>
                    <ArrowRight size={14} className="text-primary mt-5 shrink-0" />
                    <div className="min-w-0 w-[45%]">
                        <p className="text-xs text-slate-500 uppercase">
                            Nama pemilik rekening
                        </p>
                        <p className="text-sm font-bold text-primary mt-1 break-words">
                            {row.namaPemilik}
                        </p>
                    </div>
                </div>
                <p
                    className={
                        "mt-3 text-xs font-bold flex items-center gap-1.5 " +
                        (nameMatch ? "text-primary" : "text-red-500")
                    }
                >
                    {nameMatch ? <Check size={14} /> : <AlertCircle size={14} />}
                    {nameMatch ? "Nama Cocok" : "Nama Tidak Cocok"}
                </p>
            </div>

            <div className="rounded-xl bg-white border border-accent p-4 mt-4">
                <p className="text-sm font-bold text-secondary flex items-center gap-2">
                    <Lock size={14} />
                    Nomor Rekening Tujuan
                </p>
                <p className="text-2xl font-semibold text-primary mt-3 break-all">
                    {row.rekening}
                </p>
                <p className="text-sm text-slate-500 mt-3">
                    {row.bank} · Akses tercatat di riwayat aktivitas sistem
                </p>
            </div>

            <label
                htmlFor="verifikasi-rekening"
                className={
                    "rounded-xl bg-lightBg p-4 mt-4 flex items-start gap-3 " +
                    (pending ? "cursor-pointer" : "cursor-not-allowed opacity-80")
                }
            >
                <SquareCheckbox
                    id="verifikasi-rekening"
                    checked={isVerified}
                    disabled={!pending || !canExecute}
                    onChange={onVerifiedChange}
                />
                <span>
                    <span className="block text-sm font-bold text-primary">
                        Verifikasi &amp; tandai rekening ini sah
                    </span>
                    <span className="block text-sm text-slate-600 mt-1">
                        Dapat dipakai ulang oleh Mentor untuk payout berikutnya.
                    </span>
                </span>
            </label>

            <div className="rounded-xl bg-primary text-white p-4 mt-4">
                <div className="grid grid-cols-3 gap-3 pb-3 border-b border-white/20">
                    <div>
                        <p className="text-xs text-accent">Koin</p>
                        <p className="text-sm font-bold mt-1">{row.koin}</p>
                    </div>
                    <div>
                        <p className="text-xs text-accent">Bruto</p>
                        <p className="text-sm font-bold mt-1">{formatRupiah(row.bruto)}</p>
                    </div>
                    <div>
                        <p className="text-xs text-accent">Biaya ({row.bruto > 0 ? Math.round((row.biaya / row.bruto) * 100) : 5}%)</p>
                        <p className="text-sm font-bold mt-1">-{formatRupiah(row.biaya)}</p>
                    </div>
                </div>
                <p className="text-xs text-accent mt-3">Transfer Bersih</p>
                <p className="text-2xl font-bold text-accent mt-1">
                    {formatRupiah(row.bersih)}
                </p>
            </div>

            <label
                htmlFor="transfer-ref"
                className="block text-sm font-bold text-primary mt-5"
            >
                Nomor Referensi Transfer Bank
            </label>
            <input
                id="transfer-ref"
                type="text"
                value={transferRef}
                disabled={!pending || !canExecute}
                onChange={(e) => onTransferRefChange(e.target.value)}
                placeholder="Contoh: TRF-BCA-20261203"
                className="rounded-xl w-full mt-2 bg-lightBg border border-accent px-3 py-2.5 text-sm font-semibold text-primary placeholder:text-slate-400 focus:outline-none focus:border-secondary disabled:cursor-not-allowed disabled:opacity-70"
            />

            <label
                htmlFor="alasan-penolakan"
                className="block text-sm font-bold text-primary mt-4"
            >
                Alasan Penolakan (min. 5 karakter)
            </label>
            <textarea
                id="alasan-penolakan"
                value={reason}
                disabled={!pending || !canExecute}
                onChange={(e) => onReasonChange(e.target.value)}
                placeholder="Wajib diisi jika payout ditolak…"
                rows={3}
                className="rounded-xl w-full mt-2 bg-lightBg border border-accent p-3 text-sm font-semibold text-primary placeholder:text-slate-400 resize-none focus:outline-none focus:border-secondary disabled:cursor-not-allowed disabled:opacity-70"
            />

            <div className="mt-4 space-y-2">
                <button
                    type="button"
                    onClick={onApprove}
                    disabled={!canApprove}
                    className={
                        approveClass +
                        " w-full px-4 py-3 text-sm flex items-center justify-center gap-2 transition-all duration-200"
                    }
                >
                    Setujui &amp; Kirim Disbursement
                    <ArrowUpRight size={16} />
                </button>
                <button
                    type="button"
                    onClick={onReject}
                    disabled={!canReject}
                    className={
                        rejectClass +
                        " w-full px-4 py-3 text-sm transition-all duration-200"
                    }
                >
                    Tolak Payout &amp; Kembalikan Koin
                </button>
            </div>

            <div aria-live="polite">
                {result ? (
                    <p className="mt-4 text-sm font-bold text-secondary flex items-start gap-2">
                        <Check size={14} className="mt-1 shrink-0" />
                        <span>{result.text}</span>
                    </p>
                ) : (
                    !pending && (
                        <p className="mt-4 text-sm text-slate-500">
                            Payout ini berstatus “{STATUS_LABEL[row.status]}” dan tidak
                            menunggu tindakan admin.
                        </p>
                    )
                )}
            </div>
        </aside>
    );
}

export default function AdminFinancePage({ onLogout }) {
    const navigate = useNavigate();
    const session = useSession();
    const isSuperAdmin = session?.adminRole === "super_admin";
    const canExecute = session?.adminRole === "admin_keuangan";
    const hasToken = Boolean(tokenStore.get()) && !session?.demo;
    const handleLogout = onLogout || (() => navigate('/login'));

    const [rows, setRows] = useState(INITIAL_ROWS);
    const [summary, setSummary] = useState(null);
    const [loading, setLoading] = useState(hasToken);
    const [busy, setBusy] = useState(false);
    const [activeFilter, setActiveFilter] = useState("menunggu_admin");
    const [selectedId, setSelectedId] = useState(null);

    const [verifiedMap, setVerifiedMap] = useState({});
    const [transferRefMap, setTransferRefMap] = useState({});
    const [reasonMap, setReasonMap] = useState({});
    const [resultMap, setResultMap] = useState({});
    const [decryptedAccountMap, setDecryptedAccountMap] = useState({});
    const [errorMsg, setErrorMsg] = useState("");

    const mapPayoutRow = (p) => ({
        rawId: p.id,
        id: `#PY-${String(p.id).padStart(4, "0")}`,
        mentor: p.mentor_name || `Mentor #${p.mentor_id}`,
        namaPemilik: p.account_name || "-",
        bank: p.bank_name || "-",
        rekening: p.account_number || "-",
        koin: Number(p.coins ?? 0),
        bruto: Number(p.amount_idr ?? 0),
        biaya: Number(p.fee_idr ?? 0),
        bersih: Number(p.net_idr ?? 0),
        bankVerified: Boolean(p.bank_verified),
        statusRekening: p.bank_verified ? "Terverifikasi" : "Perlu Verifikasi",
        pengajuan: p.created_at
            ? new Date(p.created_at).toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
            : "-",
        status: p.status === "menunggu" ? "menunggu_admin" : p.status === "dibayar" ? "berhasil" : "ditolak_gagal",
        transferRef: p.transfer_ref || "",
        reviewNote: p.review_note || "",
    });

    const loadPayouts = useCallback(async () => {
        if (!hasToken) {
            setLoading(false);
            return;
        }
        try {
            const [listRes, sumRes] = await Promise.all([
                listAdminPayouts(),
                getAdminPayoutSummary(),
            ]);
            const raw = Array.isArray(listRes?.data) ? listRes.data : [];
            const mapped = raw.map(mapPayoutRow);
            setRows(mapped);
            setSummary(sumRes || null);
            setSelectedId((prev) => {
                if (prev && mapped.some((r) => r.id === prev)) return prev;
                const firstPending = mapped.find((r) => r.status === "menunggu_admin");
                return firstPending?.id || mapped[0]?.id || null;
            });
        } catch (err) {
            setErrorMsg(err?.message || "Gagal memuat data payout dari server.");
        } finally {
            setLoading(false);
        }
    }, [hasToken]);

    useEffect(() => {
        loadPayouts();
    }, [loadPayouts]);

    const data = rows;

    const counts = useMemo(() => {
        return data.reduce((acc, row) => {
            acc[row.status] = (acc[row.status] || 0) + 1;
            return acc;
        }, {});
    }, [data]);

    const visibleRows = useMemo(
        () => data.filter((row) => row.status === activeFilter),
        [data, activeFilter]
    );

    const selectedRow = visibleRows.find((row) => row.id === selectedId) || visibleRows[0] || null;

    useEffect(() => {
        if (!hasToken || !canExecute || !selectedRow?.rawId) return undefined;
        if (decryptedAccountMap[selectedRow.id]) return undefined;
        let cancelled = false;
        getAdminPayout(selectedRow.rawId)
            .then((res) => {
                if (cancelled) return;
                const full = res?.payout?.account_number;
                if (full) {
                    setDecryptedAccountMap((prev) => ({ ...prev, [selectedRow.id]: full }));
                }
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [hasToken, canExecute, selectedRow?.id, selectedRow?.rawId, decryptedAccountMap]);

    const resolvedSelectedRow = selectedRow
        ? {
              ...selectedRow,
              rekening:
                  (canExecute && decryptedAccountMap[selectedRow.id]) ||
                  selectedRow.rekening,
          }
        : null;
    const selectedPending = selectedRow?.status === "menunggu_admin";
    const isVerified = selectedRow
        ? selectedPending
            ? (verifiedMap[selectedRow.id] ?? Boolean(selectedRow.bankVerified))
            : true
        : false;
    const transferRef = selectedRow
        ? (transferRefMap[selectedRow.id] ?? (selectedRow.transferRef || ""))
        : "";
    const reason = selectedRow ? (reasonMap[selectedRow.id] ?? selectedRow.reviewNote ?? "") : "";
    const result = selectedRow ? resultMap[selectedRow.id] : null;

    const handleVerifiedChange = (checked) => {
        if (!selectedRow) return;
        setVerifiedMap((prev) => ({ ...prev, [selectedRow.id]: checked }));
    };

    const handleTransferRefChange = (value) => {
        if (!selectedRow) return;
        setTransferRefMap((prev) => ({ ...prev, [selectedRow.id]: value }));
    };

    const handleReasonChange = (value) => {
        if (!selectedRow) return;
        setReasonMap((prev) => ({ ...prev, [selectedRow.id]: value }));
    };

    const handleApprove = async () => {
        if (!selectedRow || !selectedPending || !isVerified || !canExecute || busy) return;
        setBusy(true);
        setErrorMsg("");
        try {
            const refCode = transferRef.trim() || `TRF-${selectedRow.rawId}`;
            await payAdminPayout(selectedRow.rawId, refCode);
            setResultMap((prev) => ({
                ...prev,
                [selectedRow.id]: {
                    type: "approve",
                    text: `Payout berhasil ditandai dibayar (${refCode}).`,
                },
            }));
            await loadPayouts();
        } catch (err) {
            setErrorMsg(err?.message || "Gagal menyetujui payout.");
        } finally {
            setBusy(false);
        }
    };

    const handleReject = async () => {
        if (!selectedRow || !selectedPending || reason.trim().length < 5 || !canExecute || busy) return;
        setBusy(true);
        setErrorMsg("");
        try {
            await rejectAdminPayout(selectedRow.rawId, reason.trim());
            setResultMap((prev) => ({
                ...prev,
                [selectedRow.id]: {
                    type: "reject",
                    text: `Payout ditolak. ${selectedRow.koin} Koin dikembalikan ke saldo pendapatan mentor.`,
                },
            }));
            await loadPayouts();
        } catch (err) {
            setErrorMsg(err?.message || "Gagal menolak payout.");
        } finally {
            setBusy(false);
        }
    };

    const adminUser = {
        name: session?.name || "Finance Admin",
        roleLabel: ADMIN_LABEL[session?.adminRole] || "Finance Admin",
    };

    return (
        <div className="min-h-screen bg-lightBg text-slate-800">
            <AdminHeader
                user={adminUser}
                onLogout={handleLogout}
                isSuperAdmin={isSuperAdmin}
                onNavigate={navigate}
            />

            <main className="px-8 py-7 space-y-5">
                <PageHeader totalMenunggu={counts.menunggu_admin || 0} />

                {isSuperAdmin && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 flex items-center gap-2">
                        <Lock size={15} className="shrink-0" />
                        Mode baca untuk System Administrator. Hanya Finance Admin yang berwenang menyetujui atau menolak pencairan dana.
                    </div>
                )}

                {errorMsg && (
                    <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                        {errorMsg}
                    </div>
                )}

                {summary && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="rounded-xl bg-white border border-accent/70 p-4">
                            <p className="text-xs font-bold text-slate-500 uppercase">Komisi Platform Sesi</p>
                            <p className="mt-1 text-xl font-extrabold text-primary">{formatRupiah(summary.session_commission?.main_idr ?? 0)}</p>
                            <p className="text-xs text-slate-500">{summary.session_commission?.main_coins ?? 0} Koin Utama + {summary.session_commission?.promo_coins ?? 0} Promo</p>
                        </div>
                        <div className="rounded-xl bg-white border border-accent/70 p-4">
                            <p className="text-xs font-bold text-slate-500 uppercase">Total Payout Dibayar</p>
                            <p className="mt-1 text-xl font-extrabold text-secondary">{formatRupiah(summary.payouts_paid?.net_idr ?? 0)}</p>
                            <p className="text-xs text-slate-500">{summary.payouts_paid?.count ?? 0} transaksi · Fee {formatRupiah(summary.payout_fee?.fee_idr ?? summary.payouts_paid?.fee_idr ?? 0)}</p>
                        </div>
                        <div className="rounded-xl bg-white border border-accent/70 p-4">
                            <p className="text-xs font-bold text-slate-500 uppercase">Antrean Menunggu Transfer</p>
                            <p className="mt-1 text-xl font-extrabold text-primary">{formatRupiah(summary.payouts_pending?.net_idr ?? 0)}</p>
                            <p className="text-xs text-slate-500">{summary.payouts_pending?.count ?? 0} permintaan ({summary.payouts_pending?.coins ?? 0} Koin)</p>
                        </div>
                    </div>
                )}

                {loading ? (
                    <div className="rounded-xl border border-accent/70 bg-white p-10 text-center text-sm text-slate-500">
                        Memuat antrean payout dari server...
                    </div>
                ) : (
                    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_400px] gap-5 items-start">
                        <PayoutQueueTable
                            rows={visibleRows}
                            filters={FILTERS}
                            activeFilter={activeFilter}
                            onFilterChange={setActiveFilter}
                            selectedId={selectedRow?.id || null}
                            onSelectRow={setSelectedId}
                            counts={counts}
                        />

                        <ExecutionPanel
                            row={resolvedSelectedRow}
                            isVerified={isVerified}
                            onVerifiedChange={handleVerifiedChange}
                            transferRef={transferRef}
                            onTransferRefChange={handleTransferRefChange}
                            reason={reason}
                            onReasonChange={handleReasonChange}
                            result={result}
                            onApprove={handleApprove}
                            onReject={handleReject}
                            canExecute={canExecute}
                            busy={busy}
                        />
                    </div>
                )}
            </main>
        </div>
    );
}
