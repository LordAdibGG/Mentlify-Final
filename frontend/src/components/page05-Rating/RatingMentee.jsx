import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    db,
    useDb,
    useNow,
    sesiSelesaiBelumDiulas,
    tanggalPanjang,
    sisaWaktuTeks,
    XP_ULASAN,
} from "../../store/db.js";
import { useSession } from "../../api/session.js";
import { tokenStore } from "../../api/client.js";
import {
    listBookings,
    listMyMenteeReviews,
    mapApiBookingToSession,
    reviewBooking,
} from "../../api/booking.js";
import {
    ArrowUpRight,
    CheckCircle2,
    Clock,
    Lock,
    Sparkles,
    Star,
} from "lucide-react";

const RATING_LABELS = {
    1: "Kurang",
    2: "Cukup",
    3: "Baik",
    4: "Sangat baik",
    5: "Luar biasa",
};

const BATAS_ULASAN_MS = 7 * 24 * 60 * 60 * 1000;

const inisial = (nama = "") =>
    nama.split(" ").filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase();

const batasUlasan = (sesi) => (sesi.completedAt ?? sesi.closedAt ?? sesi.startAt + sesi.durationMin * 60 * 1000) + BATAS_ULASAN_MS;

function Avatar({ initials, size = "w-10 h-10", textSize = "text-sm" }) {
    return (
        <div
            className={`${size} ${textSize} rounded-full border-2 border-accent bg-primary text-white font-bold flex items-center justify-center shrink-0`}
        >
            {initials}
        </div>
    );
}

function MiniStars({ value }) {
    return (
        <span className="inline-flex items-center gap-0.5" aria-label={`${value} dari 5 bintang`}>
            {[1, 2, 3, 4, 5].map((n) => (
                <Star
                    key={n}
                    size={14}
                    className={
                        n <= value ? "fill-amber-400 text-amber-400" : "text-slate-300"
                    }
                />
            ))}
        </span>
    );
}

function RatingForm({ sesi, now, rating, setRating, review, setReview, submitted, onSubmit }) {
    const [hover, setHover] = useState(0);
    const shown = submitted ? rating : hover || rating;

    return (
        <section className="bg-white rounded-2xl border border-accent/70 p-6 shadow-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 text-amber-800 px-3 py-1 text-xs font-semibold">
                <Clock size={14} />
                Batas pengisian: sisa {sisaWaktuTeks(batasUlasan(sesi), now) || "0 menit"} (7 hari sejak sesi selesai)
            </span>

            <h2 className="mt-4 text-2xl font-extrabold text-primary leading-snug">
                Bagaimana pengalaman belajarmu?
            </h2>

            <div className="mt-4 bg-lightBg rounded-xl p-4 flex items-center gap-3">
                <Avatar initials={inisial(sesi.mentorNama)} size="w-12 h-12" />
                <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-bold text-secondary tracking-wider uppercase">
                        Mentor Sesi
                    </p>
                    <p className="text-base font-bold text-slate-800">{sesi.mentorNama}</p>
                    <p className="text-xs text-slate-500 truncate">{sesi.topik} · {tanggalPanjang(sesi.startAt)}</p>
                </div>
                <span className="rounded-full bg-white text-secondary px-3 py-1 text-xs font-semibold flex items-center gap-1">
                    <CheckCircle2 size={14} />
                    Selesai
                </span>
            </div>

            <div className="mt-5 flex flex-col items-center">
                <div
                    className="flex items-center gap-1.5"
                    role="radiogroup"
                    aria-label="Pilih rating bintang"
                    onMouseLeave={() => setHover(0)}
                >
                    {[1, 2, 3, 4, 5].map((n) => (
                        <button
                            key={n}
                            type="button"
                            role="radio"
                            aria-checked={rating === n}
                            aria-label={`${n} bintang`}
                            disabled={submitted}
                            onClick={() => setRating(n)}
                            onMouseEnter={() => !submitted && setHover(n)}
                            className={`p-0.5 transition-transform ${submitted ? "cursor-not-allowed" : "hover:scale-110"
                                }`}
                        >
                            <Star
                                size={40}
                                className={
                                    n <= shown
                                        ? "fill-amber-400 text-amber-400"
                                        : "text-slate-300"
                                }
                            />
                        </button>
                    ))}
                </div>
                <p className="mt-2 text-sm font-semibold text-slate-500">
                    {rating > 0
                        ? `${rating} dari 5 · ${RATING_LABELS[rating]}`
                        : "Pilih jumlah bintang"}
                </p>
            </div>

            <div className="mt-5">
                <label htmlFor="ulasan" className="text-sm font-bold text-primary">
                    Ulasan tertulis{" "}
                    <span className="font-normal text-slate-500">Opsional</span>
                </label>
                <textarea
                    id="ulasan"
                    rows={3}
                    maxLength={500}
                    value={review}
                    readOnly={submitted}
                    onChange={(e) => setReview(e.target.value)}
                    placeholder="Bagikan pengalaman belajarmu..."
                    className={`mt-2 bg-[#F8FAF9] border border-accent/50 rounded-xl p-3 focus:border-secondary outline-none w-full resize-none text-sm text-slate-700 placeholder:text-slate-400 ${submitted ? "cursor-not-allowed text-slate-500" : ""
                        }`}
                />
                <p className="mt-1 text-right text-xs text-slate-400">{review.length}/500 karakter</p>
            </div>

            <div className="mt-3 bg-lightBg rounded-xl p-3 flex items-start gap-2.5 text-sm text-secondary">
                <Lock size={16} className="mt-0.5 shrink-0" />
                <p>
                    Rating hanya dapat diberikan satu kali dan{" "}
                    <span className="font-bold">tidak dapat diedit</span> setelah dikirim.
                </p>
            </div>

            {submitted ? (
                <button
                    type="button"
                    disabled
                    className="mt-4 w-full rounded-full bg-slate-200 text-slate-400 font-bold px-4 py-3 text-sm flex items-center justify-center gap-2 cursor-not-allowed select-none"
                >
                    Rating Berhasil Dikirim
                    <CheckCircle2 size={16} />
                </button>
            ) : (
                <button
                    type="button"
                    disabled={rating === 0}
                    onClick={onSubmit}
                    className={
                        rating === 0
                            ? "mt-4 w-full rounded-full bg-slate-200 text-slate-400 font-bold px-4 py-3 text-sm flex items-center justify-center gap-2 cursor-not-allowed select-none"
                            : "mt-4 w-full rounded-full bg-secondary hover:brightness-110 text-white font-bold px-4 py-3 text-sm flex items-center justify-center gap-2 transition-all duration-200 shadow-md"
                    }
                >
                    Kirim Rating &amp; Ulasan
                    <ArrowUpRight size={16} />
                </button>
            )}
        </section>
    );
}

function EmptyRatingCard() {
    const navigate = useNavigate();

    return (
        <section className="rounded-2xl border border-dashed border-accent bg-gradient-to-br from-white to-lightBg p-6 flex flex-col items-center justify-center text-center min-h-[420px]">
            <div className="w-16 h-16 rounded-2xl bg-secondary text-white flex items-center justify-center shadow-md">
                <Sparkles size={28} />
            </div>
            <p className="mt-5 text-xs font-bold text-secondary tracking-widest uppercase">
                Belum ada sesi selesai
            </p>
            <h2 className="mt-2 text-2xl font-extrabold text-primary leading-snug max-w-xs">
                Tidak ada mentor yang harus kamu rating
            </h2>
            <p className="mt-3 text-sm text-slate-500 max-w-xs">
                Selesaikan sesi bimbingan terlebih dahulu agar formulir penilaian mentor
                muncul di halaman ini.
            </p>
            <button
                type="button"
                onClick={() => navigate('/mentee/jadwal-sesi')}
                className="mt-5 rounded-full bg-secondary hover:brightness-110 text-white font-bold px-5 py-2.5 text-sm flex items-center justify-center gap-2 transition-all duration-200 shadow-md"
            >
                Ajukan Bimbingan Sekarang!
                <ArrowUpRight size={16} />
            </button>
        </section>
    );
}

function ReviewHistory({ items }) {
    return (
        <section className="bg-white rounded-2xl border border-accent/70 p-6 shadow-sm">
            <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-4">
                <h2 className="text-xl font-extrabold text-primary">Riwayat Ulasan</h2>
                <span className="text-sm text-slate-500">
                    {items.length > 0 ? `${items.length} ulasan yang pernah kamu kirim` : "Ulasan yang pernah kamu kirim"}
                </span>
            </div>

            {items.length === 0 ? (
                <p className="mt-6 text-center text-sm text-slate-500">
                    Belum ada ulasan. Ulasan yang kamu kirim akan muncul di sini.
                </p>
            ) : (
                <ul className="mt-4 space-y-3">
                    {items.map((item) => (
                        <li key={item.id} className="rounded-xl border border-slate-100 bg-white p-4">
                            <div className="flex items-center gap-3">
                                <Avatar initials={inisial(item.mentorNama)} />
                                <div>
                                    <p className="text-sm font-bold text-slate-800">{item.mentorNama}</p>
                                    <div className="flex items-center gap-2 text-xs text-slate-500">
                                        <MiniStars value={item.rating} />
                                        <span>{tanggalPanjang(item.createdAt)}</span>
                                    </div>
                                </div>
                            </div>
                            {item.text ? (
                                <p className="mt-3 text-sm text-slate-700">{item.text}</p>
                            ) : (
                                <p className="mt-3 text-sm italic text-slate-400">Tanpa ulasan tertulis</p>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

export default function RatingMentee() {
    const database = useDb();
    const session = useSession();
    const hasToken = !!tokenStore.get() && !session?.demo;
    const now = useNow(60000);
    const [pilihId, setPilihId] = useState(null);
    const [rating, setRating] = useState(0);
    const [review, setReview] = useState("");
    const [notice, setNotice] = useState("");
    const [errorMsg, setErrorMsg] = useState("");
    const [loadingBackend, setLoadingBackend] = useState(hasToken);
    const [submitting, setSubmitting] = useState(false);
    const [backendMenunggu, setBackendMenunggu] = useState([]);
    const [backendRiwayat, setBackendRiwayat] = useState([]);

    const loadBackend = useCallback(async () => {
        if (!hasToken) return;
        try {
            const [bookingsRes, reviewsRes] = await Promise.all([
                listBookings("mentee", "selesai"),
                listMyMenteeReviews(),
            ]);
            const rows = Array.isArray(bookingsRes?.data) ? bookingsRes.data : [];
            const mappedPending = rows
                .map(mapApiBookingToSession)
                .filter((x) => !x.hasReview && batasUlasan(x) > Date.now());
            const reviewRows = Array.isArray(reviewsRes?.data) ? reviewsRes.data : [];
            const mappedHistory = reviewRows.map((r) => ({
                id: r.id,
                mentorNama: r.mentor?.name || "Mentor",
                rating: Number(r.rating || 0),
                createdAt: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
                text: r.comment || "",
            }));
            setBackendMenunggu(mappedPending);
            setBackendRiwayat(mappedHistory);
        } catch (err) {
            setErrorMsg(err?.message || "Gagal memuat data ulasan dari server.");
        } finally {
            setLoadingBackend(false);
        }
    }, [hasToken]);

    useEffect(() => {
        if (hasToken) loadBackend();
    }, [hasToken, loadBackend]);

    const menunggu = hasToken
        ? backendMenunggu.filter((x) => batasUlasan(x) > now)
        : sesiSelesaiBelumDiulas(database).filter((x) => batasUlasan(x) > now);
    const sesi = menunggu.find((x) => x.id === pilihId) || menunggu[0] || null;

    const riwayat = hasToken
        ? backendRiwayat
        : database.reviews
            .filter((r) => r.direction === "mentee->mentor")
            .sort((a, b) => b.createdAt - a.createdAt);

    const handleSubmit = async () => {
        if (rating === 0 || !sesi || submitting) return;
        setErrorMsg("");

        if (hasToken) {
            setSubmitting(true);
            try {
                await reviewBooking(sesi.id, rating, review.trim() || null);
                setRating(0);
                setReview("");
                setPilihId(null);
                setNotice(`Rating & ulasan untuk ${sesi.mentorNama} terkirim.`);
                await loadBackend();
            } catch (err) {
                setErrorMsg(err?.message || "Gagal mengirim rating.");
            } finally {
                setSubmitting(false);
            }
            return;
        }

        db.addReview({ sessionId: sesi.id, rating, text: review });
        setRating(0);
        setReview("");
        setPilihId(null);
        setNotice(`Rating & ulasan untuk ${sesi.mentorNama} terkirim. +${XP_ULASAN} XP.`);
    };

    if (hasToken && loadingBackend) {
        return (
            <div className="w-full max-w-6xl mx-auto rounded-2xl border border-accent/70 bg-white p-8 text-center text-sm font-medium text-slate-500">
                Memuat daftar sesi dan riwayat ulasan...
            </div>
        );
    }

    return (
        <div className="w-full max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            <div className="space-y-3">
                {errorMsg && (
                    <div
                        role="alert"
                        className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700"
                    >
                        {errorMsg}
                    </div>
                )}
                {notice && (
                    <div
                        role="status"
                        className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 flex items-center gap-2"
                    >
                        <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
                        {notice}
                    </div>
                )}

                {sesi ? (
                    <>
                        {menunggu.length > 1 && (
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                    Pilih sesi:
                                </span>
                                {menunggu.map((m) => (
                                    <button
                                        key={m.id}
                                        type="button"
                                        onClick={() => {
                                            setPilihId(m.id);
                                            setNotice("");
                                        }}
                                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${m.id === sesi.id
                                            ? "border-secondary bg-secondary text-white"
                                            : "border-secondary/40 bg-white text-secondary hover:bg-secondary/10"
                                            }`}
                                    >
                                        {m.mentorNama} · {m.topik}
                                    </button>
                                ))}
                            </div>
                        )}
                        <RatingForm
                            key={sesi.id}
                            sesi={sesi}
                            now={now}
                            rating={rating}
                            setRating={setRating}
                            review={review}
                            setReview={setReview}
                            submitted={false}
                            onSubmit={handleSubmit}
                        />
                    </>
                ) : (
                    <EmptyRatingCard />
                )}
            </div>
            <ReviewHistory items={riwayat} />
        </div>
    );
}
