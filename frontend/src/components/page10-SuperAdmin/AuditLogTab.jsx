import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Inbox,
  Lock,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { listAuditLogs, verifyAuditChain } from '../../api/superAdmin.js';

function formatWibDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d
    .toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    .replace(',', ' ·');
}

function shortHash(hash) {
  if (!hash) return '-';
  if (hash.length <= 14) return hash;
  return `${hash.slice(0, 8)}...${hash.slice(-4)}`;
}

const ROLE_LABELS = {
  super_admin: 'System Administrator',
  admin_verifikator: 'Mentor Verifier',
  admin_sengketa: 'Trust & Safety Admin',
  admin_keuangan: 'Finance Admin',
  mentor: 'Mentor',
  mentee: 'Mentee',
  system: 'Sistem',
};

export default function AuditLogTab({ onCountChange, onFeedback }) {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [filterMeta, setFilterMeta] = useState({ actions: [], target_types: [], actor_roles: [] });

  const [actorRole, setActorRole] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [targetFilter, setTargetFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchText, setSearchText] = useState('');

  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [chainState, setChainState] = useState(null);
  const [openRowId, setOpenRowId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listAuditLogs({
        page,
        actor_role: actorRole || undefined,
        action: actionFilter || undefined,
        target_type: targetFilter || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        q: searchText.trim() || undefined,
      });
      const rows = Array.isArray(res?.data) ? res.data : [];
      setLogs(rows);
      setTotal(Number(res?.total ?? rows.length));
      setLastPage(Number(res?.last_page ?? 1));
      if (res?.filters) {
        setFilterMeta(res.filters);
      }
      if (onCountChange) onCountChange(Number(res?.total ?? rows.length));
    } catch (err) {
      if (onFeedback) {
        onFeedback({ type: 'error', text: err?.message || 'Gagal memuat catatan aktivitas.' });
      }
    } finally {
      setLoading(false);
    }
  }, [page, actorRole, actionFilter, targetFilter, dateFrom, dateTo, searchText, onCountChange, onFeedback]);

  useEffect(() => {
    const t = setTimeout(loadLogs, 180);
    return () => clearTimeout(t);
  }, [loadLogs]);

  const handleVerifyChain = async () => {
    if (verifying) return;
    setVerifying(true);
    try {
      const res = await verifyAuditChain();
      setChainState(res);
      if (onFeedback) {
        onFeedback({
          type: res?.valid ? 'ok' : 'error',
          text: res?.valid
            ? `Keutuhan data terverifikasi (${res.checked} baris utuh).`
            : `Ditemukan ketidaksesuaian rantai data pada baris #${res?.broken_at}.`,
        });
      }
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal memeriksa keutuhan data.' });
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    verifyAuditChain().then(setChainState).catch(() => {});
  }, []);

  const handleCopyHash = async (row) => {
    try {
      await navigator.clipboard.writeText(row.hash || '');
      setCopiedId(row.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      if (onFeedback) onFeedback({ type: 'error', text: 'Browser tidak mengizinkan salin otomatis.' });
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-accent bg-white p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-white">
            <ShieldCheck size={20} />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
              Keamanan &amp; Jejak Audit
            </p>
            <h3 className="mt-0.5 text-lg font-extrabold text-primary">
              Catatan Aktivitas Permanen &amp; Verifikasi Rantai Data
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Setiap baris catatan terhubung berantai untuk memastikan riwayat perubahan tidak pernah dimanipulasi.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {chainState && (
            <div
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold ${
                chainState.valid
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-red-100 text-red-700'
              }`}
            >
              {chainState.valid ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
              {chainState.valid
                ? `Rantai utuh (${chainState.checked} catatan terverifikasi)`
                : `Rantai terputus di catatan #${chainState.broken_at}`}
            </div>
          )}

          <button
            type="button"
            onClick={handleVerifyChain}
            disabled={verifying}
            className="inline-flex items-center gap-2 rounded-xl bg-secondary px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-60"
          >
            <Search size={14} />
            {verifying ? 'Memeriksa...' : 'Periksa Keutuhan Data'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <select
          value={actorRole}
          onChange={(e) => {
            setActorRole(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-accent bg-lightBg px-3 py-2 text-xs font-semibold text-primary focus:border-secondary focus:outline-none"
        >
          <option value="">Semua Peran Pelaku</option>
          {(filterMeta.actor_roles || []).map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role] || role}
            </option>
          ))}
        </select>

        <select
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-accent bg-lightBg px-3 py-2 text-xs font-semibold text-primary focus:border-secondary focus:outline-none"
        >
          <option value="">Semua Jenis Aksi</option>
          {(filterMeta.actions || []).map((act) => (
            <option key={act} value={act}>
              {act}
            </option>
          ))}
        </select>

        <select
          value={targetFilter}
          onChange={(e) => {
            setTargetFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-accent bg-lightBg px-3 py-2 text-xs font-semibold text-primary focus:border-secondary focus:outline-none"
        >
          <option value="">Semua Objek</option>
          {(filterMeta.target_types || []).map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="Dari tanggal"
            className="w-full rounded-xl border border-accent bg-lightBg px-2.5 py-2 text-xs text-primary focus:border-secondary focus:outline-none"
          />
          <span className="text-xs text-slate-400">-</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="Sampai tanggal"
            className="w-full rounded-xl border border-accent bg-lightBg px-2.5 py-2 text-xs text-primary focus:border-secondary focus:outline-none"
          />
        </div>

        <div className="relative">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => {
              setSearchText(e.target.value);
              setPage(1);
            }}
            placeholder="Cari pelaku atau detail..."
            className="w-full rounded-xl border border-accent bg-lightBg py-2 pl-8 pr-3 text-xs text-primary placeholder:text-slate-400 focus:border-secondary focus:outline-none"
          />
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
              Riwayat Hanya-Baca
            </p>
            <h4 className="mt-0.5 text-lg font-bold text-primary">
              Daftar Aktivitas Sistem Terbaru
            </h4>
          </div>
          <span className="rounded-full bg-lightBg border border-accent px-3 py-1 text-xs font-bold text-secondary">
            {total} baris
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] table-fixed text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="w-[8%] px-4 py-3">ID</th>
                <th className="w-[17%] px-4 py-3">Waktu (WIB)</th>
                <th className="w-[17%] px-4 py-3">Pelaku</th>
                <th className="w-[15%] px-4 py-3">Aksi</th>
                <th className="w-[15%] px-4 py-3">Objek</th>
                <th className="w-[14%] px-4 py-3">Detail Perubahan</th>
                <th className="w-[14%] px-4 py-3">Rantai Hash</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-500">
                    Memuat catatan aktivitas...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <div className="flex flex-col items-center gap-2 text-slate-500">
                      <Inbox size={32} className="text-accent" />
                      <p className="text-sm font-bold text-primary">Belum ada catatan yang cocok</p>
                      <p className="text-xs">Ubah filter pencarian untuk melihat riwayat aktivitas lainnya.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                logs.map((row) => {
                  const open = openRowId === row.id;
                  const metaObj = row.meta_data || row.meta || {};
                  return (
                    <tr key={row.id} className="border-t border-slate-100 text-xs align-top hover:bg-lightBg/40">
                      <td className="px-4 py-3.5 font-bold text-primary">#{row.id}</td>
                      <td className="px-4 py-3.5 text-slate-600">{formatWibDateTime(row.created_at)}</td>
                      <td className="px-4 py-3.5">
                        {!row.actor_id ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                            Sistem
                          </span>
                        ) : (
                          <div>
                            <p className="font-bold text-primary truncate">{row.actor_name}</p>
                            <p className="text-[11px] text-slate-500">
                              {ROLE_LABELS[row.actor_role] || row.actor_role}
                            </p>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-block rounded-lg bg-lightBg border border-accent px-2.5 py-0.5 text-[11px] font-bold text-secondary">
                          {row.action}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">
                        {row.target_type ? `${row.target_type}${row.target_id ? ` #${row.target_id}` : ''}` : '-'}
                      </td>
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          onClick={() => setOpenRowId(open ? null : row.id)}
                          className="inline-flex items-center gap-1 rounded-full border border-accent bg-white px-2.5 py-1 text-[11px] font-bold text-secondary hover:bg-lightBg"
                        >
                          {open ? <EyeOff size={12} /> : <Eye size={12} />}
                          {open ? 'Tutup Detail' : 'Lihat Detail'}
                        </button>
                        {open && (
                          <pre className="mt-2 max-h-44 overflow-auto rounded-lg bg-primary p-2.5 text-[10px] leading-relaxed text-white">
                            {JSON.stringify(metaObj, null, 2)}
                          </pre>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-mono text-[10px] text-slate-500 space-y-0.5">
                            <p>sebelum: {shortHash(row.prev_hash)}</p>
                            <p className="text-primary font-semibold">baris: {shortHash(row.hash)}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyHash(row)}
                            title="Salin hash baris"
                            className="rounded-md p-1 text-slate-400 hover:bg-lightBg hover:text-secondary"
                          >
                            {copiedId === row.id ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-[#F8FAF9] px-5 py-3 text-xs text-slate-500">
          <p className="flex items-center gap-1.5">
            <Lock size={12} className="text-secondary" />
            Catatan aktivitas tidak dapat diubah atau dihapus. Informasi sensitif disamarkan otomatis sesuai privasi pengguna.
          </p>

          {lastPage > 1 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-accent bg-white px-3 py-1 font-bold text-primary disabled:opacity-50"
              >
                Sebelumnya
              </button>
              <span className="font-semibold text-primary">
                Hal {page} / {lastPage}
              </span>
              <button
                type="button"
                disabled={page >= lastPage}
                onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
                className="rounded-lg border border-accent bg-white px-3 py-1 font-bold text-primary disabled:opacity-50"
              >
                Berikutnya
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
