import { useSyncExternalStore } from 'react';
import { api, tokenStore, ApiError } from './client.js';
import { getDb, mentorTerverifikasi } from '../store/db.js';
import { unregisterPushNotifications } from '../lib/firebase.js';

export const ALLOW_DEMO_FALLBACK = import.meta.env.VITE_ENABLE_DEMO_FALLBACK === 'true';

const SESSION_KEY = 'mentlify_session';
const SESSION_EVENT = 'mentlify:session';

export const DEMO_ACCOUNTS = [
  { email: 'tes@umrah.ac.id', password: 'Passw0rdA', role: 'mentee', name: 'Nadine Amalia' },
  { email: 'demo.david@umrah.ac.id', password: 'Passw0rdA', role: 'mentor', name: 'Nadine Amalia' },
  { email: 'verifikator@umrah.ac.id', password: 'AdminPassw0rd', role: 'admin_verifikator', name: 'Mentor Verifier' },
  { email: 'sengketa@umrah.ac.id', password: 'AdminPassw0rd', role: 'admin_sengketa', name: 'Trust & Safety Admin' },
  { email: 'keuangan@umrah.ac.id', password: 'AdminPassw0rd', role: 'admin_keuangan', name: 'Finance Admin' },
  { email: 'superadmin@umrah.ac.id', password: 'AdminPassw0rd', role: 'super_admin', name: 'System Administrator' },
];

export const ADMIN_ACCESS = {
  admin_verifikator: ['verifikasi'],
  admin_sengketa: ['sengketa'],
  admin_keuangan: ['keuangan'],
  super_admin: ['super', 'verifikasi', 'sengketa', 'keuangan'],
};
export const ADMIN_LABEL = {
  admin_verifikator: 'Mentor Verifier',
  admin_sengketa: 'Trust & Safety Admin',
  admin_keuangan: 'Finance Admin',
  super_admin: 'System Administrator',
};
export function adminHome(adminRole) {
  const areas = ADMIN_ACCESS[adminRole] || [];
  if (areas[0] === 'super') return '/admin/super';
  if (areas[0] === 'sengketa') return '/admin/sengketa';
  if (areas[0] === 'keuangan') return '/admin/keuangan';
  return '/admin/verifikasi-mentor';
}
export function adminCan(session, area) {
  return session?.role === 'admin' && (ADMIN_ACCESS[session.adminRole] || []).includes(area);
}

function readRaw() {
  try { return localStorage.getItem(SESSION_KEY); } catch { return null; }
}

function parseSession(raw) {
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

export function getSession() {
  return parseSession(readRaw());
}

export function saveSession(session) {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch { }
  window.dispatchEvent(new Event(SESSION_EVENT));
}

export function clearSession() {
  try { localStorage.removeItem(SESSION_KEY); } catch { }
  window.dispatchEvent(new Event(SESSION_EVENT));
}

export function setSessionRole(role) {
  const cur = getSession();
  if (cur && (role === 'mentee' || role === 'mentor')) saveSession({ ...cur, role });
}

function subscribeSession(cb) {
  window.addEventListener(SESSION_EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(SESSION_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

export function useSession() {
  const raw = useSyncExternalStore(subscribeSession, readRaw, () => null);
  return parseSession(raw);
}

function pickToken(res) {
  return res?.token ?? res?.access_token ?? res?.plain_text_token ?? res?.data?.token ?? null;
}

function pickUser(res) {
  return res?.user ?? res?.data?.user ?? res?.data ?? res ?? null;
}

export async function fetchMe() {
  return pickUser(await api('/api/me'));
}

export async function refreshSessionProfile() {
  if (!tokenStore.get()) return getSession();
  const res = await api('/api/me');
  const user = res?.user;
  const profile = res?.profile;
  const cur = getSession();
  if (!user || !cur) return cur;
  const verificationStatus = res?.mentor_verification_status ?? profile?.verification_status ?? cur.verificationStatus ?? null;
  const isApprovedMentor = user.role === 'mentor' && verificationStatus === 'disetujui';
  const mentorOk = isApprovedMentor;
  const role =
    isApprovedMentor && (cur.role === 'mentee' || cur.role === 'mentor')
      ? cur.role
      : user.role === 'mentor' || user.role === 'mentee'
        ? user.role
        : cur.role;
  const isAdmin = user.role !== 'mentor' && user.role !== 'mentee';
  const next = {
    ...cur,
    id: user.id ?? cur.id,
    role: isAdmin ? 'admin' : role,
    adminRole: isAdmin ? user.role : null,
    name: user.name ?? cur.name,
    email: user.email ?? cur.email,
    prodi: user.prodi ?? null,
    avatar_id: user.avatar_id ?? null,
    verificationStatus,
    mentorOk,
  };
  saveSession(next);
  return next;
}

export async function login(email, password, expectedRole) {
  let user;
  let profile = null;
  let serverVerificationStatus = null;
  let demo = false;
  try {
    const res = await api('/api/login', { method: 'POST', body: { email, password }, auth: false });
    const token = pickToken(res);
    if (!token) throw new Error('Respons login tidak memuat token. Cek bentuk respons /api/login.');
    tokenStore.set(token);
    if (res?.refresh_token) tokenStore.setRefresh(res.refresh_token);
    let me;
    try {
      me = await api('/api/me');
    } catch (meErr) {
      tokenStore.clear();
      throw meErr;
    }
    user = me?.user ?? res?.user ?? res?.data?.user;
    profile = me?.profile ?? null;
    serverVerificationStatus = me?.mentor_verification_status ?? null;
  } catch (err) {
    const serverDown = err instanceof ApiError && err.status === 0;
    if (!serverDown || !ALLOW_DEMO_FALLBACK) throw err;
    const akun = [...DEMO_ACCOUNTS, ...bacaAkunLokal()].find(
      (a) => a.email.toLowerCase() === String(email).toLowerCase() && a.password === password
    );
    if (!akun) {
      throw new Error(
        'Backend tidak terhubung, jadi hanya akun demo atau akun yang kamu daftarkan di mode lokal yang bisa masuk.'
      );
    }
    tokenStore.clear();
    user = { name: akun.name, email: akun.email, role: akun.role };
    demo = true;
  }

  let role = user?.role === 'mentor' || user?.role === 'mentee' ? user.role : 'admin';
  const emailAkun = user?.email ?? email;
  const verificationStatus = serverVerificationStatus ?? profile?.verification_status ?? (demo && role === 'mentor' ? 'disetujui' : null);
  let mentorOk = role === 'mentor' && (demo || verificationStatus === 'disetujui');
  if (demo && role === 'mentee' && mentorTerverifikasi(getDb(), emailAkun)) {
    mentorOk = true;
    if (expectedRole === 'mentor') role = 'mentor';
  }
  if (expectedRole === 'user' && role === 'admin') {
    tokenStore.clear();
    throw new Error('Akun admin tidak dapat masuk di portal pengguna.');
  }
  if (expectedRole && expectedRole !== 'user' && role !== expectedRole) {
    tokenStore.clear();
    if (expectedRole === 'mentor' && role === 'mentee') {
      throw new Error(
        'Akun ini belum terverifikasi sebagai Mentor. Masuk sebagai Mentee, lalu ajukan verifikasi di menu Profil.'
      );
    }
    const label = { mentee: 'Mentee', mentor: 'Mentor', admin: 'Admin' };
    throw new Error(
      expectedRole === 'admin'
        ? 'Akun ini bukan akun admin. Gunakan halaman Masuk Mentee/Mentor.'
        : `Akun ini terdaftar sebagai ${label[role]}.`
    );
  }
  saveSession({
    id: user?.id ?? null,
    role,
    adminRole: role === 'admin' ? user?.role : undefined,
    mentorOk,
    verificationStatus,
    name: user?.name ?? user?.full_name ?? '',
    email: emailAkun,
    prodi: user?.prodi ?? null,
    avatar_id: user?.avatar_id ?? null,
    demo,
  });
  return { ...user, verification_status: verificationStatus };
}

export async function logout() {
  const refreshToken = tokenStore.getRefresh();
  await unregisterPushNotifications().catch(() => {});
  try {
    await api('/api/logout', {
      method: 'POST',
      body: refreshToken ? { refresh_token: refreshToken } : undefined,
    });
  } catch {
  }
  tokenStore.clear();
  clearSession();
}

export async function forgotPassword(email) {
  try {
    return await api('/api/password/forgot', { method: 'POST', body: { email }, auth: false });
  } catch (err) {
    if (!ALLOW_DEMO_FALLBACK || !backendTakTersedia(err)) throw err;
    return { offline: true, message: 'Backend tidak terhubung, tautan reset tidak dikirim.' };
  }
}

export function resetPassword(payload) {
  return api('/api/password/reset', { method: 'POST', body: payload, auth: false });
}

export function changePassword(payload) {
  return api('/api/me/password', { method: 'PUT', body: payload });
}

export function deleteAccount(payload) {
  return api('/api/me', { method: 'DELETE', body: payload });
}

export function roleHome(user) {
  const role = user?.role;
  if (role === 'mentor') {
    if (user?.verification_status && user.verification_status !== 'disetujui') {
      return '/mentor/verifikasi';
    }
    return '/mentor/dasbor';
  }
  if (role === 'mentee') return '/mentee/dasbor';
  return adminHome(role);
}
const ACCOUNTS_KEY = 'mentlify_local_accounts';

function bacaAkunLokal() {
  try {
    const list = JSON.parse(localStorage.getItem(ACCOUNTS_KEY));
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

function backendTakTersedia(err) {
  return err instanceof ApiError && err.status === 0;
}

export async function register(payload) {
  try {
    return await api('/api/register', { method: 'POST', body: payload, auth: false });
  } catch (err) {
    if (!ALLOW_DEMO_FALLBACK || !backendTakTersedia(err)) throw err;
    const email = String(payload.email).trim().toLowerCase();
    const sudahAda =
      DEMO_ACCOUNTS.some((a) => a.email.toLowerCase() === email) ||
      bacaAkunLokal().some((a) => a.email === email);
    if (sudahAda) {
      throw new ApiError(422, { errors: { email: ['Email ini sudah terdaftar. Silakan masuk.'] } });
    }
    const baru = { name: String(payload.name).trim(), email, password: payload.password, role: 'mentee' };
    try { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify([...bacaAkunLokal(), baru])); } catch { }
    return { offline: true, message: 'Akun dibuat di mode lokal (backend tidak terhubung).' };
  }
}

export async function resendVerification(email) {
  try {
    return await api('/api/email/resend', { method: 'POST', body: { email }, auth: false });
  } catch (err) {
    if (!ALLOW_DEMO_FALLBACK || !backendTakTersedia(err)) throw err;
    return { offline: true };
  }
}
const PENDING_KEY = 'mentlify_pending_mentor';

function bacaPending() {
  try {
    const list = JSON.parse(localStorage.getItem(PENDING_KEY));
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

export function simpanPendaftaranMentor(rec) {
  const email = String(rec.email).trim().toLowerCase();
  const sisa = bacaPending().filter((x) => x.email !== email);
  try { localStorage.setItem(PENDING_KEY, JSON.stringify([...sisa, { ...rec, email }])); } catch { }
}

export function ambilPendaftaranMentor(email) {
  const e = String(email || '').trim().toLowerCase();
  return bacaPending().find((x) => x.email === e) || null;
}

export function hapusPendaftaranMentor(email) {
  const e = String(email || '').trim().toLowerCase();
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(bacaPending().filter((x) => x.email !== e))); } catch { }
}
