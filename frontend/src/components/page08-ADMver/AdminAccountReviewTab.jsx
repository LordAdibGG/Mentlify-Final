import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Eye,
  Inbox,
  Lock,
  ShieldAlert,
  User,
  X,
} from "lucide-react";
import {
  decideAdminAccountReview,
  fetchAccountReviewDocumentBlob,
  listAdminAccountReviews,
} from "../../api/booking.js";
import { classifySafeDocumentBlob } from "../../lib/safeMedia.js";

const TRIGGER_LABELS = {
  pembatalan_mendadak_berulang: "Pembatalan mendadak berulang",
  sengketa_berulang: "Sengketa ketidakhadiran berulang",
  ulasan_melanggar: "Ulasan melanggar ketentuan",
  manual: "Pemeriksaan manual",
};

const DECISION_OPTIONS = [
  { id: "tidak_ada_tindakan", label: "Tidak Ada Tindakan Tambahan" },
  { id: "peringatan", label: "Kirim Peringatan Tertulis" },
  { id: "rekomendasi_tangguhkan", label: "Rekomendasikan Penangguhan ke System Administrator" },
  { id: "rekomendasi_blokir", label: "Rekomendasikan Pemblokiran ke System Administrator" },
];

const DECISION_LABELS = Object.fromEntries(DECISION_OPTIONS.map((o) => [o.id, o.label]));

function formatDate(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function AdminAccountReviewTab({ canDecide, onCountChange, onFeedback }) {
  const [statusFilter, setStatusFilter] = useState("terbuka");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(null);

  const [decision, setDecision] = useState("rekomendasi_tangguhkan");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const [docModal, setDocModal] = useState(null);

  const loadAccountReviews = useCallback(async () => {
    setLoading(true);
    try {
      const [res, openRes] = await Promise.all([
        listAdminAccountReviews(statusFilter),
        listAdminAccountReviews("terbuka").catch(() => ({ data: [] })),
      ]);
      const list = Array.isArray(res?.data) ? res.data : [];
      const openList = Array.isArray(openRes?.data) ? openRes.data : [];
      setItems(list);
      if (onCountChange) onCountChange(openList.length);
      setSelectedId((prev) => {
        if (prev && list.some((x) => x.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      if (onFeedback) onFeedback({ type: "error", text: err?.message || "Gagal memuat daftar peninjauan akun." });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, onCountChange, onFeedback]);

  useEffect(() => {
    loadAccountReviews();
  }, [loadAccountReviews]);

  const selected = items.find((x) => x.id === selectedId) || items[0] || null;

  const handleOpenDocument = async () => {
    if (!selected) return;
    try {
      const { blob, contentType } = await fetchAccountReviewDocumentBlob(selected.id);
      const safe = await classifySafeDocumentBlob(blob, contentType);
      const url = URL.createObjectURL(safe.blob);
      setDocModal((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { url, kind: safe.kind, contentType: safe.contentType, name: selected.user?.name || "Pengguna" };
      });
    } catch (err) {
      if (onFeedback) onFeedback({ type: "error", text: err?.message || "Gagal membuka dokumen verifikasi." });
    }
  };

  const closeDocModal = () => {
    setDocModal(null);
  };

  useEffect(() => {
    const url = docModal?.url;
    if (!url) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setDocModal(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      URL.revokeObjectURL(url);
    };
  }, [docModal?.url]);

  const handleSubmitDecision = async (e) => {
    e.preventDefault();
    if (!selected || !canDecide || busy || selected.status !== "terbuka") return;
    if (note.trim().length < 10) {
      if (onFeedback) onFeedback({ type: "error", text: "Catatan peninjauan minimal 10 karakter." });
      return;
    }
    setBusy(true);
    try {
      await decideAdminAccountReview(selected.id, decision, note.trim());
      setNote("");
      if (onFeedback) {
        onFeedback({
          type: "ok",
          text: "Keputusan peninjauan akun berhasil disimpan.",
        });
      }
      await loadAccountReviews();
    } catch (err) {
      if (onFeedback) onFeedback({ type: "error", text: err?.message || "Gagal menyelesaikan peninjauan akun." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3.5">
        {[
          { key: "terbuka", label: "Terbuka" },
          { key: "selesai", label: "Selesai" },
          { key: "semua", label: "Semua" },
        ].map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setStatusFilter(f.key)}
            className={`rounded-xl px-4 py-1.5 text-xs font-bold transition ${
              statusFilter === f.key
                ? "bg-secondary text-white shadow-sm"
                : "border border-accent bg-white text-secondary hover:bg-lightBg"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[380px_minmax(0,1fr)] items-start">
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                Antrean Peninjauan
              </p>
              <h3 className="mt-0.5 text-lg font-bold text-primary">Akun Ditinjau Admin</h3>
            </div>
            <span className="rounded-full bg-lightBg px-2.5 py-1 text-xs font-bold text-secondary border border-accent">
              {items.length} kasus
            </span>
          </div>

          <div className="max-h-[700px] overflow-y-auto">
            {loading ? (
              <p className="p-6 text-center text-xs text-slate-500">Memuat data peninjauan akun...</p>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 p-10 text-center text-slate-500">
                <Inbox size={32} className="text-accent" />
                <p className="text-sm font-bold text-primary">Tidak ada akun dalam antrean</p>
                <p className="text-xs">
                  Peninjauan otomatis terbuka bila terdapat pembatalan mendadak berulang, ketidakhadiran berulang, atau pelanggaran ulasan.
                </p>
              </div>
            ) : (
              <ul>
                {items.map((item) => {
                  const active = selected?.id === item.id;
                  return (
                    <li key={item.id} className="border-b border-slate-100">
                      <button
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className={`flex w-full items-center justify-between gap-3 border-l-4 px-4 py-4 text-left transition ${
                          active ? "border-secondary bg-lightBg" : "border-transparent hover:bg-lightBg/50"
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary/15 text-secondary">
                              <User size={15} />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-primary">{item.user?.name}</p>
                              <p className="text-[11px] text-slate-500">
                                {item.user?.role === "mentor" ? "Mentor" : "Mentee"} · {item.status}
                              </p>
                            </div>
                          </div>
                          <span className="inline-block rounded-md bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                            {TRIGGER_LABELS[item.trigger_type] || item.trigger_type}
                          </span>
                          <p className="truncate text-xs text-slate-500">{item.summary}</p>
                        </div>
                        <ArrowRight size={14} className="shrink-0 text-slate-400" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          {!selected ? (
            <div className="flex min-h-[460px] flex-col items-center justify-center gap-2 text-center text-slate-500">
              <ShieldAlert size={36} className="text-accent" />
              <p className="text-sm font-bold text-primary">Pilih akun yang akan ditinjau di sebelah kiri</p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-secondary/15 text-secondary">
                    <User size={22} />
                  </span>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                      Peninjauan Akun · {selected.status.toUpperCase()}
                    </p>
                    <h3 className="text-xl font-bold text-primary">{selected.user?.name}</h3>
                    <p className="text-xs text-slate-500">
                      {selected.user?.role === "mentor" ? "Mentor" : "Mentee"} · {selected.user?.prodi || "UMRAH"} ·{" "}
                      Status akun: <strong>{selected.user?.account_status}</strong>
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                  {selected.status}
                </span>
              </div>

              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 flex items-start gap-2.5">
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-red-600" />
                <div>
                  <p className="font-bold">{TRIGGER_LABELS[selected.trigger_type] || selected.trigger_type}</p>
                  <p className="mt-0.5">{selected.summary || "-"}</p>
                </div>
              </div>

              <div>
                <h4 className="text-sm font-bold text-primary mb-2.5">Ringkasan Riwayat Pelanggaran</h4>
                <div className="grid grid-cols-3 gap-3 mb-3 text-xs">
                  <div className="rounded-xl bg-lightBg p-3 border border-accent/60">
                    <p className="text-slate-500">Pelanggaran Mentor</p>
                    <p className="mt-1 text-lg font-extrabold text-primary">{selected.stats?.violations_count ?? 0}</p>
                  </div>
                  <div className="rounded-xl bg-lightBg p-3 border border-accent/60">
                    <p className="text-slate-500">Ulasan Disembunyikan</p>
                    <p className="mt-1 text-lg font-extrabold text-primary">{selected.stats?.hidden_reviews_count ?? 0}</p>
                  </div>
                  <div className="rounded-xl bg-lightBg p-3 border border-accent/60">
                    <p className="text-slate-500">Sengketa Terbuka</p>
                    <p className="mt-1 text-lg font-extrabold text-primary">{selected.stats?.open_disputes_count ?? 0}</p>
                  </div>
                </div>

                {(selected.violations || []).length > 0 && (
                  <ul className="space-y-2 text-xs">
                    {selected.violations.map((v, idx) => (
                      <li key={v.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-[#F8FAF9] px-3.5 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-lightBg text-[11px] font-bold text-secondary">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <span className="font-medium text-primary">
                            {v.note || v.type} {v.booking_id ? `(Booking #${v.booking_id})` : ""}
                          </span>
                        </div>
                        <span className="text-slate-400 shrink-0">{formatDate(v.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-b border-slate-100 pb-4">
                <button
                  type="button"
                  disabled={!selected.has_verification_document}
                  onClick={handleOpenDocument}
                  className="inline-flex items-center gap-2 rounded-xl border border-secondary bg-white px-4 py-2 text-xs font-bold text-secondary hover:bg-lightBg disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400"
                >
                  <Eye size={14} /> Lihat Dokumen Verifikasi Akun Terkait
                </button>
                <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                  <Lock size={12} />
                  Riwayat akses dokumen tercatat oleh sistem dan hanya tersedia selama peninjauan berstatus terbuka.
                </p>
              </div>

              {selected.status === "selesai" ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs">
                  <p className="font-bold uppercase text-emerald-800">Keputusan Peninjauan Selesai</p>
                  <p className="mt-1 text-sm font-bold text-primary">
                    {DECISION_LABELS[selected.decision] || selected.decision}
                  </p>
                  <p className="mt-1 text-slate-700">{selected.decision_note}</p>
                  <p className="mt-1 text-slate-500">Diputus: {formatDate(selected.reviewed_at)}</p>
                </div>
              ) : (
                canDecide && (
                  <form onSubmit={handleSubmitDecision} className="space-y-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                      Keputusan Peninjauan
                    </p>
                    <p className="text-sm font-bold text-primary">Tindak lanjut yang direkomendasikan</p>

                    <div className="space-y-2">
                      {DECISION_OPTIONS.map((opt) => (
                        <label
                          key={opt.id}
                          className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-xs font-bold transition ${
                            decision === opt.id
                              ? "border-secondary bg-lightBg text-primary"
                              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          <input
                            type="radio"
                            name="account_decision"
                            value={opt.id}
                            checked={decision === opt.id}
                            onChange={() => setDecision(opt.id)}
                            className="accent-secondary"
                          />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>

                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                      <p className="font-bold">Batas Kewenangan</p>
                      <p className="mt-0.5">
                        Eksekusi penangguhan atau pemblokiran akun dilakukan langsung oleh <strong>System Administrator</strong>.
                      </p>
                    </div>

                    <div>
                      <label htmlFor="catatan-peninjauan" className="block text-xs font-bold text-primary mb-1.5">
                        Catatan Peninjauan (min. 10 karakter)
                      </label>
                      <textarea
                        id="catatan-peninjauan"
                        rows={3}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Tuliskan hasil peninjauan dan dasar rekomendasi..."
                        className="w-full rounded-xl border border-accent bg-lightBg p-3 text-xs text-primary focus:border-secondary focus:outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-secondary px-5 py-3 text-sm font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-60"
                    >
                      <Check size={15} /> {busy ? "Menyimpan..." : "Selesaikan Peninjauan Akun"}
                    </button>
                  </form>
                )
              )}
            </div>
          )}
        </section>
      </div>

      {docModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-primary/60 p-4"
          onClick={closeDocModal}
          role="dialog"
          aria-modal="true"
          aria-label="Dokumen Verifikasi"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-accent bg-white p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-xs font-bold text-secondary">Dokumen Verifikasi (Read-Only)</p>
                <h4 className="text-base font-bold text-primary">{docModal.name}</h4>
              </div>
              <button type="button" aria-label="Tutup dokumen" onClick={closeDocModal} className="rounded-full p-1 text-slate-400 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-auto rounded-xl border border-slate-200 bg-lightBg p-2 flex justify-center">
              {docModal.kind === "pdf" ? (
                <iframe src={docModal.url} title="Dokumen Verifikasi" className="h-[65vh] w-full rounded-lg" />
              ) : (
                <img src={docModal.url} alt="Dokumen Verifikasi" className="max-h-[65vh] object-contain" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
