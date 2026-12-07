import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    // Error boundary prevents blank screen on unexpected render failures
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-lightBg flex items-center justify-center p-6 font-sans text-primary">
          <div className="w-full max-w-md rounded-3xl border border-accent bg-white p-8 text-center shadow-lg">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-secondary">Terjadi Kendala</p>
            <h1 className="mt-2 text-2xl font-extrabold text-primary">Halaman gagal ditampilkan</h1>
            <p className="mt-2 text-sm text-slate-600">
              Terjadi kesalahan tak terduga pada tampilan aplikasi. Muat ulang halaman untuk melanjutkan.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center justify-center rounded-full bg-secondary px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-110"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
