import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { db, useDb, warnaAvatar, BATAS_PENGAJUAN_VERIFIKASI } from "../../store/db.js";
import { getFile } from "../../api/fileStore.js";
import { tokenStore } from "../../api/client.js";
import { classifySafeDocumentBlob } from "../../lib/safeMedia.js";
import {
  approveVerification,
  fetchAdminDocumentBlob,
  listAdminVerifications,
  rejectVerification,
} from "../../api/verification.js";
import { reopenMentorVerification } from "../../api/superAdmin.js";
import { useSession, adminCan, ADMIN_LABEL, logout as apiLogout } from "../../api/session.js";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  Inbox,
  Lock,
  Maximize2,
  Minus,
  Plus,
  KeyRound,
  ShieldCheck,
  User,
  X,
} from "lucide-react";

const ALASAN_CEPAT = [
  "Foto KTM terpotong",
  "Dokumen tidak terbaca",
  "Nama tidak sesuai dengan akun",
  "Dokumen sudah kedaluwarsa",
];

function Avatar({ kandidat, ukuran = "h-10 w-10" }) {
  return (
    <span
      className={`${ukuran} flex shrink-0 items-center justify-center rounded-full text-white ring-2 ring-white`}
      style={{ backgroundColor: kandidat.warna }}
      aria-hidden="true"
    >
      <User size={20} strokeWidth={2.2} />
    </span>
  );
}

function judulDokumen(kandidat) {
  return kandidat.tipe === "mahasiswa" ? "KTM / Surat Aktif" : "Ijazah / SKL";
}

function nomorIndukLabel(kandidat) {
  return kandidat.tipe === "mahasiswa" ? "Nomor Induk Mahasiswa" : "Nomor Ijazah / NIM";
}

function statusAkademikLabel(kandidat) {
  return kandidat.tipe === "mahasiswa" ? "Status Akademik" : "Status Kelulusan";
}

function DokumenKartu({ kandidat, skala = 1 }) {
  return (
    <div
      className="mx-auto w-full max-w-[420px] origin-top bg-white p-6 text-center shadow-lg transition-transform duration-200 sm:p-8"
      style={{ transform: `scale(${skala})` }}
    >
      <p className=" text-xs font-bold tracking-wide text-secondary">
        Universitas Maritim Raja Ali Haji
      </p>
      <h3 className="mt-3  text-2xl font-light tracking-wide text-primary">
        {judulDokumen(kandidat).toUpperCase()}
      </h3>

      <div className="mt-6 border border-slate-200 p-5 text-left">
        <p className="text-xs text-slate-500">Nama</p>
        <p className=" text-base font-bold uppercase text-primary">
          {kandidat.nama}
        </p>

        <p className="mt-4 text-xs text-slate-500">{nomorIndukLabel(kandidat)}</p>
        <p className=" text-base font-bold text-primary">
          {kandidat.nomorInduk}
        </p>

        <p className="mt-4 text-xs text-slate-500">{statusAkademikLabel(kandidat)}</p>
        <p className=" text-base font-bold text-primary">
          {kandidat.detailAkademik}
        </p>
      </div>

      <p className="mt-5  text-xs text-slate-500">
        Dokumen privat · Tidak dapat diunduh
      </p>
    </div>
  );
}

function PortofolioAkademik({ kandidat }) {
  const { ipk, organisasi, keahlian } = kandidat.portofolio;
  return (
    <div className="mx-auto w-full max-w-[520px] bg-white p-6 text-left shadow-lg sm:p-8">
      <p className=" text-xs font-bold tracking-wide text-secondary">
        Ringkasan portofolio akademik
      </p>
      <h3 className="mt-2  text-xl font-bold text-primary">{kandidat.nama}</h3>
      <p className="text-sm text-slate-500">Jurusan {kandidat.jurusan}</p>

      <dl className="mt-6 space-y-5 text-sm text-primary">
        <div>
          <dt className="text-xs text-slate-500">IPK terakhir</dt>
          <dd className=" text-lg font-bold">{ipk}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Pengalaman organisasi</dt>
          <dd>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {(organisasi.length ? organisasi : ["-"]).map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          </dd>
        </div>
        {kandidat.motivasi && (
          <div>
            <dt className="text-xs text-slate-500">Motivasi menjadi Mentor</dt>
            <dd className="mt-1 whitespace-pre-line">{kandidat.motivasi}</dd>
          </div>
        )}
        <div>
          <dt className="text-xs text-slate-500">Bidang yang dikuasai</dt>
          <dd className="mt-1 flex flex-wrap gap-2">
            {keahlian.length > 0 ? (
              keahlian.map((k) => (
                <span key={k} className="rounded-full bg-accent/30 px-3 py-1 text-xs font-semibold text-primary">
                  {k}
                </span>
              ))
            ) : (
              <span className="text-slate-400">-</span>
            )}
          </dd>
        </div>
      </dl>
    </div>
  );
}

const waktuAntrean = (ms) =>
  new Date(ms).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", " ·");

function keKandidat(v) {
  let result = null;
  if (v.status === "disetujui") result = { tipe: "sukses", teks: "Mentor disetujui. Role dan Wallet berhasil dibuat." };
  else if (v.status === "terkunci")
    result = { tipe: "bahaya", teks: "Pengajuan ditolak ke-3 kali. Akun terkunci hingga dibuka super_admin." };
  else if (v.status === "ditolak") result = { tipe: "sukses", teks: "Pengajuan ditolak dan catatan dikirim." };
  return {
    ...v,
    email: v.applicantEmail,
    waktu: waktuAntrean(v.submittedAt),
    warna: warnaAvatar(v.applicantEmail),
    portofolio: { ipk: v.ipk, organisasi: v.organisasi, keahlian: v.keahlian },
    result,
  };
}

function CvKartu({ kandidat }) {
  return (
    <div className="mx-auto w-full max-w-[520px] bg-white p-6 text-left shadow-lg sm:p-8">
      <p className="text-xs font-bold tracking-wide text-secondary">Curriculum Vitae</p>
      <h3 className="mt-2 text-2xl font-bold text-primary">{kandidat.nama}</h3>
      <p className="text-sm text-slate-500">{kandidat.email}</p>
      <hr className="my-4 border-slate-200" />
      <p className="text-xs font-bold uppercase text-slate-500">Pendidikan</p>
      <p className="mt-1 text-sm text-primary">
        Universitas Maritim Raja Ali Haji · {kandidat.jurusan} · IPK {kandidat.ipk}
      </p>
      <p className="mt-4 text-xs font-bold uppercase text-slate-500">Pengalaman</p>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-primary">
        {(kandidat.organisasi.length ? kandidat.organisasi : ["-"]).map((o) => (
          <li key={o}>{o}</li>
        ))}
      </ul>
      <p className="mt-4 text-xs font-bold uppercase text-slate-500">Keahlian</p>
      <p className="mt-1 text-sm text-primary">{kandidat.keahlian.join(", ") || "-"}</p>
      <p className="mt-5 text-xs text-slate-500">Contoh CV (data awal) · Dokumen privat</p>
    </div>
  );
}

function BerkasViewer({ doc }) {
  const [state, setState] = useState({ url: null, kind: null, gagal: false, pesanGagal: "" });
  useEffect(() => {
    let url = null;
    let batal = false;
    const load = doc.serverId
      ? fetchAdminDocumentBlob(doc.serverId, doc.serverType || "verification").then(({ blob, contentType }) =>
          classifySafeDocumentBlob(blob, contentType)
        )
      : getFile(doc.id).then((blob) => classifySafeDocumentBlob(blob, blob?.type || ""));

    load
      .then(({ blob, kind }) => {
        if (batal) return;
        url = URL.createObjectURL(blob);
        setState({ url, kind, gagal: false, pesanGagal: "" });
      })
      .catch((err) => !batal && setState({ url: null, kind: null, gagal: true, pesanGagal: err?.message || "" }));
    return () => {
      batal = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [doc.id, doc.serverId, doc.serverType, doc.name]);

  if (state.gagal)
    return (
      <p className="mx-auto max-w-sm bg-white p-6 text-center text-sm text-slate-600 shadow">
        {state.pesanGagal || <>Berkas <b>{doc.name}</b> tidak ditemukan.</>}
      </p>
    );
  if (!state.url) return <p className="text-center text-sm text-slate-500">Memuat berkas...</p>;
  return state.kind === "image" ? (
    <img src={state.url} alt={doc.label} className="mx-auto max-h-[720px] bg-white shadow-lg" />
  ) : (
    <iframe title={doc.label} src={state.url} className="h-[720px] w-full bg-white shadow-lg" />
  );
}

function IsiDokumen({ kandidat, docTab, zoom }) {
  if (docTab === "portofolio") return <PortofolioAkademik kandidat={kandidat} />;
  const doc = kandidat.documents.find((d) => d.id === docTab) || kandidat.documents[0];
  if (!doc) return <PortofolioAkademik kandidat={kandidat} />;
  if (doc.seed) {
    return (
      <div style={{ paddingBottom: `${Math.max(0, (zoom - 100) * 3)}px` }}>
        {doc.kind === "cv" ? <CvKartu kandidat={kandidat} /> : <DokumenKartu kandidat={kandidat} skala={zoom / 100} />}
      </div>
    );
  }
  return <BerkasViewer doc={doc} />;
}

function mapServerVerification(r) {
  const submissionCount = Number(r.submission_count ?? (r.status === "ditolak" ? 1 : 0));
  const isLocked =
    r.status === "ditolak" &&
    (r.mentor_verification_status ?? "ditolak") === "ditolak" &&
    submissionCount >= BATAS_PENGAJUAN_VERIFIKASI;
  const mappedStatus = isLocked ? "terkunci" : r.status;
  const rejectCount =
    r.status === "menunggu"
      ? Math.max(0, submissionCount - 1)
      : r.status === "ditolak"
      ? submissionCount
      : 0;

  let result = null;
  if (mappedStatus === "disetujui") result = { tipe: "sukses", teks: "Mentor disetujui. Role dan Wallet berhasil dibuat." };
  else if (mappedStatus === "terkunci")
    result = { tipe: "bahaya", teks: "Pengajuan ditolak ke-3 kali. Akun terkunci hingga dibuka System Administrator." };
  else if (mappedStatus === "ditolak") result = { tipe: "sukses", teks: "Pengajuan ditolak dan catatan dikirim." };

  const submittedAt = r.submitted_at ? new Date(r.submitted_at).getTime() : Date.now();
  const documents = [
    {
      id: `srv-${r.id}`,
      serverId: r.id,
      serverType: "verification",
      kind: r.document_type,
      label: r.document_type === "ijazah" ? "Ijazah / SKL" : "KTM / Surat Aktif",
      name: `${r.document_type || "dokumen"}_${r.mentor_id}`,
    },
  ];
  if (r.has_cv) {
    documents.push({
      id: `srv-cv-${r.id}`,
      serverId: r.id,
      serverType: "verification_cv",
      kind: "cv",
      label: "CV",
      name: `CV_${r.mentor_id}`,
    });
  }
  if (r.has_transcript) {
    documents.push({
      id: `srv-tr-${r.id}`,
      serverId: r.id,
      serverType: "verification_transcript",
      kind: "transkrip",
      label: "Transkrip Nilai",
      name: `Transkrip_${r.mentor_id}`,
    });
  }

  const keahlianList = Array.isArray(r.keahlian) && r.keahlian.length > 0
    ? r.keahlian
    : Array.isArray(r.topics)
    ? r.topics
    : [];

  return {
    id: r.id,
    mentor_id: r.mentor_id,
    nama: r.mentor_name || "Calon Mentor",
    email: r.mentor_email || "",
    tipe: r.mentor_type || "mahasiswa",
    jurusan: r.jurusan || r.prodi || r.campus || "UMRAH",
    nomorInduk: r.nomor_induk || `ID-${r.mentor_id}`,
    detailAkademik: r.detail_akademik || (r.document_type === "ijazah" ? "ALUMNI · IJAZAH" : "MAHASISWA AKTIF · KTM"),
    waktu: waktuAntrean(submittedAt),
    submittedAt,
    warna: warnaAvatar(r.mentor_email || String(r.id)),
    status: mappedStatus,
    catatan: r.review_note || "",
    rejectCount,
    motivasi: r.motivasi || r.bio || "",
    portofolio: {
      ipk: r.ipk !== null && r.ipk !== undefined && r.ipk !== "" ? Number(r.ipk).toFixed(2) : "-",
      organisasi: Array.isArray(r.organisasi) ? r.organisasi : [],
      keahlian: keahlianList,
    },
    documents,
    result,
  };
}

export default function AdminVerificationPage() {
  const navigate = useNavigate();
  const session = useSession();
  const database = useDb();
  const hasToken = !!tokenStore.get() && session?.role === "admin";
  const namaAdmin = session?.name || "Admin";
  const labelPeran = ADMIN_LABEL[session?.adminRole] || "Mentor Verifier";
  const superAdmin = adminCan(session, "verifikasi") && session?.adminRole === "super_admin";

  const [serverRows, setServerRows] = useState([]);
  const [actionBusy, setActionBusy] = useState(false);

  const muatAntreanServer = useCallback(async () => {
    if (!hasToken) return;
    try {
      const res = await listAdminVerifications("semua");
      const list = Array.isArray(res?.data) ? res.data : [];
      setServerRows(list.map(mapServerVerification));
    } catch {
    }
  }, [hasToken]);

  useEffect(() => {
    if (!hasToken) return undefined;
    muatAntreanServer();
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      muatAntreanServer();
    }, 8000);
    return () => clearInterval(timer);
  }, [hasToken, muatAntreanServer]);

  const kandidatList = useMemo(() => {
    const base = hasToken ? serverRows : database.verifications.map(keKandidat);
    return [...base].sort((a, b) =>
      (a.status === "menunggu") === (b.status === "menunggu")
        ? b.submittedAt - a.submittedAt
        : a.status === "menunggu"
        ? -1
        : 1
    );
  }, [hasToken, serverRows, database.verifications]);

  const [selectedId, setSelectedId] = useState(null);
  const [filter, setFilter] = useState("semua");
  const [docTab, setDocTab] = useState("dokumen");
  const [zoom, setZoom] = useState(100);
  const [catatan, setCatatan] = useState("");
  const [errorCatatan, setErrorCatatan] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState("review");
  const [modalCatatan, setModalCatatan] = useState("");
  const [modalError, setModalError] = useState("");

  const selected = kandidatList.find((k) => k.id === selectedId) || kandidatList[0] || null;
  const menunggu = kandidatList.filter((k) => k.status === "menunggu").length;

  const daftarTampil = useMemo(
    () => kandidatList.filter((k) => filter === "semua" || k.tipe === filter),
    [kandidatList, filter]
  );

  const sudahDiputuskan = selected ? selected.status !== "menunggu" : false;

  const docAktif = selected?.documents.some((d) => d.id === docTab) || docTab === "portofolio" ? docTab : selected?.documents[0]?.id || "portofolio";

  useEffect(() => {
    if (!modalOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen]);

  const pilihKandidat = (k) => {
    setSelectedId(k.id);
    setDocTab(k.documents[0]?.id || "portofolio");
    setZoom(100);
    setCatatan(k.catatan || "");
    setErrorCatatan("");
  };

  const terapkanKeputusan = async (id, aksi, catatanKeputusan) => {
    if (!hasToken) {
      db.reviewVerification(id, aksi, catatanKeputusan, namaAdmin);
      return true;
    }
    setActionBusy(true);
    try {
      if (aksi === "setuju") {
        await approveVerification(id);
      } else {
        await rejectVerification(id, catatanKeputusan);
      }
      await muatAntreanServer();
      return true;
    } catch (err) {
      setErrorCatatan(err?.message || "Gagal memproses keputusan verifikasi.");
      return false;
    } finally {
      setActionBusy(false);
    }
  };

  const handleSetuju = async () => {
    if (!selected || sudahDiputuskan || actionBusy) return false;
    setErrorCatatan("");
    return terapkanKeputusan(selected.id, "setuju", "");
  };

  const handleTolak = async () => {
    if (!selected || sudahDiputuskan || actionBusy) return;
    if (!catatan.trim()) {
      setErrorCatatan("Catatan wajib diisi jika pengajuan ditolak.");
      return;
    }
    if (hasToken && catatan.trim().length < 10) {
      setErrorCatatan("Catatan penolakan minimal 10 karakter.");
      return;
    }
    setErrorCatatan("");
    await terapkanKeputusan(selected.id, "tolak", catatan.trim());
  };

  const bukaKembali = async () => {
    if (!selected || !superAdmin || actionBusy) return;
    if (!hasToken) {
      db.reopenVerification(selected.id, namaAdmin);
      return;
    }
    try {
      await reopenMentorVerification(selected.mentor_id, "Dibuka kembali oleh System Administrator.");
      await muatAntreanServer();
    } catch (err) {
      setErrorCatatan(err?.message || "Gagal membuka kembali verifikasi.");
    }
  };

  const bukaModal = () => {
    if (!selected) return;
    setModalMode("review");
    setModalCatatan("");
    setModalError("");
    setModalOpen(true);
  };

  const modalSetuju = async () => {
    const ok = await handleSetuju();
    if (ok) setModalOpen(false);
  };

  const modalKirimTolak = async () => {
    if (!modalCatatan.trim()) {
      setModalError("Alasan penolakan wajib diisi sebelum dikirim.");
      return;
    }
    if (hasToken && modalCatatan.trim().length < 10) {
      setModalError("Alasan penolakan minimal 10 karakter.");
      return;
    }
    const ok = await terapkanKeputusan(selected.id, "tolak", modalCatatan.trim());
    if (ok) {
      setCatatan(modalCatatan.trim());
      setModalOpen(false);
    }
  };

  const adaCatatan = catatan.trim().length > 0;

  return (
    <div className="min-h-screen bg-lightBg font-sans text-primary">
      <header className="flex items-center justify-between border-b border-accent/70 bg-white px-6 py-4 shadow-sm sm:px-8">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-secondary text-white font-bold text-lg shadow-sm">
            M
          </div>
          <div>
            <h1 className="text-base font-extrabold text-primary">Portal Mentor Verifier</h1>
            <p className="text-[11px] text-slate-500 font-medium">Divisi Onboarding &amp; Kelayakan Mentor</p>
          </div>
        </div>
        {superAdmin && (
          <nav aria-label="Navigasi Portal System Administrator" className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("/admin/super")}
              className="rounded-full border border-accent bg-white px-3.5 py-1.5 text-xs font-bold text-secondary hover:bg-lightBg"
            >
              Konsol System Administrator
            </button>
            <button
              type="button"
              onClick={() => navigate("/admin/verifikasi-mentor")}
              className="rounded-full bg-secondary px-3.5 py-1.5 text-xs font-bold text-white shadow-sm"
            >
              Verifikasi Mentor
            </button>
            <button
              type="button"
              onClick={() => navigate("/admin/sengketa")}
              className="rounded-full border border-accent bg-white px-3.5 py-1.5 text-xs font-bold text-secondary hover:bg-lightBg"
            >
              Trust &amp; Safety Admin
            </button>
            <button
              type="button"
              onClick={() => navigate("/admin/keuangan")}
              className="rounded-full border border-accent bg-white px-3.5 py-1.5 text-xs font-bold text-secondary hover:bg-lightBg"
            >
              Finance Admin
            </button>
          </nav>
        )}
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
            onClick={async () => {
              await apiLogout();
              navigate('/login');
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-white px-3.5 py-1.5 text-xs font-bold text-red-500 transition hover:bg-red-50 focus:outline-none"
          >
            <ArrowLeft size={13} /> Keluar
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 py-8 sm:px-7">
        <div className="mb-7 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className=" text-3xl text-primary">Verifikasi Kelayakan Mentor</h2>
            <p className="mt-2  text-sm text-slate-500">
              Antrean dokumen privat untuk keputusan onboarding Mentor.
            </p>
          </div>
          <div className="flex items-center gap-4 bg-primary px-5 py-5 text-white">
            <span className=" text-sm text-accent">Antrean Hari Ini</span>
            <span className=" text-3xl">{String(menunggu).padStart(2, "0")}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[2fr_3fr]">
          <section className="flex max-h-[1170px] flex-col border border-slate-200 bg-white">
            <div className="border-b border-slate-200 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className=" text-xs font-bold text-secondary">
                    STATUS: MENUNGGU
                  </p>
                  <h3 className="mt-1  text-xl font-bold text-primary">
                    Antrean Calon Mentor
                  </h3>
                </div>
                <span className="rounded-full bg-lightBg px-3 py-1.5  text-sm font-bold text-secondary">
                  {menunggu} kandidat
                </span>
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto border-b border-slate-200 px-3 py-3">
              {[
                { key: "semua", label: `Semua Antrean (${kandidatList.length})` },
                { key: "mahasiswa", label: "Mahasiswa Aktif (.ac.id)" },
                { key: "alumni", label: "Alumni (Email Pribadi)" },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFilter(f.key)}
                  className={`shrink-0 border px-3 py-2 text-sm font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary ${
                    filter === f.key
                      ? "border-secondary bg-secondary text-white hover:brightness-110"
                      : "border-accent bg-white text-secondary hover:bg-accent/20"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="min-h-[300px] flex-1 overflow-y-auto">
              {daftarTampil.length === 0 ? (
                <div className="flex h-full min-h-[300px] flex-col items-center justify-center gap-3 px-6 text-center text-slate-500">
                  <Inbox size={36} className="text-accent" />
                  <p className=" text-sm font-bold text-primary">
                    Tidak ada calon mentor di antrean
                  </p>
                  <p className="text-xs">
                    Antrean baru muncul saat calon Mentor mengunggah dokumen.
                  </p>
                </div>
              ) : (
                <ul>
                  {daftarTampil.map((k) => {
                    const aktif = k.id === selected?.id;
                    return (
                      <li key={k.id} className="border-b border-slate-100">
                        <button
                          type="button"
                          onClick={() => pilihKandidat(k)}
                          className={`flex w-full items-center gap-3 border-l-4 px-4 py-4 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-secondary ${
                            aktif
                              ? "border-secondary bg-lightBg"
                              : "border-transparent bg-white hover:bg-lightBg/60"
                          }`}
                        >
                          <Avatar kandidat={k} ukuran="h-10 w-10" />
                          <span className="min-w-0 flex-1">
                            <span className="block  text-sm font-bold text-primary">
                              {k.nama}
                            </span>
                            <span className="block text-sm text-slate-500">
                              {k.tipe === "mahasiswa" ? "Mahasiswa" : "Alumni"} · UMRAH
                            </span>
                            <span className="block text-sm text-slate-500">{k.waktu}</span>
                          </span>
                          <span className="flex shrink-0 flex-col items-end gap-2">
                            <span className="rounded-full bg-accentYellow/40 px-3 py-1.5 text-xs font-bold text-amber-900">
                              Jurusan {k.jurusan}
                            </span>
                            {k.status === "menunggu" ? (
                              <ArrowRight size={14} className="text-primary" />
                            ) : (
                              <span
                                className={`rounded px-2 py-0.5 text-[10px] font-bold text-white ${
                                  k.status === "disetujui" ? "bg-secondary" : "bg-red-500"
                                }`}
                              >
                                {k.status === "disetujui"
                                  ? "Disetujui"
                                  : k.status === "terkunci"
                                  ? "Terkunci"
                                  : "Ditolak"}
                              </span>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          <section className="border border-slate-200 bg-white">
            {!selected ? (
              <div className="flex min-h-[500px] flex-col items-center justify-center gap-3 px-6 text-center text-slate-500">
                <FileText size={40} className="text-accent" />
                <p className=" text-base font-bold text-primary">
                  Belum ada kandidat dipilih
                </p>
                <p className="text-sm">Pilih calon Mentor dari antrean untuk memeriksa dokumennya.</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-5">
                  <div className="flex items-center gap-4">
                    <Avatar kandidat={selected} ukuran="h-14 w-14" />
                    <div>
                      <p className=" text-xs font-bold text-secondary">
                        KANDIDAT TERPILIH
                      </p>
                      <h3 className=" text-2xl font-bold text-primary">
                        {selected.nama}
                      </h3>
                      <p className=" text-sm text-slate-500">
                        {selected.email} · UMRAH
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 bg-lightBg px-3 py-2 text-sm text-slate-600">
                    <Lock size={13} />
                    <span>
                      Tautan privat berumur
                      <br />
                      pendek · Akses tercatat
                    </span>
                  </div>
                </div>

                <dl className="mx-5 mt-5 grid gap-x-6 gap-y-2 rounded-xl bg-lightBg px-4 py-3 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-xs text-slate-500">{nomorIndukLabel(selected)}</dt>
                    <dd className="font-bold text-primary">{selected.nomorInduk}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">{statusAkademikLabel(selected)}</dt>
                    <dd className="font-bold text-primary">{selected.detailAkademik}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Jurusan</dt>
                    <dd className="font-bold text-primary">{selected.jurusan}</dd>
                  </div>
                </dl>

                <div className="px-5 pt-5">
                  <div className="flex flex-wrap gap-2">
                    {[...selected.documents.map((d) => ({ id: d.id, label: d.label })), { id: "portofolio", label: "Portofolio Akademik" }].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDocTab(t.id)}
                        className={`border px-4 py-2 text-sm font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary ${
                          docAktif === t.id
                            ? "border-secondary bg-secondary text-white hover:brightness-110"
                            : "border-accent bg-white text-secondary hover:bg-accent/20"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <div className="mt-4 border border-slate-200">
                    <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2 text-sm">
                      <span className="text-primary">
                        {docAktif === "portofolio" ? "Portofolio Akademik" : selected.documents.find((d) => d.id === docAktif)?.name}
                      </span>
                      <div className="flex items-center gap-2">
                        {docAktif !== "portofolio" && selected.documents.find((d) => d.id === docAktif)?.seed && (
                          <>
                            <button
                              type="button"
                              aria-label="Perkecil"
                              onClick={() => setZoom((z) => Math.max(60, z - 10))}
                              className="flex h-6 w-6 items-center justify-center bg-lightBg text-primary transition hover:bg-accent/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
                            >
                              <Minus size={12} />
                            </button>
                            <span className="w-12 text-center  text-sm font-bold">
                              {zoom}%
                            </span>
                            <button
                              type="button"
                              aria-label="Perbesar"
                              onClick={() => setZoom((z) => Math.min(130, z + 10))}
                              className="flex h-6 w-6 items-center justify-center bg-lightBg text-primary transition hover:bg-accent/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
                            >
                              <Plus size={12} />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={bukaModal}
                          className="ml-2 inline-flex items-center gap-1 border border-accent px-2 py-1 text-xs font-bold text-secondary transition hover:bg-accent/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
                        >
                          <Maximize2 size={12} /> Buka di modal
                        </button>
                      </div>
                    </div>

                    <div className="min-h-[560px] overflow-auto bg-slate-200/60 p-6 sm:p-6">
                      <IsiDokumen kandidat={selected} docTab={docAktif} zoom={zoom} />
                    </div>
                  </div>
                </div>

                <div className="mt-5 border-t border-slate-100 p-5">
                  <label
                    htmlFor="catatan-verifikasi"
                    className=" text-sm font-bold text-primary"
                  >
                    Catatan Verifikasi
                  </label>
                  <textarea
                    id="catatan-verifikasi"
                    value={catatan}
                    disabled={sudahDiputuskan}
                    onChange={(e) => {
                      setCatatan(e.target.value);
                      if (errorCatatan) setErrorCatatan("");
                    }}
                    placeholder="Wajib jika ditolak. Contoh: Foto KTM terpotong..."
                    rows={3}
                    aria-invalid={errorCatatan ? "true" : "false"}
                    className={`mt-3 h-24 w-full resize-y border bg-lightBg px-4 py-3 text-sm font-bold text-primary placeholder:font-bold placeholder:text-slate-400 focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-80 ${
                      errorCatatan
                        ? "border-red-400 focus:ring-red-300"
                        : "border-accent focus:ring-accent"
                    }`}
                  />
                  {errorCatatan && (
                    <p role="alert" className="mt-2 text-sm font-semibold text-red-500">
                      {errorCatatan}
                    </p>
                  )}

                  <div className="mt-3 flex items-start gap-2 bg-lightBg px-4 py-3  text-sm text-primary">
                    <ShieldCheck size={15} className="mt-0.5 shrink-0 text-secondary" />
                    <p>
                      Disetujui: sistem memberikan peran Mentor dan membuat Wallet. Ditolak ke-3 kali:
                      akun terkunci hingga dibuka System Administrator.
                      {selected.rejectCount > 0 && selected.status === "menunggu" && (
                        <span className="font-bold text-red-500">
                          {" "}
                          Kandidat ini sudah ditolak {selected.rejectCount}x.
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap justify-end gap-3">
                    <button
                      type="button"
                      onClick={handleTolak}
                      disabled={sudahDiputuskan || actionBusy}
                      className={`border px-6 py-3 text-sm font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400 disabled:cursor-not-allowed disabled:opacity-60 ${
                        adaCatatan && !sudahDiputuskan
                          ? "border-red-400 bg-white text-red-500 hover:bg-red-50"
                          : "border-red-400 bg-slate-200 text-slate-400"
                      }`}
                    >
                      Tolak Pengajuan
                    </button>
                    <button
                      type="button"
                      onClick={handleSetuju}
                      disabled={sudahDiputuskan || actionBusy}
                      className="inline-flex items-center gap-2 bg-secondary px-6 py-3 text-sm font-bold text-white transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:brightness-100"
                    >
                      Setujui Mentor <Check size={14} />
                    </button>
                  </div>

                  {selected.status === "terkunci" && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                      <span>
                        Pengajuan terkunci setelah {BATAS_PENGAJUAN_VERIFIKASI}x ditolak.{" "}
                        {superAdmin ? "Sebagai System Administrator, kamu bisa membukanya kembali." : "Hanya System Administrator yang dapat membukanya kembali."}
                      </span>
                      {superAdmin && (
                        <button
                          type="button"
                          onClick={bukaKembali}
                          className="inline-flex items-center gap-2 bg-primary px-4 py-2 text-xs font-bold text-white hover:brightness-110"
                        >
                          <KeyRound size={13} /> Buka Kembali Verifikasi
                        </button>
                      )}
                    </div>
                  )}

                  {selected.result && (
                    <p
                      role="status"
                      className={`mt-4 flex items-center gap-2  text-sm font-bold ${
                        selected.result.tipe === "bahaya" ? "text-red-500" : "text-secondary"
                      }`}
                    >
                      {selected.result.tipe === "bahaya" ? <Lock size={14} /> : <Check size={14} />}
                      {selected.result.teks}
                    </p>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </main>

      {modalOpen && selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-primary/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="judul-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 p-5">
              <div className="flex items-center gap-3">
                <Avatar kandidat={selected} ukuran="h-11 w-11" />
                <div>
                  <h3 id="judul-modal" className=" text-lg font-bold text-primary">
                    {modalMode === "review" ? `Dokumen ${selected.nama}` : "Alasan penolakan"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {modalMode === "review"
                      ? `${selected.documents.find((d) => d.id === docAktif)?.label || "Portofolio"} · ${selected.email}`
                      : `Untuk pengajuan ${selected.nama}. Catatan ini dikirim ke calon Mentor.`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center text-primary transition hover:bg-lightBg focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
              >
                <X size={18} />
              </button>
            </div>

            {modalMode === "review" ? (
              <>
                <div className="flex-1 overflow-y-auto bg-slate-200/60 p-5">
                  <IsiDokumen kandidat={selected} docTab={docAktif} zoom={100} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-5">
                  <p className="flex items-center gap-2 text-xs text-slate-500">
                    <Lock size={12} /> Dokumen bersifat privat dan setiap akses tercatat.
                  </p>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setModalMode("tolak");
                        setModalError("");
                      }}
                      disabled={sudahDiputuskan}
                      className="border border-red-400 bg-white px-5 py-2.5 text-sm font-bold text-red-500 transition hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Tolak
                    </button>
                    <button
                      type="button"
                      onClick={modalSetuju}
                      disabled={sudahDiputuskan || actionBusy}
                      className="inline-flex items-center gap-2 bg-secondary px-5 py-2.5 text-sm font-bold text-white transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Setujui <Check size={14} />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto p-5">
                  <label
                    htmlFor="alasan-penolakan"
                    className=" text-sm font-bold text-primary"
                  >
                    Alasan penolakan
                  </label>
                  <textarea
                    id="alasan-penolakan"
                    value={modalCatatan}
                    onChange={(e) => {
                      setModalCatatan(e.target.value);
                      if (modalError) setModalError("");
                    }}
                    rows={5}
                    placeholder="Contoh: Foto KTM terpotong, mohon unggah ulang dokumen yang utuh."
                    className={`mt-3 w-full resize-y border bg-lightBg px-4 py-3 text-sm text-primary placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                      modalError ? "border-red-400 focus:ring-red-300" : "border-accent focus:ring-accent"
                    }`}
                  />
                  {modalError && (
                    <p role="alert" className="mt-2 text-sm font-semibold text-red-500">
                      {modalError}
                    </p>
                  )}

                  <p className="mt-4 text-xs font-semibold text-slate-500">Alasan cepat</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {ALASAN_CEPAT.map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => {
                          setModalCatatan(a);
                          setModalError("");
                        }}
                        className="border border-accent bg-white px-3 py-1.5 text-xs font-bold text-secondary transition hover:bg-accent/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
                      >
                        {a}
                      </button>
                    ))}
                  </div>

                  {selected.rejectCount >= 2 && (
                    <p className="mt-4 bg-red-50 px-4 py-3 text-sm font-semibold text-red-500">
                      Ini penolakan ke-3. Akun {selected.nama} akan terkunci hingga dibuka System Administrator.
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 p-5">
                  <button
                    type="button"
                    onClick={() => setModalMode("review")}
                    className="border border-accent bg-white px-5 py-2.5 text-sm font-bold text-secondary transition hover:bg-accent/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
                  >
                    Kembali ke dokumen
                  </button>
                  <button
                    type="button"
                    onClick={modalKirimTolak}
                    className="bg-red-500 px-5 py-2.5 text-sm font-bold text-white transition hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                  >
                    Kirim Penolakan
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
