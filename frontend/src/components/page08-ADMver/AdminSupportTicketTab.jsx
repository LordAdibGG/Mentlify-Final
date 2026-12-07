import { useCallback, useEffect, useState } from 'react';
import { Check, Inbox, LifeBuoy, Send } from 'lucide-react';
import { listAdminSupportTickets, replyAdminSupportTicket } from '../../api/booking.js';

export default function AdminSupportTicketTab({ canDecide, onCountChange, onFeedback }) {
  const [statusFilter, setStatusFilter] = useState('terbuka');
  const [tickets, setTickets] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [nextStatus, setNextStatus] = useState('selesai');
  const [busy, setBusy] = useState(false);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const [res, openRes] = await Promise.all([
        listAdminSupportTickets(statusFilter),
        listAdminSupportTickets('terbuka').catch(() => ({ data: [] })),
      ]);
      const rows = Array.isArray(res?.data) ? res.data : [];
      const openRows = Array.isArray(openRes?.data) ? openRes.data : [];
      setTickets(rows);
      if (onCountChange) onCountChange(openRows.length);
      setSelectedId((prev) => {
        if (prev && rows.some((x) => x.id === prev)) return prev;
        return rows[0]?.id ?? null;
      });
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal memuat tiket bantuan.' });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, onCountChange, onFeedback]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const selected = tickets.find((t) => t.id === selectedId) || tickets[0] || null;

  const handleReply = async (e) => {
    e.preventDefault();
    if (!selected || !canDecide || busy) return;
    if (replyText.trim().length < 5) {
      if (onFeedback) onFeedback({ type: 'error', text: 'Balasan admin minimal 5 karakter.' });
      return;
    }
    setBusy(true);
    try {
      await replyAdminSupportTicket(selected.id, replyText.trim(), nextStatus);
      setReplyText('');
      if (onFeedback) onFeedback({ type: 'ok', text: 'Tanggapan tiket berhasil dikirim ke pengguna.' });
      await loadTickets();
    } catch (err) {
      if (onFeedback) onFeedback({ type: 'error', text: err?.message || 'Gagal mengirim tanggapan.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3.5">
        {[
          { key: 'terbuka', label: 'Terbuka' },
          { key: 'ditangani', label: 'Ditangani' },
          { key: 'selesai', label: 'Selesai' },
          { key: 'semua', label: 'Semua' },
        ].map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setStatusFilter(f.key)}
            className={`rounded-xl px-4 py-1.5 text-xs font-bold transition ${
              statusFilter === f.key
                ? 'bg-secondary text-white shadow-sm'
                : 'border border-accent bg-white text-secondary hover:bg-lightBg'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[360px_minmax(0,1fr)] items-start">
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">Eskalasi Bantuan</p>
              <h3 className="mt-0.5 text-lg font-bold text-primary">Daftar Tiket Masuk</h3>
            </div>
            <span className="rounded-full border border-accent bg-lightBg px-2.5 py-1 text-xs font-bold text-secondary">
              {tickets.length} tiket
            </span>
          </div>

          <div className="max-h-[640px] overflow-y-auto">
            {loading ? (
              <p className="p-6 text-center text-xs text-slate-500">Memuat tiket bantuan...</p>
            ) : tickets.length === 0 ? (
              <div className="flex flex-col items-center gap-2 p-10 text-center text-slate-500">
                <Inbox size={32} className="text-accent" />
                <p className="text-sm font-bold text-primary">Tidak ada tiket pada filter ini</p>
              </div>
            ) : (
              <ul>
                {tickets.map((t) => {
                  const active = selected?.id === t.id;
                  return (
                    <li key={t.id} className="border-b border-slate-100">
                      <button
                        type="button"
                        onClick={() => setSelectedId(t.id)}
                        className={`w-full border-l-4 px-4 py-3.5 text-left transition ${
                          active ? 'border-secondary bg-lightBg' : 'border-transparent hover:bg-lightBg/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-secondary">#TKT-{t.id}</span>
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            {t.status}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm font-bold text-primary">{t.subject}</p>
                        <p className="text-xs text-slate-500">
                          {t.user_name} ({t.user_role})
                        </p>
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
            <div className="flex min-h-[400px] flex-col items-center justify-center gap-2 text-center text-slate-500">
              <LifeBuoy size={36} className="text-accent" />
              <p className="text-sm font-bold text-primary">Pilih tiket di sebelah kiri</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="border-b border-slate-100 pb-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                  Tiket Bantuan #TKT-{selected.id}
                </p>
                <h3 className="mt-1 text-xl font-bold text-primary">{selected.subject}</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Pengirim: <strong>{selected.user_name}</strong> ({selected.user_email} · {selected.user_role})
                </p>
              </div>

              <div className="rounded-xl border border-accent/60 bg-lightBg p-4 text-xs">
                <p className="font-bold uppercase text-secondary mb-2">Transkrip Percakapan Awal</p>
                <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-primary">
                  {selected.transcript}
                </pre>
              </div>

              {selected.admin_reply && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs">
                  <p className="flex items-center gap-1.5 font-bold uppercase text-emerald-800">
                    <Check size={14} /> Tanggapan Terakhir
                  </p>
                  <p className="mt-1 text-sm text-primary">{selected.admin_reply}</p>
                </div>
              )}

              {canDecide && (
                <form onSubmit={handleReply} className="space-y-3 border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="admin-ticket-reply" className="text-xs font-bold text-primary">
                      Tulis Tanggapan ke Pengguna
                    </label>
                    <select
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value)}
                      className="rounded-xl border border-accent bg-lightBg px-3 py-1.5 text-xs font-bold text-primary"
                    >
                      <option value="ditangani">Tandai Sedang Ditangani</option>
                      <option value="selesai">Tandai Selesai</option>
                    </select>
                  </div>

                  <textarea
                    id="admin-ticket-reply"
                    rows={3}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Tuliskan penjelasan atau solusi untuk pengguna..."
                    className="w-full rounded-xl border border-accent bg-lightBg p-3 text-xs text-primary focus:border-secondary focus:outline-none"
                  />

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-2 rounded-xl bg-secondary px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-60"
                    >
                      <Send size={13} /> {busy ? 'Mengirim...' : 'Kirim Tanggapan'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
