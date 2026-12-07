import { api } from './client.js';

export function listAuditLogs(query = {}) {
  return api('/api/admin/audit-logs', { query });
}

export function verifyAuditChain() {
  return api('/api/admin/audit-logs/verify');
}

export function listAdminUsers(query = {}) {
  return api('/api/admin/users', { query });
}

export function updateAdminUserStatus(userId, payload) {
  return api(`/api/admin/users/${userId}/status`, { method: 'POST', body: payload });
}

export function listLockedVerifications() {
  return api('/api/admin/mentors/locked-verifications');
}

export function reopenMentorVerification(mentorId, reason) {
  return api(`/api/admin/mentors/${mentorId}/reopen-verification`, {
    method: 'POST',
    body: { reason },
  });
}

export function listHolidays() {
  return api('/api/admin/holidays');
}

export function createHoliday(date, name) {
  return api('/api/admin/holidays', { method: 'POST', body: { date, name } });
}

export function deleteHoliday(id) {
  return api(`/api/admin/holidays/${id}`, { method: 'DELETE' });
}

export function getPlatformConfig() {
  return api('/api/admin/config');
}

export function updatePlatformConfig(payload) {
  return api('/api/admin/config', { method: 'PUT', body: payload });
}

export function listTopupPackages() {
  return api('/api/admin/packages');
}

export function createTopupPackage(payload) {
  return api('/api/admin/packages', { method: 'POST', body: payload });
}

export function updateTopupPackage(code, payload) {
  return api(`/api/admin/packages/${encodeURIComponent(code)}`, { method: 'PUT', body: payload });
}

export function toggleTopupPackage(code) {
  return api(`/api/admin/packages/${encodeURIComponent(code)}/toggle`, { method: 'POST' });
}

export function deleteTopupPackage(code) {
  return api(`/api/admin/packages/${encodeURIComponent(code)}`, { method: 'DELETE' });
}

export function listAdminAccounts() {
  return api('/api/admin/admins');
}

export function createAdminAccount(payload) {
  return api('/api/admin/admins', { method: 'POST', body: payload });
}

export function toggleAdminAccount(id) {
  return api(`/api/admin/admins/${id}/toggle`, { method: 'POST' });
}

export function listWalletCorrections() {
  return api('/api/admin/wallet-corrections');
}

export function createWalletCorrection(payload) {
  return api('/api/admin/wallet-corrections', { method: 'POST', body: payload });
}
