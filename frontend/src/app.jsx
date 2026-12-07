import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, useLocation, useNavigate, Navigate } from 'react-router-dom';
import Navbar from './components/layouts/Navbar.jsx';
import AuthForm from './components/page01-login/AuthForm.jsx';
import HelpAssistantWidget from './components/layouts/HelpAssistantWidget.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import { roleHome, logout as apiLogout, useSession, clearSession, setSessionRole, refreshSessionProfile, adminCan, adminHome, ALLOW_DEMO_FALLBACK } from './api/session.js';
import { tokenStore } from './api/client.js';
import { getDb, mentorTerverifikasi } from './store/db.js';

const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'));
const ProfilePage = lazy(() => import('./pages/ProfilePage.jsx'));
const AdminVerificationPage = lazy(() => import('./components/page08-ADMver/adminverificationpage.jsx'));
const AdminDisputePage = lazy(() => import('./pages/AdminDisputePage.jsx'));
const AdminFinancePage = lazy(() => import('./pages/AdminFinancePage.jsx'));
const SuperAdminPage = lazy(() => import('./pages/SuperAdminPage.jsx'));
const CariMentorPage = lazy(() => import('./components/page03-CariMentor/CariMentorPage.jsx'));
const JadwalSesiPage = lazy(() => import('./pages/JadwalSesiPage.jsx'));
const RatingPage = lazy(() => import('./pages/RatingPage.jsx'));
const DompetPage = lazy(() => import('./pages/DompetPage.jsx'));
const BankSoalPage = lazy(() => import('./pages/BankSoalPage.jsx'));
const VerifikasiMentorPage = lazy(() => import('./pages/VerifikasiMentorPage.jsx'));

function PageFallback() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-8 text-sm font-semibold text-slate-500">
      Memuat halaman...
    </div>
  );
}

function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const session = useSession();
  const { pathname } = location;
  const isDemoMode = Boolean(ALLOW_DEMO_FALLBACK && session?.demo);
  const bolehMentor = !!session && (
    session.mentorOk ||
    session.verificationStatus === 'disetujui' ||
    (isDemoMode && mentorTerverifikasi(getDb(), session.email))
  );

  const isAuthPage =
    pathname === '/login' ||
    pathname === '/auth' ||
    pathname === '/onboarding' ||
    pathname === '/reset-password';

  const userRole = session?.role ?? 'mentee';

  useEffect(() => {
    const onUnauthorized = () => {
      clearSession();
      navigate('/login', { replace: true });
    };
    window.addEventListener('mentlify:unauthorized', onUnauthorized);
    return () => window.removeEventListener('mentlify:unauthorized', onUnauthorized);
  }, [navigate]);

  useEffect(() => {
    if (tokenStore.get() && session && !session.demo) {
      refreshSessionProfile().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogout = async () => {
    await apiLogout();
    navigate('/login');
  };

  const handleLoginSuccess = (user) => {
    navigate(user ? roleHome(user) : '/');
  };

  const handleRoleChangeFromProfile = (newRole) => {
    if (newRole === 'mentor' && !bolehMentor) {
      navigate('/mentee/verifikasi-mentor');
      return;
    }
    setSessionRole(newRole);
    navigate(`/${newRole}/profil`);
  };

  const homeOf = (role) => {
    if (role === 'admin') return adminHome(session?.adminRole);
    if (role === 'mentor' && !bolehMentor) return '/mentor/verifikasi';
    return `/${role}/dasbor`;
  };
  const VALID_ADMIN_ROLES = ['super_admin', 'admin_verifikator', 'admin_sengketa', 'admin_keuangan'];
  let redirectTo = null;
  if (!session) {
    if (!isAuthPage) redirectTo = '/login';
  } else if (session.role === 'admin') {
    if (!VALID_ADMIN_ROLES.includes(session.adminRole)) {
      redirectTo = '/login';
    } else if (!pathname.startsWith('/admin')) redirectTo = homeOf('admin');
    else if (/^\/admin\/(super|audit-logs|pengguna|hari-libur|pengaturan)$/.test(pathname) && !adminCan(session, 'super')) redirectTo = homeOf('admin');
    else if (pathname === '/admin/verifikasi-mentor' && !adminCan(session, 'verifikasi')) redirectTo = homeOf('admin');
    else if (/^\/admin\/(sengketa|disputes|ulasan|peninjauan-akun|tiket-bantuan)$/.test(pathname) && !adminCan(session, 'sengketa')) redirectTo = homeOf('admin');
    else if (/^\/admin\/(finance|keuangan)$/.test(pathname) && !adminCan(session, 'keuangan')) redirectTo = homeOf('admin');
    else if (pathname === '/admin/keuangan-dispute') redirectTo = homeOf('admin');
  } else {
    if (pathname.startsWith('/admin')) redirectTo = homeOf(session.role);
    else if (pathname === '/login' || pathname === '/auth' || pathname === '/onboarding') redirectTo = homeOf(session.role);
    else if (session.role === 'mentor' && !bolehMentor && pathname !== '/mentor/verifikasi') redirectTo = '/mentor/verifikasi';
    else if (session.role === 'mentor' && bolehMentor && pathname === '/mentor/verifikasi') redirectTo = '/mentor/dasbor';
    else if (pathname.startsWith('/mentor/') && session.role !== 'mentor') redirectTo = pathname === '/mentor/profil' ? '/mentee/profil' : homeOf(session.role);
    else if (session.role === 'mentor' && pathname === '/mentee/verifikasi-mentor') redirectTo = homeOf('mentor');
    else if (pathname.startsWith('/mentee/') && session.role !== 'mentee') redirectTo = pathname === '/mentee/profil' ? '/mentor/profil' : homeOf(session.role);
    else if (pathname === '/bank-soal' && session.role !== 'mentor') redirectTo = homeOf(session.role);
    else if (pathname === '/payout' && session.role !== 'mentor') redirectTo = homeOf(session.role);
    else if (pathname === '/') redirectTo = homeOf(session.role);
  }
  if (redirectTo && redirectTo !== pathname) {
    return <Navigate to={redirectTo} replace />;
  }

  return (
    <div className="min-h-screen bg-lightBg font-sans">
      <Navbar userRole={userRole} onLogout={handleLogout} />

      <div className="page-enter">
      <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route path="/login" element={<AuthForm onSuccessLogin={handleLoginSuccess} />} />
        <Route path="/auth" element={<AuthForm onSuccessLogin={handleLoginSuccess} />} />
        <Route
          path="/reset-password"
          element={<AuthForm onSuccessLogin={handleLoginSuccess} initialMode="reset" />}
        />
        <Route
          path="/onboarding"
          element={<AuthForm onSuccessLogin={handleLoginSuccess} initialMode="onboarding" />}
        />
        <Route path="/admin/login" element={<Navigate to="/login" replace />} />
        <Route path="/admin" element={<Navigate to="/login" replace />} />

        <Route path="/" element={<Navigate to={homeOf(userRole)} replace />} />
        <Route path="/mentee/dasbor" element={<DashboardPage userRole="mentee" />} />
        <Route
          path="/mentee/verifikasi-mentor"
          element={
            <VerifikasiMentorPage
              onSwitchToMentor={async () => {
                try {
                  const fresh = await refreshSessionProfile();
                  if (fresh?.mentorOk) {
                    setSessionRole('mentor');
                    navigate('/mentor/dasbor');
                  } else {
                    handleRoleChangeFromProfile('mentor');
                  }
                } catch {
                  handleRoleChangeFromProfile('mentor');
                }
              }}
            />
          }
        />
        <Route
          path="/mentor/verifikasi"
          element={
            <VerifikasiMentorPage
              onSwitchToMentor={async () => {
                try {
                  await refreshSessionProfile();
                } catch {
                  // tetap lanjutkan navigasi ke dasbor mentor
                }
                navigate('/mentor/dasbor');
              }}
            />
          }
        />
        <Route path="/mentor/dasbor" element={<DashboardPage userRole="mentor" />} />

        <Route path="/admin/super" element={<SuperAdminPage initialTab="audit" />} />
        <Route path="/admin/audit-logs" element={<SuperAdminPage initialTab="audit" />} />
        <Route path="/admin/pengguna" element={<SuperAdminPage initialTab="akun" />} />
        <Route path="/admin/hari-libur" element={<SuperAdminPage initialTab="libur" />} />
        <Route path="/admin/pengaturan" element={<SuperAdminPage initialTab="pengaturan" />} />
        <Route path="/admin/verifikasi-mentor" element={<AdminVerificationPage />} />
        <Route path="/admin/sengketa" element={<AdminDisputePage initialTab="sengketa" />} />
        <Route path="/admin/disputes" element={<AdminDisputePage initialTab="sengketa" />} />
        <Route path="/admin/ulasan" element={<AdminDisputePage initialTab="ulasan" />} />
        <Route path="/admin/peninjauan-akun" element={<AdminDisputePage initialTab="akun" />} />
        <Route path="/admin/tiket-bantuan" element={<AdminDisputePage initialTab="tiket" />} />
        <Route path="/admin/finance" element={<AdminFinancePage />} />
        <Route path="/admin/keuangan-dispute" element={<Navigate to={homeOf('admin')} replace />} />
        <Route path="/admin/keuangan" element={<AdminFinancePage />} />

        <Route path="/cari-mentor" element={<CariMentorPage />} />
        <Route path="/mentee/cari-mentor" element={<CariMentorPage />} />

        <Route path="/jadwal-sesi" element={<JadwalSesiPage userRole={userRole} />} />
        <Route path="/mentee/jadwal-sesi" element={<JadwalSesiPage userRole="mentee" />} />
        <Route path="/mentor/jadwal-sesi" element={<JadwalSesiPage userRole="mentor" />} />
        <Route path="/mentor/bank-soal" element={<BankSoalPage />} />
        <Route path="/bank-soal" element={<BankSoalPage />} />

        <Route path="/rating" element={<RatingPage userRole={userRole} />} />
        <Route path="/mentee/rating" element={<RatingPage userRole="mentee" />} />
        <Route path="/mentor/rating" element={<RatingPage userRole="mentor" />} />

        <Route
          path="/profil"
          element={
            <ProfilePage
              userRole={userRole === 'admin' ? 'mentee' : userRole}
              setUserRole={handleRoleChangeFromProfile}
              onKeluar={handleLogout}
            />
          }
        />
        <Route
          path="/mentee/profil"
          element={
            <ProfilePage
              userRole="mentee"
              setUserRole={handleRoleChangeFromProfile}
              onKeluar={handleLogout}
            />
          }
        />
        <Route
          path="/mentor/profil"
          element={
            <ProfilePage
              userRole="mentor"
              setUserRole={handleRoleChangeFromProfile}
              onKeluar={handleLogout}
            />
          }
        />

        <Route path="/dompet" element={<DompetPage userRole={userRole} />} />
        <Route path="/mentee/dompet" element={<DompetPage userRole="mentee" />} />
        <Route path="/mentor/dompet" element={<DompetPage userRole="mentor" />} />
        <Route path="/top-up" element={<DompetPage userRole={userRole} />} />
        <Route path="/topup" element={<DompetPage userRole={userRole} />} />
        <Route path="/mentee/top-up" element={<DompetPage userRole="mentee" />} />
        <Route path="/mentor/top-up" element={<DompetPage userRole="mentor" />} />
        <Route path="/payout" element={<DompetPage userRole="mentor" />} />
        <Route path="/mentor/payout" element={<DompetPage userRole="mentor" />} />

        <Route path="*" element={<NotFoundPage home={session ? homeOf(session.role) : '/login'} />} />
      </Routes>
      </Suspense>
      </div>
      <HelpAssistantWidget enabled={Boolean(session && !isAuthPage && session.role !== 'admin')} />
    </div>
  );
}

export default App;