import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  LifeBuoy,
  MessageCircleQuestion,
  Send,
  Ticket,
  X,
} from 'lucide-react';
import {
  askHelpAssistant,
  createSupportTicket,
  getHelpAssistantHistory,
  listMySupportTickets,
} from '../../api/booking.js';
import { tokenStore } from '../../api/client.js';

const QUICK_TOPICS = [
  'Cara top-up koin & masa berlaku promo',
  'Aturan pembatalan & refund booking',
  'Cara check-in sesi dan input kode OTP',
  'Cara mengajukan sengketa atau payout',
];

const INITIAL_BOT_MESSAGE = {
  id: 'welcome',
  sender: 'bot',
  text: 'Halo! Saya Asisten Panduan Mentlify. Tanyakan cara daftar, top-up koin, booking, OTP sesi, sengketa, atau pencairan dana Mentor.',
};

export default function HelpAssistantWidget({ enabled = false }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState('chat');
  const [messages, setMessages] = useState([INITIAL_BOT_MESSAGE]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);

  const [subject, setSubject] = useState('');
  const [tickets, setTickets] = useState([]);
  const [submittingTicket, setSubmittingTicket] = useState(false);
  const [notice, setNotice] = useState({ type: '', text: '' });

  const endRef = useRef(null);
  const historyLoadedRef = useRef(false);

  useEffect(() => {
    if (!enabled) {
      historyLoadedRef.current = false;
      setMessages([INITIAL_BOT_MESSAGE]);
      setTickets([]);
      setOpen(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !open || historyLoadedRef.current || !tokenStore.get()) return;
    let active = true;
    historyLoadedRef.current = true;
    getHelpAssistantHistory()
      .then((res) => {
        if (!active) return;
        const rows = Array.isArray(res?.messages) ? res.messages : [];
        if (rows.length > 0) {
          setMessages([
            INITIAL_BOT_MESSAGE,
            ...rows.map((m) => ({
              id: `db-${m.id}`,
              sender: m.sender === 'user' ? 'user' : 'bot',
              text: m.body,
              topic: m.topic || null,
              canEscalate: Boolean(m.can_escalate),
            })),
          ]);
        }
      })
      .catch(() => {
        historyLoadedRef.current = false;
      });
    return () => {
      active = false;
    };
  }, [enabled, open]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, open]);

  if (!enabled) return null;

  const loadTickets = async () => {
    try {
      const res = await listMySupportTickets();
      setTickets(Array.isArray(res?.tickets) ? res.tickets : []);
    } catch {
    }
  };

  const handleAsk = async (textInput) => {
    const q = (textInput ?? question).trim();
    if (q.length < 2 || asking) return;
    if (!textInput) setQuestion('');

    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, sender: 'user', text: q }]);
    setAsking(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await askHelpAssistant(q);
      setMessages((prev) => [
        ...prev,
        {
          id: res?.bot_message_id ? `db-${res.bot_message_id}` : `b-${Date.now()}`,
          sender: 'bot',
          text: res?.answer || 'Silakan hubungi Trust & Safety Admin melalui Tiket Bantuan.',
          topic: res?.topic || null,
          canEscalate: Boolean(res?.can_escalate),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `b-err-${Date.now()}`,
          sender: 'bot',
          text: err?.message || 'Asisten sedang tidak tersedia. Kamu bisa langsung membuat Tiket Bantuan.',
          canEscalate: true,
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const handleEscalate = async (e) => {
    e.preventDefault();
    if (submittingTicket) return;
    const cleanSubject = subject.trim();
    if (cleanSubject.length < 4) {
      setNotice({ type: 'error', text: 'Tuliskan ringkasan kendala minimal 4 karakter.' });
      return;
    }

    const transcript = messages
      .map((m) => `${m.sender === 'user' ? 'Pengguna' : 'Asisten'}: ${m.text}`)
      .join('\n\n');

    setSubmittingTicket(true);
    setNotice({ type: '', text: '' });
    try {
      await createSupportTicket(cleanSubject, transcript);
      setSubject('');
      setNotice({ type: 'ok', text: 'Tiket bantuan dikirim. Trust & Safety Admin akan menanggapi segera.' });
      await loadTickets();
      setView('tickets');
    } catch (err) {
      setNotice({ type: 'error', text: err?.message || 'Gagal mengirim tiket bantuan.' });
    } finally {
      setSubmittingTicket(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-40 font-sans">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Buka Bantuan Mentlify"
          className="inline-flex items-center gap-2 rounded-full bg-secondary px-4 py-3 text-xs font-bold text-white shadow-lg transition hover:brightness-110"
        >
          <MessageCircleQuestion size={18} />
          <span>Pusat Bantuan</span>
        </button>
      ) : (
        <section
          aria-label="Asisten Bantuan Mentlify"
          className="flex h-[520px] w-[355px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-accent bg-white shadow-2xl"
        >
          <header className="flex items-center justify-between bg-primary px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <LifeBuoy size={18} className="text-accent" />
              <div>
                <p className="text-sm font-bold leading-tight">Asisten Panduan Mentlify</p>
                <p className="text-[11px] text-white/75">Panduan umum &amp; eskalasi tiket Admin</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Tutup Bantuan"
              className="rounded-full p-1 text-white/80 hover:bg-white/10"
            >
              <X size={16} />
            </button>
          </header>

          <div className="flex border-b border-slate-100 bg-lightBg px-3 py-2 gap-1.5">
            {[
              { key: 'chat', label: 'Tanya Panduan' },
              { key: 'escalate', label: 'Kirim Tiket' },
              { key: 'tickets', label: 'Tiket Saya' },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setView(t.key);
                  setNotice({ type: '', text: '' });
                  if (t.key === 'tickets') loadTickets();
                }}
                className={`flex-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                  view === t.key
                    ? 'bg-secondary text-white'
                    : 'bg-white text-primary border border-accent/60 hover:bg-accent/15'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {notice.text && (
            <div
              className={`px-3.5 py-2 text-[11px] font-semibold ${
                notice.type === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'
              }`}
            >
              {notice.text}
            </div>
          )}

          {view === 'chat' && (
            <>
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#F8FAF9]">
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_TOPICS.map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => handleAsk(topic)}
                      className="rounded-full border border-accent bg-white px-2.5 py-1 text-[10px] font-bold text-secondary hover:bg-lightBg"
                    >
                      {topic}
                    </button>
                  ))}
                </div>

                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        m.sender === 'user'
                          ? 'bg-secondary text-white rounded-br-none'
                          : 'bg-white border border-slate-200 text-primary rounded-bl-none'
                      }`}
                    >
                      {m.text}
                    </div>
                    {m.canEscalate && (
                      <button
                        type="button"
                        onClick={() => setView('escalate')}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-secondary hover:underline"
                      >
                        <Ticket size={11} /> Jawaban belum cukup? Eskalasi ke Admin
                      </button>
                    )}
                  </div>
                ))}
                <div ref={endRef} />
              </div>

              <div className="border-t border-slate-100 p-2.5 flex items-center gap-2 bg-white">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAsk()}
                  placeholder="Tulis pertanyaan panduan..."
                  className="flex-1 rounded-full border border-accent bg-lightBg px-3.5 py-2 text-xs text-primary focus:border-secondary focus:outline-none"
                />
                <button
                  type="button"
                  disabled={asking || question.trim().length < 2}
                  onClick={() => handleAsk()}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-white hover:brightness-110 disabled:opacity-50"
                >
                  <Send size={14} />
                </button>
              </div>
            </>
          )}

          {view === 'escalate' && (
            <form onSubmit={handleEscalate} className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8FAF9]">
              <p className="text-xs text-slate-600">
                Tiket akan menyertakan riwayat percakapan di atas dan langsung diteruskan ke Trust & Safety Admin untuk ditindaklanjuti.
              </p>

              <div>
                <label htmlFor="ticket-subject" className="block text-xs font-bold text-primary mb-1">
                  Judul / Ringkasan Kendala
                </label>
                <input
                  id="ticket-subject"
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Contoh: Kendala konfirmasi atau butuh pemeriksaan manual"
                  className="w-full rounded-xl border border-accent bg-white px-3 py-2 text-xs text-primary focus:border-secondary focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3 text-[11px] text-slate-500">
                <p className="font-bold text-primary mb-1">Ringkasan transkrip ({messages.length} pesan):</p>
                <p className="line-clamp-4 whitespace-pre-line">
                  {messages.map((m) => `${m.sender === 'user' ? 'Anda' : 'Asisten'}: ${m.text}`).join('\n')}
                </p>
              </div>

              <button
                type="submit"
                disabled={submittingTicket}
                className="w-full rounded-xl bg-secondary px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-60"
              >
                {submittingTicket ? 'Mengirim Tiket...' : 'Kirim Tiket Bantuan ke Admin'}
              </button>
            </form>
          )}

          {view === 'tickets' && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[#F8FAF9]">
              {tickets.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  Belum ada tiket bantuan yang dikirim.
                </p>
              ) : (
                tickets.map((tk) => (
                  <div key={tk.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-primary truncate">#{tk.id} · {tk.subject}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          tk.status === 'selesai'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {tk.status}
                      </span>
                    </div>
                    {tk.admin_reply ? (
                      <div className="rounded-lg bg-lightBg p-2.5 text-primary flex items-start gap-1.5">
                        <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-secondary" />
                        <span>{tk.admin_reply}</span>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400">Menunggu tanggapan Trust &amp; Safety Admin.</p>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
