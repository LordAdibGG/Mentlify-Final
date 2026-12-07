import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Coins,
  Edit3,
  Lock,
  Plus,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  createAdminAccount,
  createTopupPackage,
  createWalletCorrection,
  deleteTopupPackage,
  getPlatformConfig,
  listAdminAccounts,
  listTopupPackages,
  listWalletCorrections,
  toggleAdminAccount,
  toggleTopupPackage,
  updatePlatformConfig,
  updateTopupPackage,
} from '../../api/superAdmin.js';

const SUB_PAGES = [
  { key: 'parameter', label: 'Parameter Sistem', icon: Settings },
  { key: 'paket', label: 'Paket Top-Up', icon: Coins },
  { key: 'admin', label: 'Akun Admin', icon: Users },
  { key: 'koreksi', label: 'Koreksi Saldo', icon: ShieldCheck },
];

const ADMIN_ROLE_CHOICES = [
  { id: 'admin_verifikator', label: 'Mentor Verifier' },
  { id: 'admin_sengketa', label: 'Trust & Safety Admin' },
  { id: 'admin_keuangan', label: 'Finance Admin' },
  { id: 'super_admin', label: 'System Administrator' },
];

const formatRupiah = (n) => `Rp${Number(n || 0).toLocaleString('id-ID')}`;

export default function PlatformSettingsTab({ currentUserId, onFeedback }) {
  const [subTab, setSubTab] = useState('parameter');
  const [busy, setBusy] = useState(false);

  const [cfg, setCfg] = useState({
    kurs_per_koin: 1000,
    tarif_minimum: 5,
    tarif_maksimum: 100,
    commission_percent: 20,
    full_refund_hours: 24,
    mentor_violation_hours: 6,
    sla_working_days: 3,
    payout_min_coins: 100,
    payout_fee_percent: 5,
    promo_bonus_days: 90,
    topup_expiry_hours: 24,
    match_weights: { topik: 0.4, jadwal: 0.3, rating: 0.2, tarif: 0.1 },
  });

  const [packages, setPackages] = useState([]);
  const [pkgModal, setPkgModal] = useState(null);
  const [pkgForm, setPkgForm] = useState({ code: '', harga: '', utama: '', bonus: '0', label: '' });

  const [admins, setAdmins] = useState([]);
  const [adminForm, setAdminForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'admin_verifikator',
  });

  const [corrections, setCorrections] = useState([]);
  const [corrForm, setCorrForm] = useState({
    identifier: '',
    booking_party: 'mentee',
    balance_type: 'utama',
    amount: '',
    reason: '',
  });

  const loadParameter = useCallback(async () => {
    try {
      const res = await getPlatformConfig();
      if (res?.config) setCfg(res.config);
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal memuat pengaturan sistem.' });
    }
  }, [onFeedback]);

  const loadPackages = useCallback(async () => {
    try {
      const res = await listTopupPackages();
      setPackages(Array.isArray(res?.packages) ? res.packages : []);
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal memuat daftar paket.' });
    }
  }, [onFeedback]);

  const loadAdmins = useCallback(async () => {
    try {
      const res = await listAdminAccounts();
      setAdmins(Array.isArray(res?.admins) ? res.admins : []);
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal memuat daftar akun admin.' });
    }
  }, [onFeedback]);

  const loadCorrections = useCallback(async () => {
    try {
      const res = await listWalletCorrections();
      setCorrections(Array.isArray(res?.corrections) ? res.corrections : []);
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal memuat riwayat koreksi.' });
    }
  }, [onFeedback]);

  useEffect(() => {
    if (subTab === 'parameter') loadParameter();
    else if (subTab === 'paket') loadPackages();
    else if (subTab === 'admin') loadAdmins();
    else if (subTab === 'koreksi') loadCorrections();
  }, [subTab, loadParameter, loadPackages, loadAdmins, loadCorrections]);

  const weights = cfg.match_weights || { topik: 0.4, jadwal: 0.3, rating: 0.2, tarif: 0.1 };
  const weightSum = Number(
    (
      Number(weights.topik || 0) +
      Number(weights.jadwal || 0) +
      Number(weights.rating || 0) +
      Number(weights.tarif || 0)
    ).toFixed(2)
  );
  const weightValid = Math.abs(weightSum - 1) <= 0.001;

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!weightValid) {
      if (onFeedback) onFeedback({ type: 'error', text: 'Total bobot pencocokan harus berjumlah tepat 1,00.' });
      return;
    }

    setBusy(true);
    try {
      const res = await updatePlatformConfig({
        ...cfg,
        kurs_per_koin: Number(cfg.kurs_per_koin),
        tarif_minimum: Number(cfg.tarif_minimum),
        tarif_maksimum: Number(cfg.tarif_maksimum),
        commission_percent: Number(cfg.commission_percent),
        full_refund_hours: Number(cfg.full_refund_hours),
        mentor_violation_hours: Number(cfg.mentor_violation_hours),
        sla_working_days: Number(cfg.sla_working_days),
        payout_min_coins: Number(cfg.payout_min_coins),
        payout_fee_percent: Number(cfg.payout_fee_percent),
        promo_bonus_days: Number(cfg.promo_bonus_days),
        topup_expiry_hours: Number(cfg.topup_expiry_hours),
        match_weights: {
          topik: Number(weights.topik),
          jadwal: Number(weights.jadwal),
          rating: Number(weights.rating),
          tarif: Number(weights.tarif),
        },
      });
      if (res?.config) setCfg(res.config);
      if (onFeedback) onFeedback({ type: 'ok', text: 'Parameter sistem berhasil diperbarui.' });
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal menyimpan pengaturan.' });
    } finally {
      setBusy(false);
    }
  };

  const openPackageModal = (existing = null) => {
    if (existing) {
      setPkgModal({ mode: 'edit', code: existing.code });
      setPkgForm({
        code: existing.code,
        harga: String(existing.harga),
        utama: String(existing.utama),
        bonus: String(existing.bonus),
        label: existing.label || '',
      });
    } else {
      setPkgModal({ mode: 'create' });
      setPkgForm({ code: '', harga: '', utama: '', bonus: '0', label: '' });
    }
  };

  const handleSavePackage = async (e) => {
    e.preventDefault();
    if (busy || !pkgModal) return;
    setBusy(true);
    try {
      const payload = {
        code: pkgForm.code.trim().toUpperCase(),
        harga: Number(pkgForm.harga),
        utama: Number(pkgForm.utama),
        bonus: Number(pkgForm.bonus || 0),
        label: pkgForm.label.trim() || null,
      };
      if (pkgModal.mode === 'create') {
        await createTopupPackage(payload);
        if (onFeedback) onFeedback({ type: 'ok', text: `Paket ${payload.code} berhasil ditambahkan.` });
      } else {
        await updateTopupPackage(pkgModal.code, payload);
        if (onFeedback) onFeedback({ type: 'ok', text: `Paket ${pkgModal.code} diperbarui.` });
      }
      setPkgModal(null);
      await loadPackages();
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal menyimpan paket.' });
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePackage = async (pkg) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await toggleTopupPackage(pkg.code);
      if (onFeedback) onFeedback({ type: 'ok', text: res?.message || 'Status paket diperbarui.' });
      await loadPackages();
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal mengubah status paket.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePackage = async (pkg) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await deleteTopupPackage(pkg.code);
      if (onFeedback) onFeedback({ type: 'ok', text: res?.message || `Paket ${pkg.code} dihapus.` });
      await loadPackages();
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal menghapus paket.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAdmin = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (adminForm.password.length < 8) {
      if (onFeedback) onFeedback({ type: 'error', text: 'Kata sandi admin minimal 8 karakter.' });
      return;
    }
    setBusy(true);
    try {
      await createAdminAccount({
        name: adminForm.name.trim(),
        email: adminForm.email.trim(),
        password: adminForm.password,
        role: adminForm.role,
      });
      setAdminForm({ name: '', email: '', password: '', role: 'admin_verifikator' });
      if (onFeedback) onFeedback({ type: 'ok', text: 'Akun admin baru berhasil ditambahkan.' });
      await loadAdmins();
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal membuat akun admin.' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAdmin = async (adm) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await toggleAdminAccount(adm.id);
      if (onFeedback) onFeedback({ type: 'ok', text: res?.message || 'Status akun admin diperbarui.' });
      await loadAdmins();
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal mengubah status akun admin.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCorrection = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (corrForm.reason.trim().length < 10) {
      if (onFeedback) onFeedback({ type: 'error', text: 'Alasan koreksi wajib minimal 10 karakter.' });
      return;
    }
    setBusy(true);
    try {
      await createWalletCorrection({
        identifier: corrForm.identifier.trim(),
        booking_party: corrForm.booking_party,
        balance_type: corrForm.balance_type,
        amount: Number(corrForm.amount),
        reason: corrForm.reason.trim(),
      });
      setCorrForm({ identifier: '', booking_party: 'mentee', balance_type: 'utama', amount: '', reason: '' });
      if (onFeedback) onFeedback({ type: 'ok', text: 'Transaksi koreksi berhasil dicatat.' });
      await loadCorrections();
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal mencatat koreksi saldo.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Bagian Pengaturan Platform">
          {SUB_PAGES.map((sp) => {
            const Icon = sp.icon;
            const active = subTab === sp.key;
            return (
              <button
                key={sp.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(sp.key)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                  active
                    ? 'bg-secondary text-white shadow-sm'
                    : 'border border-accent bg-white text-secondary hover:bg-lightBg'
                }`}
              >
                <Icon size={14} />
                <span>{sp.label}</span>
              </button>
            );
          })}
        </div>

        <p className="text-xs text-slate-500">
          Pilih bagian pengaturan yang ingin dikelola.
        </p>
      </div>

      {subTab === 'parameter' && (
        <form onSubmit={handleSaveConfig} className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">Pengaturan Umum</p>
            <h3 className="mt-0.5 text-xl font-bold text-primary">Editor Parameter Sistem</h3>
            <p className="mt-1 text-xs text-slate-500">
              Nilai di bawah mengatur kurs koin, batas tarif sesi, komisi platform, dan bobot rekomendasi.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { key: 'kurs_per_koin', label: 'Kurs 1 Koin', unit: 'Rupiah', min: 100, max: 100000 },
              { key: 'tarif_minimum', label: 'Tarif Minimum Mentor', unit: 'Koin', min: 1, max: 500 },
              { key: 'tarif_maksimum', label: 'Tarif Maksimum Mentor', unit: 'Koin', min: 1, max: 1000 },
              { key: 'commission_percent', label: 'Komisi Platform', unit: '%', min: 0, max: 50 },
              { key: 'full_refund_hours', label: 'Batas Pembatalan Penuh', unit: 'Jam', min: 1, max: 168 },
              { key: 'mentor_violation_hours', label: 'Batas Batal Mendadak Mentor', unit: 'Jam', min: 1, max: 48 },
              { key: 'sla_working_days', label: 'Tenggat Penyelesaian Sengketa', unit: 'Hari Kerja', min: 1, max: 14 },
              { key: 'payout_min_coins', label: 'Minimum Penarikan Payout', unit: 'Koin', min: 10, max: 5000 },
              { key: 'payout_fee_percent', label: 'Biaya Administrasi Payout', unit: '%', min: 0, max: 25 },
              { key: 'promo_bonus_days', label: 'Masa Aktif Bonus Koin Promo', unit: 'Hari', min: 1, max: 365 },
              { key: 'topup_expiry_hours', label: 'Masa Berlaku Invoice Top-Up', unit: 'Jam', min: 1, max: 168 },
            ].map((field) => (
              <div key={field.key} className="rounded-xl border border-slate-200 bg-lightBg/70 p-4">
                <label className="block text-xs font-bold text-primary mb-2">{field.label}</label>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-accent bg-white px-3 py-2">
                  <input
                    type="number"
                    min={field.min}
                    max={field.max}
                    value={cfg[field.key]}
                    onChange={(e) => setCfg((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    className="w-full text-sm font-bold text-primary focus:outline-none"
                  />
                  <span className="shrink-0 text-xs font-bold text-secondary">{field.unit}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-accent/70 bg-lightBg p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-secondary">Bobot Pencocokan Mentor</p>
                <p className="text-sm font-bold text-primary">Total keempat bobot wajib tepat 1,00</p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  weightValid ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                }`}
              >
                Total {weightSum.toFixed(2)} {weightValid ? '✓' : '✕'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { key: 'topik', label: 'Topik' },
                { key: 'jadwal', label: 'Jadwal' },
                { key: 'rating', label: 'Rating' },
                { key: 'tarif', label: 'Tarif' },
              ].map((w) => (
                <div key={w.key} className="rounded-xl border border-accent bg-white p-3">
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">{w.label}</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="1"
                    value={weights[w.key]}
                    onChange={(e) =>
                      setCfg((prev) => ({
                        ...prev,
                        match_weights: { ...prev.match_weights, [w.key]: e.target.value },
                      }))
                    }
                    className="w-full text-sm font-extrabold text-primary focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy || !weightValid}
              className="inline-flex items-center gap-2 rounded-xl bg-secondary px-6 py-3 text-sm font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-50"
            >
              <Check size={15} />
              {busy ? 'Menyimpan...' : 'Simpan Parameter Sistem'}
            </button>
          </div>
        </form>
      )}

      {subTab === 'paket' && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">Katalog Koin</p>
              <h3 className="mt-0.5 text-xl font-bold text-primary">Kelola Paket Top-Up</h3>
            </div>
            <button
              type="button"
              onClick={() => openPackageModal(null)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-secondary px-4 py-2 text-xs font-bold text-white shadow-sm hover:brightness-110"
            >
              <Plus size={14} /> Tambah Paket
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Kode Paket</th>
                  <th className="px-5 py-3">Harga</th>
                  <th className="px-5 py-3">Koin Utama</th>
                  <th className="px-5 py-3">Bonus Promo</th>
                  <th className="px-5 py-3">Label</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {packages.map((p) => (
                  <tr key={p.code} className="border-t border-slate-100 text-xs hover:bg-lightBg/40">
                    <td className="px-5 py-3.5 font-extrabold text-primary">{p.code}</td>
                    <td className="px-5 py-3.5 font-semibold text-primary">{formatRupiah(p.harga)}</td>
                    <td className="px-5 py-3.5 font-semibold text-primary">{p.utama} Koin</td>
                    <td className="px-5 py-3.5 text-slate-600">{p.bonus} Koin Promo</td>
                    <td className="px-5 py-3.5">
                      {p.label ? (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                          {p.label}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-block rounded-full px-3 py-1 text-[11px] font-bold ${
                          p.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {p.active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => openPackageModal(p)}
                        className="inline-flex items-center gap-1 rounded-xl border border-accent bg-white px-3 py-1.5 text-[11px] font-bold text-secondary hover:bg-lightBg"
                      >
                        <Edit3 size={12} /> Ubah
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleTogglePackage(p)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-primary hover:bg-slate-50"
                      >
                        {p.active ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDeletePackage(p)}
                        className="rounded-xl border border-red-200 bg-white px-3 py-1.5 text-[11px] font-bold text-red-500 hover:bg-red-50"
                      >
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {subTab === 'admin' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
          <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 space-y-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">Pengelola Sistem</p>
              <h3 className="mt-0.5 text-xl font-bold text-primary">Daftar Akun Admin</h3>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {admins.map((adm) => {
                const isSelf = Number(adm.id) === Number(currentUserId);
                const isActive = adm.account_status === 'active';
                return (
                  <div
                    key={adm.id}
                    className="rounded-xl border border-slate-200 bg-lightBg/50 p-4 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-primary">{adm.name}</p>
                      <p className="truncate text-xs text-slate-500">{adm.email}</p>
                      <p className="mt-1 inline-block rounded-lg border border-accent bg-white px-2 py-0.5 text-[11px] font-bold text-secondary">
                        {ADMIN_ROLE_CHOICES.find((r) => r.id === adm.role)?.label || adm.role}
                      </p>
                      {!isSelf && (
                        <div className="mt-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleAdmin(adm)}
                            className={`text-[11px] font-bold hover:underline ${
                              isActive ? 'text-red-500' : 'text-emerald-600'
                            }`}
                          >
                            {isActive ? 'Nonaktifkan Akun' : 'Aktifkan Kembali'}
                          </button>
                        </div>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {isActive ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          <form onSubmit={handleCreateAdmin} className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lightBg text-secondary">
                <UserPlus size={18} />
              </span>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">Pembuatan Akun</p>
                <h3 className="text-lg font-bold text-primary">Tambah Akun Admin</h3>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-primary mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={adminForm.name}
                  onChange={(e) => setAdminForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Nama pengelola"
                  className="w-full rounded-xl border border-accent bg-lightBg px-3.5 py-2 text-xs text-primary focus:border-secondary focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-primary mb-1">Email Institusi</label>
                <input
                  type="email"
                  required
                  value={adminForm.email}
                  onChange={(e) => setAdminForm((prev) => ({ ...prev, email: e.target.value }))}
                  placeholder="nama.admin@umrah.ac.id"
                  className="w-full rounded-xl border border-accent bg-lightBg px-3.5 py-2 text-xs text-primary focus:border-secondary focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-primary mb-1">Kata Sandi Awal</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={adminForm.password}
                  onChange={(e) => setAdminForm((prev) => ({ ...prev, password: e.target.value }))}
                  placeholder="Minimal 8 karakter"
                  className="w-full rounded-xl border border-accent bg-lightBg px-3.5 py-2 text-xs text-primary focus:border-secondary focus:outline-none"
                />
              </div>
            </div>

            <div>
              <p className="text-xs font-bold text-primary mb-2">Pilih Tepat Satu Peran</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {ADMIN_ROLE_CHOICES.map((r) => (
                  <label
                    key={r.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      adminForm.role === r.id
                        ? 'border-secondary bg-lightBg text-primary'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    <input
                      type="radio"
                      name="new_admin_role"
                      checked={adminForm.role === r.id}
                      onChange={() => setAdminForm((prev) => ({ ...prev, role: r.id }))}
                      className="accent-secondary"
                    />
                    <span>{r.label}</span>
                  </label>
                ))}
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                <Lock size={12} /> Akun admin terpisah dari akun Mentee dan Mentor.
              </p>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-secondary px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-60"
            >
              {busy ? 'Membuat Akun...' : 'Tambah Akun Admin'}
            </button>
          </form>
        </div>
      )}

      {subTab === 'koreksi' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
          <form onSubmit={handleCreateCorrection} className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6 space-y-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">Penyesuaian Buku Besar</p>
              <h3 className="mt-0.5 text-xl font-bold text-primary">Transaksi Koreksi Tertulis</h3>
              <p className="mt-1 rounded-xl border border-accent/60 bg-lightBg p-3 text-xs text-slate-600">
                Membuat catatan penyeimbang baru jika ada kekeliruan penyelesaian sengketa atau kendala isi ulang. Riwayat transaksi lama tidak diubah.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-1">
                <label className="block text-xs font-bold text-primary mb-1">Email / ID Pengguna / #BK</label>
                <input
                  type="text"
                  required
                  value={corrForm.identifier}
                  onChange={(e) => setCorrForm((prev) => ({ ...prev, identifier: e.target.value }))}
                  placeholder="email atau #BK-12"
                  className="w-full rounded-xl border border-accent bg-lightBg px-3 py-2 text-xs text-primary focus:border-secondary focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-primary mb-1">Jenis Saldo</label>
                <select
                  value={corrForm.balance_type}
                  onChange={(e) => setCorrForm((prev) => ({ ...prev, balance_type: e.target.value }))}
                  className="w-full rounded-xl border border-accent bg-lightBg px-3 py-2 text-xs font-bold text-primary focus:border-secondary focus:outline-none"
                >
                  <option value="utama">Koin Utama</option>
                  <option value="promo">Koin Promo</option>
                  <option value="redeemable">Pendapatan Mentor</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-primary mb-1">Jumlah Koin (+/-)</label>
                <input
                  type="number"
                  required
                  value={corrForm.amount}
                  onChange={(e) => setCorrForm((prev) => ({ ...prev, amount: e.target.value }))}
                  placeholder="+20 atau -20"
                  className="w-full rounded-xl border border-accent bg-lightBg px-3 py-2 text-xs font-bold text-primary focus:border-secondary focus:outline-none"
                />
              </div>
            </div>

            {/^#?(?:BK|bk)/i.test(corrForm.identifier.trim()) && (
              <div>
                <label className="block text-xs font-bold text-primary mb-1">Pihak pada Booking</label>
                <select
                  value={corrForm.booking_party}
                  onChange={(e) => setCorrForm((prev) => ({ ...prev, booking_party: e.target.value }))}
                  className="w-full rounded-xl border border-accent bg-lightBg px-3 py-2 text-xs font-bold text-primary focus:border-secondary focus:outline-none"
                >
                  <option value="mentee">Mentee pada sesi terkait</option>
                  <option value="mentor">Mentor pada sesi terkait</option>
                </select>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-primary">Alasan Koreksi (min. 10 karakter)</label>
                <span className="text-[10px] font-bold uppercase text-red-500">Wajib</span>
              </div>
              <textarea
                rows={3}
                required
                value={corrForm.reason}
                onChange={(e) => setCorrForm((prev) => ({ ...prev, reason: e.target.value }))}
                placeholder="Jelaskan sumber kekeliruan, transaksi terkait, dan dasar koreksi..."
                className="w-full rounded-xl border border-accent bg-lightBg p-3 text-xs text-primary focus:border-secondary focus:outline-none"
              />
            </div>

            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              Catatan koreksi langsung memperbarui saldo dompet tujuan dan mengirim pemberitahuan ke pemilik akun.
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-60"
            >
              {busy ? 'Menyimpan...' : 'Catat Transaksi Koreksi'} <ArrowUpRight size={15} />
            </button>
          </form>

          <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6 space-y-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">Catatan Terbaru</p>
              <h3 className="mt-0.5 text-lg font-bold text-primary">Riwayat Penyesuaian Saldo</h3>
            </div>

            {corrections.length === 0 ? (
              <p className="rounded-xl border border-dashed border-accent bg-lightBg/50 p-8 text-center text-xs text-slate-500">
                Belum ada transaksi koreksi yang dicatat.
              </p>
            ) : (
              <ul className="space-y-2.5 max-h-[420px] overflow-y-auto">
                {corrections.map((c) => (
                  <li key={c.id} className="rounded-xl border border-slate-200 bg-lightBg/50 p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-primary">{c.user_name}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-extrabold ${
                          c.amount > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {c.amount > 0 ? `+${c.amount}` : c.amount} Koin ({c.balance_type})
                      </span>
                    </div>
                    <p className="mt-1 text-slate-700">{c.note}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {c.user_email} · Saldo akhir: {c.balance_after} Koin
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {pkgModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-primary/50 p-4"
          onClick={() => setPkgModal(null)}
          role="presentation"
        >
          <form
            onSubmit={handleSavePackage}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-accent bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">Paket Koin</p>
                <h4 className="text-lg font-extrabold text-primary">
                  {pkgModal.mode === 'create' ? 'Tambah Paket Top-Up' : `Ubah Paket ${pkgModal.code}`}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setPkgModal(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-primary mb-1">Kode Paket</label>
                <input
                  type="text"
                  required
                  disabled={pkgModal.mode === 'edit'}
                  value={pkgForm.code}
                  onChange={(e) => setPkgForm((prev) => ({ ...prev, code: e.target.value }))}
                  placeholder="Contoh: P150"
                  className="w-full rounded-xl border border-accent bg-lightBg px-3 py-2 text-xs font-bold text-primary disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-primary mb-1">Harga (Rp)</label>
                <input
                  type="number"
                  required
                  min={1000}
                  value={pkgForm.harga}
                  onChange={(e) => setPkgForm((prev) => ({ ...prev, harga: e.target.value }))}
                  className="w-full rounded-xl border border-accent bg-lightBg px-3 py-2 text-xs font-bold text-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-primary mb-1">Koin Utama</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={pkgForm.utama}
                  onChange={(e) => setPkgForm((prev) => ({ ...prev, utama: e.target.value }))}
                  className="w-full rounded-xl border border-accent bg-lightBg px-3 py-2 text-xs font-bold text-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-primary mb-1">Bonus Promo</label>
                <input
                  type="number"
                  min={0}
                  value={pkgForm.bonus}
                  onChange={(e) => setPkgForm((prev) => ({ ...prev, bonus: e.target.value }))}
                  className="w-full rounded-xl border border-accent bg-lightBg px-3 py-2 text-xs font-bold text-primary"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-primary mb-1">Label Promosi (opsional)</label>
              <input
                type="text"
                maxLength={40}
                value={pkgForm.label}
                onChange={(e) => setPkgForm((prev) => ({ ...prev, label: e.target.value }))}
                placeholder="Contoh: Populer atau Hemat"
                className="w-full rounded-xl border border-accent bg-lightBg px-3 py-2 text-xs text-primary"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPkgModal(null)}
                className="rounded-xl border border-accent bg-white px-4 py-2 text-xs font-bold text-secondary hover:bg-lightBg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-secondary px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60"
              >
                {busy ? 'Menyimpan...' : 'Simpan Paket'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
