import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  Inbox,
  Lock,
  Paperclip,
  Scale,
  Send,
  ShieldCheck,
  User,
} from "lucide-react";
import { ADMIN_LABEL, logout as apiLogout, useSession } from "../../api/session.js";
import { tokenStore } from "../../api/client.js";
import {
  addAdminDisputeNote,
  decideAdminDispute,
  fetchAdminBookingMessages,
  fetchDisputeAttachmentBlob,
  fetchMessageAttachmentBlob,
  getAdminDispute,
  listAdminAccountReviews,
  listAdminDisputes,
  listAdminReviews,
  listAdminSupportTickets,
  reviewAdminDispute,
} from "../../api/booking.js";
import AdminReviewModerationTab from "./AdminReviewModerationTab.jsx";
import AdminAccountReviewTab from "./AdminAccountReviewTab.jsx";
import AdminSupportTicketTab from "./AdminSupportTicketTab.jsx";

const STATUS_BADGE = {
  terbuka: "bg-amber-100 text-amber-800",
  ditinjau: "bg-sky-100 text-secondary",
  diputus: "bg-emerald-100 text-emerald-800",
};

const STATUS_LABEL = {
  terbuka: "Terbuka",
  ditinjau: "Ditinjau",
  diputus: "Diputus",
};

const RESOLUTION_LABELS = {
  refund_penuh: "Kembalikan Penuh ke Mentee (100%)",
  distribusi: "Bagi Proporsional",
  tolak: "Cairkan Koin ke Mentor",
};

function formatDateTime(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRemaining(seconds, overdue) {
  if (overdue) return "Melewati batas SLA";
  if (seconds == null) return "-";
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hours >= 24) {
    return `Sisa ${Math.floor(hours / 24)} hari ${hours % 24} jam`;
  }
  return `Sisa ${hours} jam ${mins} menit`;
}

function getSystemSuggestion(detail) {
  if (!detail) return null;
  const hasMentorCheckin = Boolean(detail.booking?.checkin_mentor_at ?? detail.booking?.checkin_at);
  if (detail.reason === "mentor_tidak_hadir" && !hasMentorCheckin) {
    return {
      title: "Saran sistem: Kembalikan penuh ke Mentee (100%)",
      desc: "Mentor belum check-in pada jadwal sesi dan terdapat laporan ketidakhadiran dari Mentee.",
    };
  }
  if (hasMentorCheckin && detail.reason === "mentor_tidak_hadir") {
    return {
      title: "Perlu Tinjauan Manual",
      desc: "Mentor tercatat sudah check-in namun Mentee mengajukan laporan ketidakhadiran. Periksa seluruh bukti sebelum memutus.",
    };
  }
  return {
    title: "Tinjauan manual admin",
    desc: "Periksa bukti dua arah & lampiran klarifikasi sebelum menetapkan putusan final.",
  };
}

export default function AdminDisputePanel({ initialTab = "sengketa", onLogout }) {
  const navigate = useNavigate();
  const session = useSession();
  const isSuperAdmin = session?.adminRole === "super_admin";
  const canDecide = session?.adminRole === "admin_sengketa";
  const hasToken = Boolean(tokenStore.get()) && !session?.demo;

  const [activeTab, setActiveTab] = useState(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const [filterStatus, setFilterStatus] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [items, setItems] = useState([]);
  const [disputeCount, setDisputeCount] = useState(0);
  const [reviewCount, setReviewCount] = useState(0);
  const [accountReviewCount, setAccountReviewCount] = useState(0);
  const [ticketCount, setTicketCount] = useState(0);
  const [loadingList, setLoadingList] = useState(hasToken);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [noteInput, setNoteInput] = useState("");
  const [decision, setDecision] = useState("refund_penuh");
  const [menteePercent, setMenteePercent] = useState(50);
  const [recordViolation, setRecordViolation] = useState(true);
  const [decisionNote, setDecisionNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", text: "" });
  const [disputeChat, setDisputeChat] = useState(null);
  const [loadingChat, setLoadingChat] = useState(false);

  const loadDisputes = useCallback(async () => {
    if (!hasToken) {
      setLoadingList(false);
      return;
    }
    try {
      const query = {};
      if (filterStatus) query.status = filterStatus;
      if (overdueOnly) query.overdue = 1;
      const res = await listAdminDisputes(query);
      const list = Array.isArray(res?.data) ? res.data : [];
      setItems(list);
      setDisputeCount(list.filter((d) => d.status !== "diputus").length);
      setSelectedId((prev) => {
        if (prev && list.some((x) => x.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      setFeedback({ type: "error", text: err?.message || "Gagal memuat daftar sengketa." });
    } finally {
      setLoadingList(false);
    }
  }, [hasToken, filterStatus, overdueOnly]);

  useEffect(() => {
    loadDisputes();
  }, [loadDisputes]);

  useEffect(() => {
    if (!hasToken) return undefined;
    let cancelled = false;
    Promise.all([
      listAdminReviews({ status: "dilaporkan" }).catch(() => null),
      listAdminAccountReviews("terbuka").catch(() => null),
      listAdminSupportTickets("terbuka").catch(() => null),
    ]).then(([revRes, accRes, tikRes]) => {
      if (cancelled) return;
      if (Array.isArray(revRes?.data)) setReviewCount(revRes.data.length);
      if (Array.isArray(accRes?.data)) setAccountReviewCount(accRes.data.length);
      if (Array.isArray(tikRes?.data)) setTicketCount(tikRes.data.length);
    });
    return () => {
      cancelled = true;
    };
  }, [hasToken]);

  const loadDetail = useCallback(async (id) => {
    if (!hasToken || !id) {
      setDetail(null);
      return;
    }
    setLoadingDetail(true);
    setDisputeChat(null);
    try {
      const res = await getAdminDispute(id);
      setDetail(res?.dispute || null);
    } catch (err) {
      setFeedback({ type: "error", text: err?.message || "Gagal memuat detail sengketa." });
    } finally {
      setLoadingDetail(false);
    }
  }, [hasToken]);

  useEffect(() => {
    loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const handleReview = async () => {
    if (!selectedId || !canDecide || busy) return;
    setBusy(true);
    setFeedback({ type: "", text: "" });
    try {
      await reviewAdminDispute(selectedId);
      setFeedback({ type: "ok", text: "Sengketa diambil untuk ditinjau." });
      await Promise.all([loadDisputes(), loadDetail(selectedId)]);
    } catch (err) {
      setFeedback({ type: "error", text: err?.message || "Gagal mengambil tinjauan sengketa." });
    } finally {
      setBusy(false);
    }
  };

  const handleSendNote = async (e) => {
    e.preventDefault();
    if (!selectedId || !canDecide || busy) return;
    if (noteInput.trim().length < 5) {
      setFeedback({ type: "error", text: "Permintaan klarifikasi minimal 5 karakter." });
      return;
    }
    setBusy(true);
    setFeedback({ type: "", text: "" });
    try {
      await addAdminDisputeNote(selectedId, noteInput.trim());
      setNoteInput("");
      setFeedback({ type: "ok", text: "Permintaan klarifikasi terkirim ke Mentee & Mentor." });
      await loadDetail(selectedId);
    } catch (err) {
      setFeedback({ type: "error", text: err?.message || "Gagal mengirim klarifikasi." });
    } finally {
      setBusy(false);
    }
  };

  const handleDecide = async (e) => {
    e.preventDefault();
    if (!selectedId || !canDecide || busy) return;
    if (decisionNote.trim().length < 10) {
      setFeedback({ type: "error", text: "Alasan keputusan tertulis minimal 10 karakter." });
      return;
    }
    setBusy(true);
    setFeedback({ type: "", text: "" });
    try {
      const payload = {
        decision,
        note: decisionNote.trim(),
        ...(decision === "distribusi" ? { mentee_percent: Number(menteePercent) } : {}),
        ...(decision === "refund_penuh" ? { record_violation: Boolean(recordViolation) } : {}),
      };
      await decideAdminDispute(selectedId, payload);
      setDecisionNote("");
      setFeedback({ type: "ok", text: "Putusan final diterbitkan dan escrow didistribusikan." });
      await Promise.all([loadDisputes(), loadDetail(selectedId)]);
    } catch (err) {
      setFeedback({ type: "error", text: err?.message || "Gagal menerbitkan putusan." });
    } finally {
      setBusy(false);
    }
  };

  const handleOpenAttachment = async (noteId) => {
    if (!selectedId) return;
    try {
      const { blob } = await fetchDisputeAttachmentBlob(selectedId, noteId, true);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setFeedback({ type: "error", text: err?.message || "Gagal membuka lampiran." });
    }
  };

  const handleLoadDisputeChat = async () => {
    if (!detail?.booking_id || loadingChat) return;
    setLoadingChat(true);
    try {
      const res = await fetchAdminBookingMessages(detail.booking_id);
      setDisputeChat(Array.isArray(res?.messages) ? res.messages : []);
    } catch (err) {
      setFeedback({ type: "error", text: err?.message || "Gagal memuat arsip obrolan sengketa." });
    } finally {
      setLoadingChat(false);
    }
  };

  const handleOpenChatAttachment = async (msgId) => {
    if (!detail?.booking_id) return;
    try {
      const { blob } = await fetchMessageAttachmentBlob(detail.booking_id, msgId, true);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setFeedback({ type: "error", text: err?.message || "Gagal membuka lampiran obrolan." });
    }
  };

  const handleTabSwitch = (tabKey) => {
    setActiveTab(tabKey);
    setFeedback({ type: "", text: "" });
    if (tabKey === "sengketa") navigate("/admin/sengketa");
    else if (tabKey === "ulasan") navigate("/admin/ulasan");
    else if (tabKey === "akun") navigate("/admin/peninjauan-akun");
    else if (tabKey === "tiket") navigate("/admin/tiket-bantuan");
  };

  const handleLogoutClick = async () => {
    if (onLogout) {
      await onLogout();
      return;
    }
    await apiLogout();
    navigate("/login");
  };

  const namaAdmin = session?.name || "Trust & Safety Admin";
  const labelPeran = ADMIN_LABEL[session?.adminRole] || "Trust & Safety Admin";
  const suggestion = getSystemSuggestion(detail);

  const pageMetaByTab = {
    sengketa: {
      title: "Resolusi Sengketa",
      subtitle: "Antrean sengketa sesi, bukti dua arah, dan penetapan keputusan akhir dalam 3 hari kerja.",
      statLabel: "Sengketa Aktif",
      statValue: disputeCount,
    },
    ulasan: {
      title: "Moderasi Ulasan",
      subtitle: "Tinjau ulasan dilaporkan dan sembunyikan ulasan yang melanggar tanpa mengubah teks asli.",
      statLabel: "Dilaporkan",
      statValue: reviewCount,
    },
    akun: {
      title: "Peninjauan Akun",
      subtitle: "Evaluasi akun dengan catatan pelanggaran dan kirim rekomendasi tindak lanjut ke System Administrator.",
      statLabel: "Akun Ditinjau",
      statValue: accountReviewCount,
    },
    tiket: {
      title: "Tiket Bantuan Pengguna",
      subtitle: "Tanggapi eskalasi kendala dan pertanyaan dari Mentee maupun Mentor.",
      statLabel: "Tiket Terbuka",
      statValue: ticketCount,
    },
  };
  const headerMeta = pageMetaByTab[activeTab] || pageMetaByTab.sengketa;

  return (
    <div className="min-h-screen bg-lightBg font-sans text-primary">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-accent/70 bg-white px-6 py-4 shadow-sm sm:px-8">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-secondary text-white font-bold text-lg shadow-sm">
            M
          </div>
          <div>
            <h1 className="text-base font-extrabold text-primary">Portal Trust &amp; Safety Admin</h1>
            <p className="text-[11px] font-medium text-slate-500">
              Divisi Resolusi Sengketa, Moderasi Ulasan &amp; Peninjauan Akun
            </p>
          </div>
        </div>

        <nav aria-label="Menu Trust & Safety Admin" className="flex flex-wrap items-center gap-2">
          {[
            { key: "sengketa", label: "Resolusi Sengketa", count: disputeCount },
            { key: "ulasan", label: "Moderasi Ulasan", count: reviewCount },
            { key: "akun", label: "Peninjauan Akun", count: accountReviewCount },
            { key: "tiket", label: "Tiket Bantuan", count: ticketCount },
          ].map((t) => {
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => handleTabSwitch(t.key)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                  active
                    ? "bg-secondary text-white shadow-sm"
                    : "border border-accent bg-white text-secondary hover:bg-lightBg"
                }`}
              >
                <span>{t.label}</span>
                {t.count > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? "bg-white/25 text-white" : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}

          {isSuperAdmin && (
            <>
              <span className="hidden h-5 w-px bg-slate-200 sm:inline-block mx-1" />
              <button
                type="button"
                onClick={() => navigate("/admin/super")}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-primary hover:bg-lightBg"
              >
                System Administrator
              </button>
              <button
                type="button"
                onClick={() => navigate("/admin/verifikasi-mentor")}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-primary hover:bg-lightBg"
              >
                Mentor Verifier
              </button>
              <button
                type="button"
                onClick={() => navigate("/admin/keuangan")}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-primary hover:bg-lightBg"
              >
                Finance Admin
              </button>
            </>
          )}
        </nav>

        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block leading-tight">
            <p className="text-sm font-bold text-primary">{namaAdmin}</p>
            <p className="text-xs text-slate-500">{labelPeran}</p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary/15 text-secondary">
            <User size={18} />
          </span>
          <button
            type="button"
            onClick={handleLogoutClick}
            className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-white px-3.5 py-1.5 text-xs font-bold text-red-500 transition hover:bg-red-50"
          >
            <ArrowLeft size={13} /> Keluar
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 py-7 sm:px-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
              Panel Trust &amp; Safety Admin
            </p>
            <h2 className="mt-1 text-3xl font-normal text-primary">{headerMeta.title}</h2>
            <p className="mt-1 text-sm text-slate-500">{headerMeta.subtitle}</p>
          </div>
          <div className="flex items-center gap-4 rounded-xl bg-secondary px-5 py-4 text-white shadow-sm shrink-0">
            <span className="text-sm text-accent">{headerMeta.statLabel}</span>
            <span className="text-3xl font-extrabold leading-none">
              {String(headerMeta.statValue).padStart(2, "0")}
            </span>
          </div>
        </div>

        {isSuperAdmin && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 flex items-center gap-2">
            <Lock size={15} className="shrink-0" />
            Mode pantau untuk System Administrator. Keputusan sengketa, moderasi ulasan, dan peninjauan akun dilakukan oleh Trust &amp; Safety Admin.
          </div>
        )}

        {feedback.text && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
              feedback.type === "ok"
                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                : "border-red-300 bg-red-50 text-red-700"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {activeTab === "ulasan" && (
          <AdminReviewModerationTab
            canModerate={canDecide}
            onCountChange={setReviewCount}
            onFeedback={setFeedback}
          />
        )}

        {activeTab === "akun" && (
          <AdminAccountReviewTab
            canDecide={canDecide}
            onCountChange={setAccountReviewCount}
            onFeedback={setFeedback}
          />
        )}

        {activeTab === "tiket" && (
          <AdminSupportTicketTab
            canDecide={canDecide}
            onCountChange={setTicketCount}
            onFeedback={setFeedback}
          />
        )}

        {activeTab === "sengketa" && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[380px_minmax(0,1fr)] items-start">
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-100 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                      Prioritas Otomatis · SLA WIB
                    </p>
                    <h3 className="text-lg font-bold text-primary">Antrean Sengketa</h3>
                  </div>
                  <span className="rounded-full bg-lightBg px-2.5 py-1 text-xs font-bold text-secondary border border-accent">
                    {items.length} kasus
                  </span>
                </div>

                <div className="rounded-xl border border-accent/60 bg-lightBg px-3.5 py-2.5 text-[11px] text-slate-600 flex items-start gap-2">
                  <Clock size={14} className="mt-0.5 shrink-0 text-secondary" />
                  <span>
                    <strong>Batas waktu 3 hari kerja:</strong> Senin–Jumat WIB di luar hari libur. Kasus melewati batas waktu selalu tampil di atas.
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    { key: "", label: "Semua" },
                    { key: "terbuka", label: "Terbuka" },
                    { key: "ditinjau", label: "Ditinjau" },
                    { key: "diputus", label: "Diputus" },
                  ].map((f) => (
                    <button
                      key={f.key || "semua"}
                      type="button"
                      onClick={() => setFilterStatus(f.key)}
                      className={`rounded-xl px-3 py-1 text-xs font-bold transition ${
                        filterStatus === f.key
                          ? "bg-secondary text-white"
                          : "border border-accent bg-white text-secondary hover:bg-lightBg"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overdueOnly}
                    onChange={(e) => setOverdueOnly(e.target.checked)}
                    className="accent-secondary"
                  />
                  Hanya tampilkan yang melewati SLA
                </label>
              </div>

              <div className="max-h-[700px] overflow-y-auto">
                {loadingList ? (
                  <p className="p-6 text-center text-xs text-slate-500">Memuat antrean sengketa...</p>
                ) : items.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 p-10 text-center text-slate-500">
                    <Inbox size={32} className="text-accent" />
                    <p className="text-sm font-bold text-primary">Tidak ada sengketa</p>
                    <p className="text-xs">Semua laporan ketidakhadiran atau kendala sesi akan tampil di sini.</p>
                  </div>
                ) : (
                  <ul>
                    {items.map((item) => {
                      const active = item.id === selectedId;
                      return (
                        <li key={item.id} className="border-b border-slate-100">
                          <button
                            type="button"
                            onClick={() => setSelectedId(item.id)}
                            className={`w-full border-l-4 px-4 py-3.5 text-left transition ${
                              active
                                ? "border-secondary bg-lightBg"
                                : item.overdue
                                ? "border-red-400 bg-red-50/40 hover:bg-red-50/70"
                                : "border-transparent hover:bg-lightBg/50"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-secondary">
                                #DSP-{String(item.id).padStart(3, "0")} · #BK-{item.booking_id}
                              </span>
                              <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${STATUS_BADGE[item.status] || "bg-slate-100"}`}>
                                {STATUS_LABEL[item.status] || item.status}
                              </span>
                            </div>

                            {item.overdue && (
                              <span className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-red-500 px-2 py-0.5 text-[10px] font-bold text-white">
                                <AlertTriangle size={11} /> MELEWATI SLA
                              </span>
                            )}

                            <p className="mt-1.5 text-sm font-bold text-primary truncate">
                              {item.booking?.mentee?.name || "Mentee"} vs {item.booking?.mentor?.name || "Mentor"}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500 truncate">
                              {item.reason} · {item.booking?.price ?? 0} Koin
                            </p>
                            {item.status !== "diputus" && (
                              <p className={`mt-1 text-[11px] font-semibold ${item.overdue ? "text-red-600" : "text-slate-500"}`}>
                                {formatRemaining(item.sla_remaining_seconds, item.overdue)}
                              </p>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>

            <section className="space-y-5">
              {!selectedId || !detail ? (
                <div className="flex min-h-[460px] flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-6 text-center text-slate-500">
                  <Scale size={36} className="text-accent" />
                  <p className="text-sm font-bold text-primary">
                    {loadingDetail ? "Memuat detail sengketa..." : "Pilih kasus sengketa di sebelah kiri"}
                  </p>
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                          Ringkasan Sesi &amp; Dana · #DSP-{String(detail.id).padStart(3, "0")}
                        </p>
                        <h3 className="mt-1 text-xl font-bold text-primary">
                          {detail.booking?.mentee?.name} vs {detail.booking?.mentor?.name}
                        </h3>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_BADGE[detail.status] || ""}`}>
                          {STATUS_LABEL[detail.status] || detail.status}
                        </span>
                        {detail.status === "terbuka" && canDecide && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={handleReview}
                            className="rounded-xl bg-secondary px-4 py-2 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-60"
                          >
                            Ambil untuk Ditinjau
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-accent/60 bg-lightBg p-3.5 text-xs">
                        <p className="font-bold uppercase text-slate-400">Mentee</p>
                        <p className="mt-1 text-sm font-bold text-primary">{detail.booking?.mentee?.name || "-"}</p>
                        <p className="text-slate-500">{detail.booking?.mentee?.prodi || "UMRAH"}</p>
                      </div>
                      <div className="rounded-xl border border-accent/60 bg-lightBg p-3.5 text-xs">
                        <p className="font-bold uppercase text-slate-400">Mentor</p>
                        <p className="mt-1 text-sm font-bold text-primary">{detail.booking?.mentor?.name || "-"}</p>
                        <p className="text-slate-500">{detail.booking?.mentor?.prodi || "UMRAH"}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                      <div className="rounded-xl border border-slate-200 p-3.5">
                        <p className="text-slate-500">Topik Sesi</p>
                        <p className="mt-1 text-sm font-bold text-primary">{detail.booking?.topic || "-"}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 p-3.5">
                        <p className="text-slate-500">Jadwal Sesi</p>
                        <p className="mt-1 text-sm font-bold text-primary">{formatDateTime(detail.booking?.start_at)}</p>
                      </div>
                      <div className="rounded-xl bg-primary p-3.5 text-white">
                        <p className="text-accent">Dana Sesi Ditahan</p>
                        <p className="mt-1 text-lg font-extrabold">{detail.booking?.price ?? 0} Koin</p>
                        <p className="text-[11px] text-white/80">
                          {detail.booking?.escrow?.promo ?? 0} Promo + {detail.booking?.escrow?.main ?? 0} Utama
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                      Kehadiran &amp; Catatan Sesi
                    </p>
                    <h4 className="text-lg font-bold text-primary">Bukti Kehadiran &amp; Klaim</h4>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                      <div className="rounded-xl border border-slate-200 bg-lightBg p-3.5 space-y-1">
                        <p className="text-slate-500">Check-in Kehadiran</p>
                        <p className="text-xs font-bold text-primary">
                          Mentor: {detail.booking?.checkin_mentor_at ? formatDateTime(detail.booking.checkin_mentor_at) : "Belum check-in"}
                        </p>
                        <p className="text-xs font-bold text-primary">
                          Mentee: {detail.booking?.checkin_mentee_at ? formatDateTime(detail.booking.checkin_mentee_at) : "Belum check-in"}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-lightBg p-3.5">
                        <p className="text-slate-500">Tenggat Penanganan (3 Hari Kerja)</p>
                        <p className={`mt-1 text-sm font-bold ${detail.overdue ? "text-red-600" : "text-primary"}`}>
                          {formatDateTime(detail.sla_due_at)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                        <p className="text-amber-800">Pelanggaran Mentor</p>
                        <p className="mt-1 text-sm font-bold text-primary">
                          {detail.booking?.mentor_violations ?? 0} kali · ({detail.reason})
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                        Arsip Bukti Sesi
                      </p>
                      <h4 className="mt-0.5 text-lg font-bold text-primary">Seluruh Bukti &amp; Klarifikasi</h4>
                    </div>

                    <div className="rounded-xl border border-accent/60 bg-lightBg p-4 text-xs">
                      <p className="font-bold text-secondary uppercase">Kronologi Laporan Awal</p>
                      <p className="mt-1 text-sm text-primary">{detail.description || "-"}</p>
                    </div>

                    {(detail.notes || []).length === 0 ? (
                      <p className="text-xs italic text-slate-500">Belum ada klarifikasi atau lampiran bukti tambahan.</p>
                    ) : (
                      <ul className="space-y-2.5">
                        {detail.notes.map((n) => (
                          <li key={n.id} className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold uppercase text-secondary">
                                {n.author_role} · {n.kind === "permintaan_klarifikasi" ? "Permintaan Admin" : "Klarifikasi"}
                              </span>
                              <span className="text-slate-400">{formatDateTime(n.created_at)}</span>
                            </div>
                            <p className="mt-1.5 text-sm text-primary">{n.body}</p>
                            {n.has_attachment && (
                              <button
                                type="button"
                                onClick={() => handleOpenAttachment(n.id)}
                                className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-accent bg-white px-3 py-1 text-[11px] font-bold text-primary hover:border-secondary"
                              >
                                <Paperclip size={12} /> {n.attachment_name || "Lihat Lampiran Bukti"}
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}

                    {detail.status !== "diputus" && canDecide && (
                      <form onSubmit={handleSendNote} className="space-y-2 border-t border-slate-100 pt-3">
                        <p className="text-[11px] text-slate-500">
                          Mengirim permintaan klarifikasi akan menotifikasi Mentee/Mentor. Batas waktu penanganan 3 hari kerja{" "}
                          <strong className="text-red-500">TIDAK berhenti</strong>.
                        </p>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={noteInput}
                            onChange={(e) => setNoteInput(e.target.value)}
                            placeholder="Minta bukti atau klarifikasi tambahan (min. 5 karakter)..."
                            className="flex-1 rounded-xl border border-accent bg-lightBg px-3.5 py-2 text-xs text-primary focus:border-secondary focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={busy}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-secondary bg-white px-4 py-2 text-xs font-bold text-secondary hover:bg-lightBg disabled:opacity-60"
                          >
                            <Send size={13} /> Minta Klarifikasi
                          </button>
                        </div>
                      </form>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                          Percakapan Terkait Sesi (Hanya-Baca)
                        </p>
                        <h4 className="mt-0.5 text-lg font-bold text-primary">Arsip Obrolan Sengketa</h4>
                      </div>
                      <button
                        type="button"
                        disabled={loadingChat}
                        onClick={handleLoadDisputeChat}
                        className="rounded-xl border border-accent bg-white px-3.5 py-2 text-xs font-bold text-secondary hover:bg-lightBg disabled:opacity-50"
                      >
                        {loadingChat ? "Memuat..." : disputeChat !== null ? "Muat Ulang Obrolan" : "Lihat Riwayat Obrolan"}
                      </button>
                    </div>
                    {disputeChat !== null && (
                      disputeChat.length === 0 ? (
                        <p className="text-xs italic text-slate-500">Tidak ada pesan obrolan pada booking ini.</p>
                      ) : (
                        <ul className="max-h-60 overflow-y-auto space-y-2 text-xs">
                          {disputeChat.map((m) => (
                            <li key={m.id} className="rounded-xl border border-slate-100 bg-lightBg p-3">
                              <div className="flex items-center justify-between text-[11px] text-slate-500">
                                <span className="font-bold uppercase text-secondary">{m.sender_role}</span>
                                <span>{formatDateTime(m.created_at)}</span>
                              </div>
                              {m.body && <p className="mt-1 text-primary">{m.body}</p>}
                              {m.has_attachment && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenChatAttachment(m.id)}
                                  className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-accent bg-white px-2.5 py-0.5 text-[11px] font-bold text-secondary"
                                >
                                  <Paperclip size={11} /> {m.attachment_name || "Lihat Lampiran"}
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )
                    )}
                  </div>

                  {detail.status === "diputus" ? (
                    <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-5">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase text-emerald-800">
                        <ShieldCheck size={16} /> Putusan Final Diterbitkan
                      </div>
                      <p className="mt-1 text-lg font-extrabold text-primary">
                        {RESOLUTION_LABELS[detail.resolution] || detail.resolution}
                        {detail.resolution === "distribusi" && detail.mentee_percent != null
                          ? ` (${detail.mentee_percent}% Mentee / ${100 - detail.mentee_percent}% Mentor)`
                          : ""}
                      </p>
                      <p className="mt-1 text-sm text-slate-700">{detail.resolution_note}</p>
                      <p className="mt-1.5 text-xs text-slate-500">Diputus pada: {formatDateTime(detail.resolved_at)}</p>
                    </div>
                  ) : (
                    canDecide && (
                      <form onSubmit={handleDecide} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                            Penetapan Putusan
                          </p>
                          <h4 className="mt-0.5 text-lg font-bold text-primary">Keputusan Sengketa</h4>
                        </div>

                        {suggestion && (
                          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
                            <p className="font-bold">{suggestion.title}</p>
                            <p className="mt-0.5">{suggestion.desc}</p>
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                          {[
                            {
                              id: "tolak",
                              title: "Cairkan Koin ke Mentor",
                              desc: "Sesi dianggap selesai · Komisi platform 20% · Sesi Mentor +1",
                            },
                            {
                              id: "refund_penuh",
                              title: "Kembalikan Penuh ke Mentee",
                              desc: "Dana sesi dikembalikan 100% ke saldo Mentee",
                            },
                            {
                              id: "distribusi",
                              title: "Bagi Proporsional",
                              desc: "Membagi nilai transaksi sesuai persentase untuk Mentee & Mentor",
                            },
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setDecision(opt.id)}
                              className={`rounded-xl border p-3.5 text-left transition ${
                                decision === opt.id
                                  ? "border-secondary bg-lightBg"
                                  : "border-slate-200 bg-white hover:bg-slate-50"
                              }`}
                            >
                              <p className="text-xs font-extrabold text-primary">{opt.title}</p>
                              <p className="mt-1 text-[11px] text-slate-500">{opt.desc}</p>
                            </button>
                          ))}
                        </div>

                        {decision === "distribusi" && (
                          <div className="rounded-xl bg-lightBg p-3.5">
                            <label className="block text-xs font-bold text-primary mb-1">
                              Persentase untuk Mentee: {menteePercent}% (Mentor: {100 - menteePercent}%)
                            </label>
                            <input
                              type="range"
                              min={1}
                              max={99}
                              value={menteePercent}
                              onChange={(e) => setMenteePercent(Number(e.target.value))}
                              className="w-full accent-secondary"
                            />
                          </div>
                        )}

                        {decision === "refund_penuh" && (
                          <label className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={recordViolation}
                              onChange={(e) => setRecordViolation(e.target.checked)}
                              className="accent-red-500"
                            />
                            <span>Catat pelanggaran ketidakhadiran pada akun Mentor</span>
                          </label>
                        )}

                        <div>
                          <label className="block text-xs font-bold text-primary mb-1.5">
                            Alasan Keputusan Tertulis (wajib, min. 10 karakter)
                          </label>
                          <textarea
                            rows={3}
                            value={decisionNote}
                            onChange={(e) => setDecisionNote(e.target.value)}
                            placeholder="Tuliskan dasar pertimbangan keputusan secara jelas..."
                            className="w-full rounded-xl border border-accent bg-lightBg p-3 text-xs text-primary focus:border-secondary focus:outline-none"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                          <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                            <Lock size={12} /> Keputusan bersifat final dan langsung tercatat dalam riwayat sistem.
                          </p>
                          <button
                            type="submit"
                            disabled={busy}
                            className="inline-flex items-center gap-2 rounded-xl bg-secondary px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-60"
                          >
                            <Check size={14} /> Tetapkan Keputusan Final
                          </button>
                        </div>
                      </form>
                    )
                  )}
                </>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
