import { api } from './client.js';

export function getWallet(mode) {
  return api('/api/wallet', { query: mode ? { mode } : undefined });
}

export function getWalletPackages() {
  return api('/api/wallet/packages');
}

export function getWalletTransactions(type) {
  return api('/api/wallet/transactions', { query: type && type !== 'Semua' ? { type } : undefined });
}

export function createTopup(packageId) {
  return api('/api/wallet/topups', { method: 'POST', body: { package_id: packageId } });
}

export function getTopupDetail(topupId) {
  return api(`/api/wallet/topups/${topupId}`);
}

export function simulatePayTopup(topupId) {
  return api(`/api/wallet/topups/${topupId}/simulate-pay`, { method: 'POST' });
}

export function getMentorBankAccount() {
  return api('/api/mentor/bank-accounts');
}

export function saveMentorBankAccount(payload) {
  return api('/api/mentor/bank-accounts', { method: 'PUT', body: payload });
}

export function listMentorPayouts() {
  return api('/api/mentor/payouts');
}

export function createMentorPayout(payload) {
  return api('/api/mentor/payouts', { method: 'POST', body: payload });
}

export function listAdminPayouts(status) {
  return api('/api/admin/payouts', { query: status ? { status } : undefined });
}

export function getAdminPayout(id) {
  return api(`/api/admin/payouts/${id}`);
}

export function getAdminPayoutSummary() {
  return api('/api/admin/payouts/summary');
}

export function payAdminPayout(id, transferRef) {
  return api(`/api/admin/payouts/${id}/pay`, { method: 'POST', body: { transfer_ref: transferRef } });
}

export function rejectAdminPayout(id, note) {
  return api(`/api/admin/payouts/${id}/reject`, { method: 'POST', body: { note } });
}
