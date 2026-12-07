import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Shield, User } from 'lucide-react';
import { ADMIN_LABEL, logout as apiLogout, useSession } from '../../api/session.js';
import AuditLogTab from './AuditLogTab.jsx';
import AccountSanctionTab from './AccountSanctionTab.jsx';
import HolidayTab from './HolidayTab.jsx';
import PlatformSettingsTab from './PlatformSettingsTab.jsx';

const TABS = [
  { key: 'audit', label: 'Riwayat Aktivitas', path: '/admin/super' },
  { key: 'akun', label: 'Akun & Sanksi', path: '/admin/pengguna' },
  { key: 'libur', label: 'Hari Libur', path: '/admin/hari-libur' },
  { key: 'pengaturan', label: 'Pengaturan Platform', path: '/admin/pengaturan' },
];

const HEADER_COPY = {
  audit: {
    title: 'Riwayat Aktivitas Sistem',
    subtitle: 'Pantau seluruh catatan aktivitas pengguna dan admin beserta pemeriksaan keutuhan data.',
    statLabel: 'Total Catatan',
  },
  akun: {
    title: 'Kelola Akun & Sanksi',
    subtitle: 'Tinjau pelanggaran, jalankan penangguhan atau pemblokiran akun, dan buka ulang verifikasi terkunci.',
    statLabel: 'Pengguna Terdaftar',
  },
  libur: {
    title: 'Kalender Hari Libur',
    subtitle: 'Kelola tanggal merah nasional untuk perhitungan hari kerja penyelesaian sengketa.',
    statLabel: 'Tanggal Libur',
  },
  pengaturan: {
    title: 'Pengaturan & Administrasi Platform',
    subtitle: 'Atur parameter tarif, paket top-up koin, daftar akun admin, serta penyesuaian saldo.',
    statLabel: 'Bagian Aktif',
  },
};

export default function SuperAdminConsole({ initialTab = 'audit' }) {
  const navigate = useNavigate();
  const session = useSession();

  const [activeTab, setActiveTab] = useState(initialTab);
  const [counts, setCounts] = useState({ audit: 0, akun: 0, libur: 0, pengaturan: 4 });
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handleAuditCount = useCallback((n) => setCounts((p) => (p.audit === n ? p : { ...p, audit: n })), []);
  const handleAkunCount = useCallback((n) => setCounts((p) => (p.akun === n ? p : { ...p, akun: n })), []);
  const handleLiburCount = useCallback((n) => setCounts((p) => (p.libur === n ? p : { ...p, libur: n })), []);

  const handleTabClick = (tab) => {
    setActiveTab(tab.key);
    setFeedback({ type: '', text: '' });
    navigate(tab.path);
  };

  const handleLogout = async () => {
    await apiLogout();
    navigate('/login');
  };

  const namaAdmin = session?.name || 'System Administrator';
  const labelPeran = ADMIN_LABEL[session?.adminRole] || 'System Administrator';
  const meta = HEADER_COPY[activeTab] || HEADER_COPY.audit;
  const statValue = counts[activeTab] ?? 0;

  return (
    <div className="min-h-screen bg-lightBg font-sans text-primary">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-accent/70 bg-white px-6 py-4 shadow-sm sm:px-8">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-secondary text-white font-bold text-lg shadow-sm">
            M
          </div>
          <div>
            <h1 className="text-base font-extrabold text-primary">Portal System Administrator</h1>
            <p className="text-[11px] font-medium text-slate-500">
              Tata Kelola Platform, Akun &amp; Keamanan
            </p>
          </div>
        </div>

        <nav aria-label="Menu System Administrator" className="flex flex-wrap items-center gap-2">
          {TABS.map((t) => {
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => handleTabClick(t)}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  active
                    ? 'bg-secondary text-white shadow-sm'
                    : 'border border-accent bg-white text-secondary hover:bg-lightBg'
                }`}
              >
                {t.label}
              </button>
            );
          })}

          <span className="hidden h-5 w-px bg-slate-200 sm:inline-block mx-1" />

          <button
            type="button"
            onClick={() => navigate('/admin/verifikasi-mentor')}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-primary hover:bg-lightBg"
          >
            Mentor Verifier
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/sengketa')}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-primary hover:bg-lightBg"
          >
            Trust &amp; Safety Admin
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/keuangan')}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-primary hover:bg-lightBg"
          >
            Finance Admin
          </button>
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
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-white px-3.5 py-1.5 text-xs font-bold text-red-500 transition hover:bg-red-50"
          >
            <ArrowLeft size={13} /> Keluar
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 py-7 sm:px-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-secondary">
              <Shield size={12} /> Panel Kendali System Administrator
            </p>
            <h2 className="mt-1 text-3xl font-normal text-primary">{meta.title}</h2>
            <p className="mt-1 text-sm text-slate-500">{meta.subtitle}</p>
          </div>

          <div className="flex items-center gap-4 rounded-xl bg-secondary px-5 py-4 text-white shadow-sm shrink-0">
            <span className="text-sm text-accent">{meta.statLabel}</span>
            <span className="text-3xl font-extrabold leading-none">
              {String(statValue).padStart(2, '0')}
            </span>
          </div>
        </div>

        {feedback.text && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
              feedback.type === 'ok'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-red-300 bg-red-50 text-red-700'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {activeTab === 'audit' && (
          <AuditLogTab
            onCountChange={handleAuditCount}
            onFeedback={setFeedback}
          />
        )}

        {activeTab === 'akun' && (
          <AccountSanctionTab
            onCountChange={handleAkunCount}
            onFeedback={setFeedback}
          />
        )}

        {activeTab === 'libur' && (
          <HolidayTab
            onCountChange={handleLiburCount}
            onFeedback={setFeedback}
          />
        )}

        {activeTab === 'pengaturan' && (
          <PlatformSettingsTab currentUserId={session?.id} onFeedback={setFeedback} />
        )}
      </main>
    </div>
  );
}
