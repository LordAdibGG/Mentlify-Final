import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  EyeOff,
  Inbox,
  RotateCcw,
  Search,
  Star,
  X,
} from "lucide-react";
import {
  hideAdminReview,
  listAdminReviews,
  restoreAdminReview,
} from "../../api/booking.js";

function StarsRow({ value }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} dari 5 bintang`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={13}
          className={n <= value ? "fill-amber-400 text-amber-400" : "text-slate-300"}
        />
      ))}
    </span>
  );
}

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

export default function AdminReviewModerationTab({ canModerate, onCountChange, onFeedback }) {
  const [filterMode, setFilterMode] = useState("reported");
  const [searchTerm, setSearchTerm] = useState("");
  const [reviews, setReviews] = useState([]);
  const [reportedCount, setReportedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [hideTarget, setHideTarget] = useState(null);
  const [hideNote, setHideNote] = useState("");
  const [hideError, setHideError] = useState("");

  const loadReviews = useCallback(async () => {
    setLoading(true);
    try {
      const query = {};
      if (filterMode === "reported") query.reported = 1;
      else if (filterMode === "tampil") query.status = "tampil";
      else if (filterMode === "disembunyikan") query.status = "disembunyikan";
      if (searchTerm.trim()) query.q = searchTerm.trim();

      const [res, repRes] = await Promise.all([
        listAdminReviews(query),
        listAdminReviews({ reported: 1, status: "tampil" }).catch(() => ({ data: [] })),
      ]);

      const list = Array.isArray(res?.data) ? res.data : [];
      setReviews(list);
      const repList = Array.isArray(repRes?.data) ? repRes.data : [];
      setReportedCount(repList.length);
      if (onCountChange) onCountChange(repList.length);
    } catch (err) {
      if (onFeedback) onFeedback({ type: "error", text: err?.message || "Gagal memuat daftar ulasan." });
    } finally {
      setLoading(false);
    }
  }, [filterMode, searchTerm, onCountChange, onFeedback]);

  useEffect(() => {
    const t = setTimeout(loadReviews, 200);
    return () => clearTimeout(t);
  }, [loadReviews]);

  const submitHide = async (e) => {
    e.preventDefault();
    if (!hideTarget || busy || !canModerate) return;
    if (hideNote.trim().length < 5) {
      setHideError("Alasan moderasi minimal 5 karakter.");
      return;
    }
    setBusy(true);
    setHideError("");
    try {
      await hideAdminReview(hideTarget.id, hideNote.trim());
      setHideTarget(null);
      setHideNote("");
      if (onFeedback) {
        onFeedback({
          type: "ok",
          text: "Ulasan disembunyikan. Rating mentor otomatis dihitung ulang.",
        });
      }
      await loadReviews();
    } catch (err) {
      setHideError(err?.message || "Gagal menyembunyikan ulasan.");
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (rev) => {
    if (busy || !canModerate) return;
    setBusy(true);
    try {
      await restoreAdminReview(rev.id, "Ditampilkan kembali oleh Trust & Safety Admin.");
      if (onFeedback) onFeedback({ type: "ok", text: "Ulasan ditampilkan kembali." });
      await loadReviews();
    } catch (err) {
      if (onFeedback) onFeedback({ type: "error", text: err?.message || "Gagal memulihkan ulasan." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { key: "reported", label: `Ulasan Dilaporkan (${reportedCount})` },
            { key: "semua", label: "Semua Ulasan" },
            { key: "tampil", label: "Tampil" },
            { key: "disembunyikan", label: "Disembunyikan" },
          ].map((tab) => {
            const active = filterMode === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilterMode(tab.key)}
                className={`rounded-xl px-4 py-1.5 text-xs font-bold transition-all ${
                  active
                    ? "bg-secondary text-white shadow-sm"
                    : "border border-accent bg-white text-secondary hover:bg-lightBg"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari ulasan, nama, atau ID booking..."
            className="w-full rounded-xl border border-accent bg-lightBg py-2 pl-9 pr-3 text-xs font-medium text-primary placeholder:text-slate-400 focus:border-secondary focus:outline-none"
          />
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
              Daftar Ulasan Sesi
            </p>
            <h3 className="mt-0.5 text-xl font-bold text-primary">
              Daftar Ulasan &amp; Rating Sesi
            </h3>
          </div>
          <span className="rounded-full bg-lightBg px-3 py-1 text-xs font-bold text-secondary border border-accent">
            {reviews.length} ulasan
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] table-fixed text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="w-[29%] px-4 py-3.5">Skor &amp; Teks Ulasan</th>
                <th className="w-[17%] px-4 py-3.5">Mentee Pemberi</th>
                <th className="w-[16%] px-4 py-3.5">Mentor &amp; Booking</th>
                <th className="w-[16%] px-4 py-3.5">Tanggal &amp; Pelapor</th>
                <th className="w-[10%] px-4 py-3.5">Status</th>
                <th className="w-[12%] px-4 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-slate-500">
                    Memuat daftar ulasan...
                  </td>
                </tr>
              ) : reviews.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-14 text-center">
                    <div className="flex flex-col items-center gap-2 text-slate-500">
                      <Inbox size={32} className="text-accent" />
                      <p className="text-sm font-bold text-primary">Tidak ada ulasan pada filter ini</p>
                      <p className="text-xs">
                        Ulasan yang dilaporkan oleh Mentor atau disembunyikan admin akan tampil di sini.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                reviews.map((r) => {
                  const isHidden = r.status === "disembunyikan";
                  const hiddenTotal = Number(r.mentee_hidden_count ?? 0);
                  return (
                    <tr
                      key={r.id}
                      className="border-t border-slate-100 text-xs text-slate-700 align-top hover:bg-lightBg/40"
                    >
                      <td className="px-4 py-4 space-y-1.5">
                        <StarsRow value={r.rating} />
                        <p className="text-sm text-primary leading-relaxed">
                          {r.comment || <span className="italic text-slate-400">Tanpa teks ulasan tertulis.</span>}
                        </p>
                        {isHidden && r.moderation_note && (
                          <p className="rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-medium text-red-700">
                            Catatan moderasi: {r.moderation_note}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-400">Ulasan asli dari Mentee</p>
                      </td>

                      <td className="px-4 py-4 space-y-1.5">
                        <p className="text-sm font-bold text-primary">{r.mentee?.name || "-"}</p>
                        <span
                          className={`inline-block rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                            hiddenTotal >= 3
                              ? "bg-red-100 text-red-700"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          Sudah disembunyikan: {hiddenTotal}/3
                        </span>
                        {(hiddenTotal >= 3 || r.has_open_account_review) && (
                          <p className="text-[11px] font-bold text-red-600">
                            Akun otomatis masuk daftar peninjauan
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-4">
                        <p className="text-sm font-bold text-primary">{r.mentor?.name || "-"}</p>
                        <p className="mt-1 text-slate-500">#BK-{r.booking_id}</p>
                      </td>

                      <td className="px-4 py-4 space-y-1">
                        <p className="text-sm font-semibold text-primary">{formatDate(r.created_at)}</p>
                        {r.reported ? (
                          <div>
                            <span className="inline-block rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              Dilaporkan oleh {r.reporter?.name || "Mentor"}
                            </span>
                            {r.report_reason && (
                              <p className="mt-1 text-[11px] text-slate-500">{r.report_reason}</p>
                            )}
                          </div>
                        ) : (
                          <p className="text-slate-400">Tidak dilaporkan</p>
                        )}
                      </td>

                      <td className="px-4 py-4">
                        <span
                          className={`inline-block rounded-full px-3 py-1 text-[11px] font-bold ${
                            isHidden
                              ? "bg-red-100 text-red-700"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>

                      <td className="px-4 py-4 text-right">
                        {!isHidden ? (
                          <button
                            type="button"
                            disabled={!canModerate || busy}
                            onClick={() => {
                              setHideTarget(r);
                              setHideNote("");
                              setHideError("");
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-red-400 bg-white px-3 py-1.5 text-xs font-bold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <EyeOff size={13} /> Sembunyikan
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!canModerate || busy}
                            onClick={() => handleRestore(r)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-accent bg-white px-3 py-1.5 text-xs font-bold text-secondary transition hover:bg-lightBg disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <RotateCcw size={13} /> Tampilkan
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {hideTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-primary/50 p-4"
          onClick={() => setHideTarget(null)}
          role="presentation"
        >
          <form
            onSubmit={submitHide}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-accent bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-red-600">
                  Konfirmasi Moderasi Ulasan
                </p>
                <h4 className="mt-1 text-lg font-extrabold text-primary">
                  Sembunyikan Ulasan #{hideTarget.id}?
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setHideTarget(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
              <AlertCircle size={15} className="mt-0.5 shrink-0" />
              <p>
                Skor ulasan ini akan dikeluarkan dari perhitungan rata-rata dan rating Mentor akan diperbarui otomatis.
                Jika mencapai 3 kali ulasan disembunyikan, akun Mentee otomatis masuk ke daftar peninjauan.
              </p>
            </div>

            <div>
              <label htmlFor="alasan-moderasi" className="block text-xs font-bold text-primary mb-1.5">
                Alasan Moderasi (min. 5 karakter)
              </label>
              <textarea
                id="alasan-moderasi"
                rows={3}
                value={hideNote}
                onChange={(e) => setHideNote(e.target.value)}
                placeholder="Contoh: Ulasan mengandung kata kasar atau data pribadi."
                className="w-full rounded-xl border border-accent bg-lightBg p-3 text-xs text-primary focus:border-secondary focus:outline-none"
              />
              {hideError && (
                <p className="mt-1.5 text-xs font-semibold text-red-600">{hideError}</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setHideTarget(null)}
                className="rounded-xl border border-accent bg-white px-4 py-2 text-xs font-bold text-secondary hover:bg-lightBg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-red-500 px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60"
              >
                {busy ? "Memproses..." : "Sembunyikan Ulasan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
