import { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, CalendarPlus, Inbox, Info, Lock, Trash2 } from 'lucide-react';
import { createHoliday, deleteHoliday, listHolidays } from '../../api/superAdmin.js';

function formatTanggalWib(ymd) {
  if (!ymd) return '-';
  const clean = String(ymd).slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return clean;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export default function HolidayTab({ onCountChange, onFeedback }) {
  const [holidays, setHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [yearFilter, setYearFilter] = useState('semua');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const loadHolidays = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listHolidays();
      const rows = Array.isArray(res?.holidays) ? res.holidays : [];
      setHolidays(rows);
      if (onCountChange) onCountChange(rows.length);
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal memuat daftar hari libur.' });
    } finally {
      setLoading(false);
    }
  }, [onCountChange, onFeedback]);

  useEffect(() => {
    loadHolidays();
  }, [loadHolidays]);

  const years = useMemo(() => {
    const set = new Set(holidays.map((h) => String(h.date).slice(0, 4)).filter(Boolean));
    return Array.from(set).sort();
  }, [holidays]);

  const visibleHolidays = useMemo(() => {
    if (yearFilter === 'semua') return holidays;
    return holidays.filter((h) => String(h.date).startsWith(yearFilter));
  }, [holidays, yearFilter]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!date) {
      if (onFeedback) onFeedback({ type: 'error', text: 'Pilih tanggal hari libur terlebih dahulu.' });
      return;
    }
    if (name.trim().length < 2) {
      if (onFeedback) onFeedback({ type: 'error', text: 'Nama atau keterangan hari libur wajib diisi.' });
      return;
    }

    setSaving(true);
    try {
      await createHoliday(date, name.trim());
      setDate('');
      setName('');
      if (onFeedback) onFeedback({ type: 'ok', text: 'Hari libur berhasil ditambahkan ke kalender kerja.' });
      await loadHolidays();
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal menambahkan hari libur.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row) => {
    if (deletingId) return;
    setDeletingId(row.id);
    try {
      await deleteHoliday(row.id);
      if (onFeedback) onFeedback({ type: 'ok', text: `Tanggal ${row.date} dihapus dari daftar libur.` });
      await loadHolidays();
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal menghapus hari libur.' });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-accent bg-white px-5 py-4 flex items-start gap-3 shadow-sm">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lightBg text-secondary">
          <Info size={18} />
        </span>
        <div className="text-xs leading-relaxed text-slate-600">
          <p className="text-sm font-bold text-primary">Kalender Hari Kerja untuk Penanganan Sengketa</p>
          <p className="mt-0.5">
            Daftar tanggal ini dipakai menghitung hari kerja (Senin–Jumat WIB di luar hari libur) pada tenggat penyelesaian sengketa 3 hari kerja. Perubahan hanya berlaku untuk kasus baru.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[380px_minmax(0,1fr)] items-start">
        <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-lightBg text-secondary">
              <CalendarPlus size={19} />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                Tambah Tanggal
              </p>
              <h3 className="text-lg font-bold text-primary">Tambah Hari Libur</h3>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="holiday-date" className="text-xs font-bold text-primary">
                Tanggal (WIB)
              </label>
              <span className="text-[11px] font-semibold text-secondary">Format YYYY-MM-DD</span>
            </div>
            <input
              id="holiday-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-accent bg-lightBg px-3.5 py-2.5 text-sm font-semibold text-primary focus:border-secondary focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Tanggal tidak boleh ganda dan mengikuti zona waktu WIB.
            </p>
          </div>

          <div>
            <label htmlFor="holiday-name" className="block text-xs font-bold text-primary mb-1.5">
              Keterangan / Nama Libur
            </label>
            <input
              id="holiday-name"
              type="text"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Hari Raya Natal"
              className="w-full rounded-xl border border-accent bg-lightBg px-3.5 py-2.5 text-sm text-primary placeholder:text-slate-400 focus:border-secondary focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-secondary px-4 py-3 text-sm font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-60"
          >
            {saving ? 'Menyimpan...' : '+ Tambah Tanggal Libur'}
          </button>

          <p className="flex items-start gap-2 rounded-xl border border-slate-100 bg-lightBg p-3 text-[11px] text-slate-600">
            <Lock size={13} className="mt-0.5 shrink-0 text-secondary" />
            <span>Perubahan kalender libur tidak menghitung ulang tenggat sengketa yang sudah berjalan.</span>
          </p>
        </form>

        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                Kalender Nasional · WIB
              </p>
              <h3 className="mt-0.5 text-lg font-bold text-primary">
                Daftar Hari Libur Terdaftar
              </h3>
            </div>

            <div className="flex items-center gap-2">
              {years.length > 0 && (
                <select
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                  className="rounded-xl border border-accent bg-lightBg px-3 py-1.5 text-xs font-bold text-primary focus:border-secondary focus:outline-none"
                >
                  <option value="semua">Semua Tahun</option>
                  {years.map((yr) => (
                    <option key={yr} value={yr}>
                      Tahun {yr}
                    </option>
                  ))}
                </select>
              )}
              <span className="rounded-full border border-accent bg-lightBg px-3 py-1 text-xs font-bold text-secondary">
                {visibleHolidays.length} tanggal
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="w-[30%] px-5 py-3">Tanggal (WIB)</th>
                  <th className="w-[52%] px-5 py-3">Keterangan</th>
                  <th className="w-[18%] px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={3} className="px-5 py-12 text-center text-sm text-slate-500">
                      Memuat daftar hari libur...
                    </td>
                  </tr>
                ) : visibleHolidays.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-5 py-12 text-center">
                      <div className="flex flex-col items-center gap-2 text-slate-500">
                        <Inbox size={32} className="text-accent" />
                        <p className="text-sm font-bold text-primary">Belum ada hari libur terdaftar</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  visibleHolidays.map((row) => (
                    <tr key={row.id} className="border-t border-slate-100 text-xs hover:bg-lightBg/40">
                      <td className="px-5 py-3.5 font-bold text-primary whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <Calendar size={14} className="text-secondary" />
                          <span>{row.date}</span>
                          <span className="font-normal text-slate-400">({formatTanggalWib(row.date)})</span>
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-sm font-medium text-slate-700">{row.name}</td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          disabled={deletingId === row.id}
                          onClick={() => handleDelete(row)}
                          className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-500 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 size={12} /> Hapus
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
