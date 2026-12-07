import { Link } from 'react-router-dom';

export default function NotFoundPage({ home = '/' }) {
  return (
    <main className="min-h-[75vh] bg-lightBg flex items-center justify-center px-6 py-12 font-sans text-primary">
      <div className="w-full max-w-md rounded-3xl border border-accent bg-white p-8 text-center shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-secondary">404</p>
        <h1 className="mt-2 text-3xl font-extrabold text-primary">Halaman Tidak Ditemukan</h1>
        <p className="mt-2 text-sm text-slate-600">
          Alamat yang kamu buka tidak tersedia atau sudah dipindahkan.
        </p>
        <Link
          to={home}
          className="mt-6 inline-flex items-center justify-center rounded-full bg-secondary px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-110"
        >
          Kembali ke Beranda
        </Link>
      </div>
    </main>
  );
}
