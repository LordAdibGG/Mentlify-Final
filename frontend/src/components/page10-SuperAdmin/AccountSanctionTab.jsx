import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  Check,
  Inbox,
  KeyRound,
  Lock,
  RotateCcw,
  Search,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import {
  listAdminUsers,
  listLockedVerifications,
  reopenMentorVerification,
  updateAdminUserStatus,
} from '../../api/superAdmin.js';

const STATUS_BADGE = {
  active: 'bg-emerald-100 text-emerald-800',
  suspended: 'bg-amber-100 text-amber-800',
  blocked: 'bg-red-100 text-red-700',
  deleted: 'bg-slate-200 text-slate-600',
  pending: 'bg-sky-100 text-secondary',
};

const STATUS_LABEL = {
  active: 'Aktif',
  suspended: 'Ditangguhkan',
  blocked: 'Diblokir',
  deleted: 'Dihapus',
  pending: 'Menunggu Verifikasi',
};

const SANCTION_IMPACTS = [
  'Booking berstatus menunggu atau dikonfirmasi dibatalkan otomatis dengan pengembalian koin 100% ke Mentee, dan tidak tercatat sebagai pembatalan mendadak Mentor.',
  'Sesi yang sedang berlangsung atau berada dalam pemeriksaan sengketa tetap berjalan hingga selesai.',
  'Seluruh saldo akun (utama, promo, dan pendapatan) dibekukan; masa berlaku koin promo tetap berjalan.',
  'Permintaan pencairan dana yang masih menunggu atau disetujui ditahan selama masa sanksi berlangsung.',
];

function reviewRecommendationLabel(review) {
  if (!review) return null;
  if (review.status === 'terbuka') {
    return {
      text: 'Sedang ditinjau Trust & Safety Admin',
      tone: 'bg-sky-50 text-secondary border-sky-200',
    };
  }
  if (review.decision === 'rekomendasi_tangguhkan') {
    return {
      text: 'Disarankan Tangguhkan',
      tone: 'bg-amber-100 text-amber-800 border-amber-300',
    };
  }
  if (review.decision === 'rekomendasi_blokir') {
    return {
      text: 'Disarankan Blokir Permanen',
      tone: 'bg-red-100 text-red-700 border-red-300',
    };
  }
  if (review.decision === 'peringatan') {
    return {
      text: 'Sudah diberi peringatan',
      tone: 'bg-slate-100 text-slate-600 border-slate-200',
    };
  }
  return {
    text: 'Sudah ditindaklanjuti',
    tone: 'bg-slate-100 text-slate-500 border-slate-200',
  };
}

export default function AccountSanctionTab({ onCountChange, onFeedback }) {
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [users, setUsers] = useState([]);
  const [lockedMentors, setLockedMentors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [sanctionModal, setSanctionModal] = useState(null);
  const [reason, setReason] = useState('');
  const [balanceDisposition, setBalanceDisposition] = useState('');
  const [modalError, setModalError] = useState('');

  const [reopenTargetId, setReopenTargetId] = useState('');
  const [reopenModalOpen, setReopenModalOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [reopenError, setReopenError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [userRes, lockedRes] = await Promise.all([
        listAdminUsers({
          status: statusFilter || undefined,
          role: roleFilter || undefined,
          q: searchTerm.trim() || undefined,
        }),
        listLockedVerifications().catch(() => ({ data: [] })),
      ]);

      const rows = Array.isArray(userRes?.data) ? userRes.data : [];
      const locked = Array.isArray(lockedRes?.data) ? lockedRes.data : [];
      setUsers(rows);
      setLockedMentors(locked);
      if (locked.length > 0) {
        setReopenTargetId((prev) => prev || String(locked[0].id));
      }
      if (onCountChange) {
        onCountChange(Number(userRes?.meta?.total ?? rows.length));
      }
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal memuat daftar pengguna.' });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, roleFilter, searchTerm, onCountChange, onFeedback]);

  useEffect(() => {
    const t = setTimeout(loadData, 180);
    return () => clearTimeout(t);
  }, [loadData]);

  const openSanctionDialog = (user, nextStatus) => {
    setSanctionModal({ user, nextStatus });
    setReason('');
    setBalanceDisposition('');
    setModalError('');
  };

  const handleConfirmSanction = async (e) => {
    e.preventDefault();
    if (!sanctionModal || busy) return;

    const cleanReason = reason.trim();
    if (sanctionModal.nextStatus !== 'active' && cleanReason.length < 5) {
      setModalError('Alasan tertulis wajib diisi (minimal 5 karakter).');
      return;
    }

    setBusy(true);
    setModalError('');
    try {
      const payload = {
        status: sanctionModal.nextStatus,
        reason: cleanReason || undefined,
        ...(sanctionModal.nextStatus === 'blocked' && balanceDisposition.trim()
          ? { balance_disposition: balanceDisposition.trim() }
          : {}),
      };
      await updateAdminUserStatus(sanctionModal.user.id, payload);
      setSanctionModal(null);
      if (onFeedback) {
        onFeedback({
          type: 'ok',
          text:
            sanctionModal.nextStatus === 'active'
              ? `Akun ${sanctionModal.user.name} berhasil dipulihkan.`
              : `Status akun ${sanctionModal.user.name} diperbarui menjadi ${
                  STATUS_LABEL[sanctionModal.nextStatus]
                }.`,
        });
      }
      await loadData();
    } catch (err) {
      setModalError(err?.message || 'Gagal memperbarui status akun.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReopen = async (e) => {
    e.preventDefault();
    if (busy || !reopenTargetId) return;
    if (reopenReason.trim().length < 10) {
      setReopenError('Alasan membuka ulang verifikasi minimal 10 karakter.');
      return;
    }

    setBusy(true);
    setReopenError('');
    try {
      await reopenMentorVerification(Number(reopenTargetId), reopenReason.trim());
      setReopenModalOpen(false);
      setReopenReason('');
      setReopenTargetId('');
      if (onFeedback) {
        onFeedback({
          type: 'ok',
          text: 'Verifikasi akun calon Mentor dibuka kembali. Kandidat dapat mengunggah dokumen ulang.',
        });
      }
      await loadData();
    } catch (err) {
      setReopenError(err?.message || 'Gagal membuka ulang verifikasi Mentor.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div className="relative w-full sm:w-80">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari nama, program studi, atau email..."
            className="w-full rounded-xl border border-accent bg-lightBg py-2 pl-9 pr-3 text-xs font-medium text-primary placeholder:text-slate-400 focus:border-secondary focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-xl border border-accent bg-lightBg px-3 py-1.5 text-xs font-bold text-primary focus:border-secondary focus:outline-none"
          >
            <option value="">Semua Peran</option>
            <option value="mentor">Mentor</option>
            <option value="mentee">Mentee</option>
          </select>

          {[
            { key: '', label: 'Semua' },
            { key: 'active', label: 'Aktif' },
            { key: 'suspended', label: 'Ditangguhkan' },
            { key: 'blocked', label: 'Diblokir' },
            { key: 'deleted', label: 'Dihapus' },
          ].map((f) => (
            <button
              key={f.key || 'all'}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                statusFilter === f.key
                  ? 'bg-secondary text-white shadow-sm'
                  : 'border border-accent bg-white text-secondary hover:bg-lightBg'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {lockedMentors.length > 0 && (
        <div className="rounded-xl border border-sky-200 bg-white px-5 py-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-lightBg text-secondary">
              <Lock size={18} />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                Verifikasi Terkunci ({lockedMentors.length})
              </p>
              <p className="text-sm font-bold text-primary">
                Calon Mentor mencapai batas 3 kali penolakan verifikasi
              </p>
              <p className="text-xs text-slate-500">
                Berkas baru dapat diunggah lagi setelah System Administrator membuka akses verifikasi.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={reopenTargetId}
              onChange={(e) => setReopenTargetId(e.target.value)}
              className="rounded-xl border border-accent bg-lightBg px-3 py-2 text-xs font-bold text-primary focus:border-secondary focus:outline-none"
            >
              {lockedMentors.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.prodi || m.campus || 'UMRAH'})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setReopenReason('');
                setReopenError('');
                setReopenModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-secondary px-4 py-2 text-xs font-bold text-white shadow-sm hover:brightness-110"
            >
              <KeyRound size={14} /> Buka Ulang Verifikasi
            </button>
          </div>
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
              Direktori Pengguna
            </p>
            <h3 className="mt-0.5 text-lg font-bold text-primary">
              Daftar Akun &amp; Tindak Lanjut Sanksi
            </h3>
          </div>
          <span className="rounded-full border border-accent bg-lightBg px-3 py-1 text-xs font-bold text-secondary">
            {users.length} pengguna
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] table-fixed text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="w-[24%] px-4 py-3">Nama &amp; Program Studi</th>
                <th className="w-[10%] px-4 py-3">Peran</th>
                <th className="w-[16%] px-4 py-3">Catatan Pelanggaran</th>
                <th className="w-[19%] px-4 py-3">Rekomendasi Tinjauan</th>
                <th className="w-[11%] px-4 py-3">Status</th>
                <th className="w-[20%] px-4 py-3 text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-slate-500">
                    Memuat daftar akun...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <div className="flex flex-col items-center gap-2 text-slate-500">
                      <Inbox size={32} className="text-accent" />
                      <p className="text-sm font-bold text-primary">Tidak ada pengguna ditemukan</p>
                    </div>
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const rec = reviewRecommendationLabel(u.account_review);
                  return (
                    <tr key={u.id} className="border-t border-slate-100 text-xs hover:bg-lightBg/40">
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary/15 text-secondary">
                            <User size={16} />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-primary">{u.name}</p>
                            <p className="truncate text-[11px] text-slate-500">
                              {u.prodi ? `${u.prodi} · ` : ''}
                              {u.campus || 'UMRAH'} · {u.email}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <span className="inline-block rounded-lg border border-accent bg-lightBg px-2.5 py-1 text-[11px] font-bold text-primary capitalize">
                          {u.role}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <p className="font-bold text-primary">{u.violations_30d ?? 0} catatan</p>
                        <p className="text-[11px] text-slate-500">
                          30 hari terakhir (total {u.violations ?? 0})
                        </p>
                      </td>

                      <td className="px-4 py-3.5">
                        {rec ? (
                          <span
                            className={`inline-block rounded-lg border px-2.5 py-1 text-[11px] font-bold ${rec.tone}`}
                          >
                            {rec.text}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-block rounded-full px-3 py-1 text-[11px] font-bold ${
                            STATUS_BADGE[u.account_status] || 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {STATUS_LABEL[u.account_status] || u.account_status}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        {u.account_status === 'active' ? (
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openSanctionDialog(u, 'suspended')}
                              className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                            >
                              Tangguhkan
                            </button>
                            <button
                              type="button"
                              onClick={() => openSanctionDialog(u, 'blocked')}
                              className="inline-flex items-center gap-1 rounded-xl bg-red-500 px-3 py-1.5 text-[11px] font-bold text-white hover:brightness-110"
                            >
                              <Ban size={11} /> Blokir Permanen
                            </button>
                          </div>
                        ) : u.account_status === 'suspended' ? (
                          <button
                            type="button"
                            onClick={() => openSanctionDialog(u, 'active')}
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:brightness-110"
                          >
                            <RotateCcw size={12} /> Pulihkan ke Aktif
                          </button>
                        ) : u.account_status === 'blocked' ? (
                          <span className="text-[11px] text-slate-400">
                            Pemulihan blokir ditangani di luar panel ini
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">Akun tidak dapat diubah</span>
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

      {sanctionModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-primary/50 p-4"
          onClick={() => setSanctionModal(null)}
          role="presentation"
        >
          <form
            onSubmit={handleConfirmSanction}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-accent bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    sanctionModal.nextStatus === 'active'
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {sanctionModal.nextStatus === 'active' ? <Check size={18} /> : <AlertTriangle size={18} />}
                </span>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                    Konfirmasi Perubahan Status Akun
                  </p>
                  <h4 className="text-lg font-extrabold text-primary">
                    {sanctionModal.nextStatus === 'active'
                      ? `Pulihkan Akun ${sanctionModal.user.name}?`
                      : sanctionModal.nextStatus === 'blocked'
                      ? `Blokir Permanen ${sanctionModal.user.name}?`
                      : `Tangguhkan Akun ${sanctionModal.user.name}?`}
                  </h4>
                  <p className="text-xs text-slate-500 capitalize">
                    {sanctionModal.user.role} · {sanctionModal.user.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSanctionModal(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            {sanctionModal.nextStatus !== 'active' && (
              <>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="sanction-reason" className="text-xs font-bold text-primary">
                      Alasan Tertulis
                    </label>
                    <span className="text-[10px] font-bold uppercase text-red-500">Wajib</span>
                  </div>
                  <textarea
                    id="sanction-reason"
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Tuliskan dasar tindakan yang tercatat permanen pada riwayat sistem..."
                    className="w-full rounded-xl border border-accent bg-lightBg p-3 text-xs text-primary focus:border-secondary focus:outline-none"
                  />
                </div>

                {sanctionModal.nextStatus === 'blocked' && (
                  <div>
                    <label htmlFor="balance-disposition" className="block text-xs font-bold text-primary mb-1.5">
                      Catatan Penanganan Saldo (opsional / khusus kasus penipuan)
                    </label>
                    <input
                      id="balance-disposition"
                      type="text"
                      value={balanceDisposition}
                      onChange={(e) => setBalanceDisposition(e.target.value)}
                      placeholder="Contoh: Saldo ditahan untuk pengembalian korban / diselesaikan manual"
                      className="w-full rounded-xl border border-accent bg-lightBg px-3.5 py-2 text-xs text-primary focus:border-secondary focus:outline-none"
                    />
                  </div>
                )}

                <div className="rounded-xl border border-accent/70 bg-lightBg p-4 space-y-2">
                  <p className="text-xs font-bold text-primary flex items-center gap-1.5">
                    <ShieldAlert size={14} className="text-secondary" />
                    Dampak otomatis saat sanksi dijalankan:
                  </p>
                  <ul className="space-y-1.5 text-[11px] text-slate-700">
                    {SANCTION_IMPACTS.map((item, i) => (
                      <li key={item} className="flex items-start gap-2">
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-secondary text-[10px] font-bold text-white">
                          {i + 1}
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}

            {sanctionModal.nextStatus === 'active' && (
              <div className="space-y-3">
                <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  Akun akan kembali aktif penuh sehingga pengguna dapat bertransaksi, mengirim pembaruan jadwal, dan mengakses seluruh fitur normalnya lagi.
                </p>
                <div>
                  <label htmlFor="restore-reason" className="block text-xs font-bold text-primary mb-1.5">
                    Catatan Pemulihan (opsional)
                  </label>
                  <input
                    id="restore-reason"
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Contoh: Masa pembinaan selesai setelah evaluasi."
                    className="w-full rounded-xl border border-accent bg-lightBg px-3.5 py-2 text-xs text-primary focus:border-secondary focus:outline-none"
                  />
                </div>
              </div>
            )}

            {modalError && (
              <p role="alert" className="text-xs font-semibold text-red-600">
                {modalError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <p className="flex items-center gap-1 text-[11px] text-slate-500">
                <Lock size={12} /> Perubahan status langsung dicatat ke riwayat aktivitas.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSanctionModal(null)}
                  className="rounded-xl border border-accent bg-white px-4 py-2 text-xs font-bold text-secondary hover:bg-lightBg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-60 ${
                    sanctionModal.nextStatus === 'active' ? 'bg-emerald-600' : 'bg-red-500'
                  }`}
                >
                  {busy
                    ? 'Memproses...'
                    : sanctionModal.nextStatus === 'active'
                    ? 'Pulihkan Akun'
                    : 'Jalankan Tindakan'}
                  <ArrowUpRight size={13} />
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {reopenModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-primary/50 p-4"
          onClick={() => setReopenModalOpen(false)}
          role="presentation"
        >
          <form
            onSubmit={handleConfirmReopen}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-accent bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                  Buka Ulang Verifikasi
                </p>
                <h4 className="mt-1 text-lg font-extrabold text-primary">
                  Izinkan Pengajuan Dokumen Ulang
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setReopenModalOpen(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            <div>
              <label htmlFor="reopen-reason" className="block text-xs font-bold text-primary mb-1.5">
                Alasan Membuka Akses (min. 10 karakter)
              </label>
              <textarea
                id="reopen-reason"
                rows={3}
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="Contoh: Kandidat sudah menghubungi admin dengan surat keterangan resmi terbaru."
                className="w-full rounded-xl border border-accent bg-lightBg p-3 text-xs text-primary focus:border-secondary focus:outline-none"
              />
              {reopenError && <p className="mt-1.5 text-xs font-semibold text-red-600">{reopenError}</p>}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReopenModalOpen(false)}
                className="rounded-xl border border-accent bg-white px-4 py-2 text-xs font-bold text-secondary hover:bg-lightBg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-secondary px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60"
              >
                {busy ? 'Menyimpan...' : 'Buka Ulang Sekarang'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
