import { useCallback, useEffect, useState } from 'react';
import { Target } from 'lucide-react';
import SessionCardList from '../components/Page04-JadwalSesi/SessionCardList.jsx';
import KetersediaanJadwal from '../components/Page04-JadwalSesi/KetersediaanJadwal.jsx';
import JadwalLuangMentee from '../components/Page04-JadwalSesi/JadwalLuangMentee.jsx';
import BlokirTanggalMentor from '../components/Page04-JadwalSesi/BlokirTanggalMentor.jsx';
import RuangInteraksi from '../components/Page04-JadwalSesi/RuangInteraksi.jsx';
import AjuBandingPage from '../components/Page04-JadwalSesi/AjuBandingPage.jsx';
import ModalJadwal from '../components/Page04-JadwalSesi/ModalJadwal.jsx';
import { useDb } from '../store/db.js';
import { tokenStore } from '../api/client.js';
import { listBookings, mapApiBookingToSession } from '../api/booking.js';

export default function JadwalSesiPage({ userRole = 'mentee' }) {
    const role = userRole === 'mentor' ? 'mentor' : 'mentee';
    const isBackend = Boolean(tokenStore.get());
    const database = useDb();
    const [activeView, setActiveView] = useState('daftar-jadwal');
    const [ruangInteraksiView, setRuangInteraksiView] = useState('ruang-tunggu');
    const [modalAktif, setModalAktif] = useState(null);
    const [disputeContext, setDisputeContext] = useState(null);
    const [chatBookingContext, setChatBookingContext] = useState(null);
    const [meetLink, setMeetLink] = useState('');
    const [toast, setToast] = useState('');
    const [serverBookings, setServerBookings] = useState(isBackend ? [] : null);

    const refreshBookings = useCallback(async () => {
        if (!tokenStore.get()) return;
        try {
            const res = await listBookings(role);
            const raw = Array.isArray(res?.data) ? res.data : [];
            setServerBookings(raw.map(mapApiBookingToSession));
        } catch {
        }
    }, [role]);

    useEffect(() => {
        if (!isBackend) {
            setServerBookings(null);
            return undefined;
        }
        refreshBookings();
        const timer = setInterval(refreshBookings, 10000);
        return () => clearInterval(timer);
    }, [isBackend, refreshBookings]);

    useEffect(() => {
        if (!toast) return undefined;
        const t = setTimeout(() => setToast(''), 3200);
        return () => clearTimeout(t);
    }, [toast]);

    const activePool = isBackend ? serverBookings || [] : database.sessions;
    const sesiModal = modalAktif ? activePool.find((x) => x.id === modalAktif.sessionId) : null;

    const bukaModal = (jenis, sessionId) => {
        if (jenis === 'banding') {
            const booking = activePool.find((x) => x.id === sessionId) || null;
            setDisputeContext({ disputeId: booking?.disputeId ?? null, booking });
            setActiveView('aju-banding');
            return;
        }
        setModalAktif({ jenis, sessionId });
    };
    const tutupModal = () => setModalAktif(null);

    const handleOpenDispute = (disputeId, bookingId) => {
        const booking = activePool.find((x) => x.id === bookingId) || null;
        setDisputeContext({ disputeId: disputeId ?? booking?.disputeId ?? null, booking });
        setActiveView('aju-banding');
    };

    const handleNavigateRuangInteraksi = (targetView, link, bookingObj = null) => {
        setRuangInteraksiView(targetView);
        setMeetLink(link || '');
        setChatBookingContext(bookingObj);
        setActiveView('ruang-interaksi');
    };

    return (
        <div className="min-h-screen bg-lightBg flex flex-col relative font-sans">
            <div className="flex-1 w-full">
                {activeView === 'daftar-jadwal' && (
                    <SessionCardList
                        role={role}
                        serverSessions={serverBookings}
                        onRefresh={refreshBookings}
                        onOpenModal={bukaModal}
                        onOpenDispute={handleOpenDispute}
                        onOpenKetersediaan={() => setActiveView('ketersediaan')}
                        onOpenBlokirTanggal={() => setActiveView('blokir-tanggal')}
                        onNavigateRuangInteraksi={handleNavigateRuangInteraksi}
                        onToast={setToast}
                    />
                )}
                {activeView === 'ketersediaan' && (
                    role === 'mentor'
                        ? <KetersediaanJadwal onBack={() => setActiveView('daftar-jadwal')} />
                        : <JadwalLuangMentee onBack={() => setActiveView('daftar-jadwal')} />
                )}
                {role === 'mentor' && activeView === 'blokir-tanggal' && (
                    <BlokirTanggalMentor
                        serverSessions={serverBookings || []}
                        onBack={() => setActiveView('daftar-jadwal')}
                        onOpenBookedList={() => setActiveView('daftar-jadwal')}
                    />
                )}
                {activeView === 'ruang-interaksi' && (
                    <RuangInteraksi
                        role={role}
                        initialBooking={chatBookingContext}
                        serverSessions={activePool}
                        onOpenModal={bukaModal}
                        onOpenAjuBanding={(bookingObj = null) => {
                            const target = bookingObj || chatBookingContext;
                            setDisputeContext(target ? { disputeId: target.disputeId ?? null, booking: target } : null);
                            setActiveView('aju-banding');
                        }}
                        initialView={ruangInteraksiView}
                        meetLink={meetLink}
                        onBackToJadwal={() => setActiveView('daftar-jadwal')}
                    />
                )}
                {activeView === 'aju-banding' && (
                    <AjuBandingPage
                        disputeId={disputeContext?.disputeId ?? null}
                        booking={disputeContext?.booking ?? null}
                        onRefresh={refreshBookings}
                        onBack={() => setActiveView('daftar-jadwal')}
                        onBackToJadwal={() => setActiveView('daftar-jadwal')}
                    />
                )}
            </div>

            {modalAktif && sesiModal && (
                <ModalJadwal
                    modalAktif={modalAktif.jenis}
                    session={sesiModal}
                    role={role}
                    onClose={tutupModal}
                    onRefresh={refreshBookings}
                    onDone={setToast}
                />
            )}

            {toast && (
                <div
                    role="status"
                    className="fixed bottom-4 left-1/2 z-[60] flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-full border border-accent/70 bg-white px-4 py-2 text-xs font-semibold text-primary shadow-md"
                >
                    <Target size={14} className="shrink-0 text-secondary" />
                    {toast}
                </div>
            )}
        </div>
    );
}
