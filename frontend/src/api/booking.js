import { api, fetchSignedPrivateFile } from './client.js';

export function searchMentors(query = {}) {
  return api('/api/mentors', { query });
}

export function getMentorDetail(id) {
  return api(`/api/mentors/${id}`);
}

export function listSavedMentors() {
  return api('/api/me/saved-mentors');
}

export function toggleSavedMentor(mentorId) {
  return api(`/api/mentors/${mentorId}/bookmark`, { method: 'POST' });
}

export function listMentorAvailabilities() {
  return api('/api/mentor/availabilities');
}

export function createMentorAvailability(payload) {
  return api('/api/mentor/availabilities', { method: 'POST', body: payload });
}

export function toggleMentorAvailability(id, isActive) {
  const body = typeof isActive === 'boolean' ? { is_active: isActive } : undefined;
  return api(`/api/mentor/availabilities/${id}`, { method: 'PATCH', body });
}

export function deleteMentorAvailability(id) {
  return api(`/api/mentor/availabilities/${id}`, { method: 'DELETE' });
}

export function listMentorDateBlocks() {
  return api('/api/mentor/date-blocks');
}

export function createMentorDateBlock(payload) {
  return api('/api/mentor/date-blocks', { method: 'POST', body: payload });
}

export function deleteMentorDateBlock(id) {
  return api(`/api/mentor/date-blocks/${id}`, { method: 'DELETE' });
}

export function listMenteeAvailabilities() {
  return api('/api/me/availabilities');
}

export function createMenteeAvailability(payload) {
  return api('/api/me/availabilities', { method: 'POST', body: payload });
}

export function deleteMenteeAvailability(id) {
  return api(`/api/me/availabilities/${id}`, { method: 'DELETE' });
}

export function listBookings(asRole, status) {
  return api('/api/bookings', { query: { as: asRole, status } });
}

export function createBooking(payload) {
  return api('/api/bookings', { method: 'POST', body: payload });
}

export function confirmBooking(id, meetingUrl) {
  return api(`/api/bookings/${id}/confirm`, { method: 'POST', body: { meeting_url: meetingUrl } });
}

export function updateMeetingUrl(id, meetingUrl) {
  return api(`/api/bookings/${id}/meeting-url`, { method: 'PATCH', body: { meeting_url: meetingUrl } });
}

export function rejectBooking(id, reason) {
  return api(`/api/bookings/${id}/reject`, { method: 'POST', body: { reason } });
}

export function checkinBooking(id) {
  return api(`/api/bookings/${id}/checkin`, { method: 'POST' });
}

export function verifyOtp(id, otp) {
  return api(`/api/bookings/${id}/verify-otp`, { method: 'POST', body: { otp } });
}

export async function fetchSessionOtp(id) {
  const res = await api(`/api/bookings/${id}/otp`);
  return res.otp;
}

export function cancelBooking(id, reason) {
  return api(`/api/bookings/${id}/cancel`, { method: 'POST', body: { reason } });
}

export function reportNoShow(id, description, attachmentFile = null) {
  if (attachmentFile) {
    const fd = new FormData();
    fd.append('description', description);
    fd.append('attachment', attachmentFile);
    return api(`/api/bookings/${id}/report-no-show`, { method: 'POST', body: fd });
  }
  return api(`/api/bookings/${id}/report-no-show`, { method: 'POST', body: { description } });
}

export function listDisputes() {
  return api('/api/disputes');
}

export function getDispute(id) {
  return api(`/api/disputes/${id}`);
}

export function addDisputeNote(id, body, attachmentFile = null) {
  if (attachmentFile) {
    const fd = new FormData();
    fd.append('body', body);
    fd.append('attachment', attachmentFile);
    return api(`/api/disputes/${id}/notes`, { method: 'POST', body: fd });
  }
  return api(`/api/disputes/${id}/notes`, { method: 'POST', body: { body } });
}

export function fetchDisputeAttachmentBlob(_disputeId, noteId) {
  return fetchSignedPrivateFile('dispute_note', noteId, 'Gagal memuat lampiran.');
}

export function listAdminDisputes(query = {}) {
  return api('/api/admin/disputes', { query });
}

export function getAdminDispute(id) {
  return api(`/api/admin/disputes/${id}`);
}

export function reviewAdminDispute(id) {
  return api(`/api/admin/disputes/${id}/review`, { method: 'POST' });
}

export function addAdminDisputeNote(id, body) {
  return api(`/api/admin/disputes/${id}/notes`, { method: 'POST', body: { body } });
}

export function decideAdminDispute(id, payload) {
  return api(`/api/admin/disputes/${id}/decision`, { method: 'POST', body: payload });
}

export function reportMentorReview(id, reason) {
  return api(`/api/mentor/reviews/${id}/report`, { method: 'POST', body: { reason } });
}

export function listAdminReviews(query = {}) {
  return api('/api/admin/reviews', { query });
}

export function hideAdminReview(id, note) {
  return api(`/api/admin/reviews/${id}/hide`, { method: 'POST', body: { note } });
}

export function restoreAdminReview(id, note = null) {
  return api(`/api/admin/reviews/${id}/restore`, { method: 'POST', body: note ? { note } : {} });
}

export function listAdminAccountReviews(status = 'terbuka') {
  return api('/api/admin/account-reviews', { query: { status } });
}

export function decideAdminAccountReview(id, decision, note) {
  return api(`/api/admin/account-reviews/${id}/decide`, { method: 'POST', body: { decision, note } });
}

export function fetchAccountReviewDocumentBlob(id) {
  return fetchSignedPrivateFile('account_review', id, 'Gagal memuat dokumen verifikasi.');
}

export function reviewBooking(id, rating, comment) {
  return api(`/api/bookings/${id}/review`, { method: 'POST', body: { rating, comment } });
}

export function listMyMenteeReviews() {
  return api('/api/mentee/reviews');
}

export function listMyMentorReviews() {
  return api('/api/mentor/reviews');
}

export function listNotifications() {
  return api('/api/notifications');
}

export function readAllNotifications() {
  return api('/api/notifications/read-all', { method: 'POST' });
}

export function readNotification(id) {
  return api(`/api/notifications/${id}/read`, { method: 'POST' });
}

export function registerFcmToken(token, deviceLabel = '') {
  return api('/api/notifications/fcm-token', {
    method: 'POST',
    body: { token, device_label: deviceLabel || undefined },
  });
}

export function unregisterFcmToken(token = '') {
  return api('/api/notifications/fcm-token', {
    method: 'DELETE',
    body: token ? { token } : undefined,
  });
}

export function getNotificationPreferences() {
  return api('/api/me/notification-preferences');
}

export function updateNotificationPreferences(preferences) {
  return api('/api/me/notification-preferences', { method: 'PUT', body: preferences });
}

export function listChatConversations() {
  return api('/api/chat/conversations');
}

export function listBookingMessages(bookingId) {
  return api(`/api/bookings/${bookingId}/messages`);
}

export function sendBookingMessage(bookingId, { body = '', file = null } = {}) {
  if (file) {
    const fd = new FormData();
    if (body) fd.append('body', body);
    fd.append('attachment', file);
    return api(`/api/bookings/${bookingId}/messages`, { method: 'POST', body: fd });
  }
  return api(`/api/bookings/${bookingId}/messages`, { method: 'POST', body: { body } });
}

export function fetchMessageAttachmentBlob(_bookingId, messageId) {
  return fetchSignedPrivateFile('chat_message', messageId, 'Gagal membuka lampiran obrolan.');
}

export function fetchAdminBookingMessages(bookingId) {
  return api(`/api/admin/bookings/${bookingId}/messages`);
}

export function getHelpAssistantHistory() {
  return api('/api/assistant/history');
}

export function askHelpAssistant(question) {
  return api('/api/assistant/ask', { method: 'POST', body: { question } });
}

export function listMySupportTickets() {
  return api('/api/support-tickets');
}

export function createSupportTicket(subject, transcript) {
  return api('/api/support-tickets', { method: 'POST', body: { subject, transcript } });
}

export function listAdminSupportTickets(status = 'terbuka') {
  return api('/api/admin/support-tickets', { query: { status } });
}

export function replyAdminSupportTicket(id, reply, status = 'selesai') {
  return api(`/api/admin/support-tickets/${id}/reply`, { method: 'POST', body: { reply, status } });
}

export function mapApiBookingToSession(b) {
  const startAt = new Date(b.start_at).getTime();
  const endAt = new Date(b.end_at).getTime();
  const durationMin = Math.max(30, Math.round((endAt - startAt) / 60000)) || 60;
  const escrowMain = Number(b.escrow?.main ?? 0);
  const escrowPromo = Number(b.escrow?.promo ?? 0);
  const normalizedStatus =
    b.status === 'dibatalkan_mentee' ||
    b.status === 'dibatalkan_mentor' ||
    b.status === 'dibatalkan_sistem' ||
    b.status === 'dibatalkan_admin'
      ? 'dibatalkan'
      : b.status === 'selesai_admin'
        ? 'selesai'
        : b.status;

  return {
    id: b.id,
    isBackend: true,
    rawStatus: b.status,
    status: normalizedStatus,
    startAt,
    endAt,
    completedAt: b.completed_at ? new Date(b.completed_at).getTime() : null,
    hasReview: Boolean(b.has_review),
    durationMin,
    respondBy: b.respond_by ? new Date(b.respond_by).getTime() : startAt - 3600 * 1000,
    mentorId: b.mentor?.id ?? null,
    mentorNama: b.mentor?.name || 'Mentor',
    mentorProdi: b.mentor?.prodi || 'Mentor Mentlify',
    menteeId: b.mentee?.id ?? null,
    menteeNama: b.mentee?.name || 'Mentee',
    menteeProdi: b.mentee?.prodi || 'Mentee Mentlify',
    topik: b.topic?.name || 'Bimbingan Umum',
    escrow: Number(b.price ?? escrowMain + escrowPromo),
    meetLink: b.meeting_url || '',
    meetingProvider: b.meeting_provider || null,
    canEditMeetingUrl: Boolean(b.can_edit_meeting_url),
    canCheckin: Boolean(b.can_checkin),
    checkinMentorAt: b.checkin_mentor_at ? new Date(b.checkin_mentor_at).getTime() : null,
    checkinMenteeAt: b.checkin_mentee_at ? new Date(b.checkin_mentee_at).getTime() : null,
    otpAvailable: Boolean(b.otp_available),
    canVerifyOtp: Boolean(b.can_verify_otp),
    otpAttemptsLeft: typeof b.otp_attempts_left === 'number' ? b.otp_attempts_left : null,
    otpLocked: Boolean(b.otp_locked),
    otpDeadlineAt: b.otp_deadline_at ? new Date(b.otp_deadline_at).getTime() : null,
    canCancel: Boolean(b.can_cancel),
    canReportNoShow: Boolean(b.can_report_no_show),
    noShowReported:
      b.status === 'peninjauan_admin' ||
      b.status === 'sengketa' ||
      b.status === 'refund_sengketa',
    disputeId: b.dispute_id ?? null,
    cancelledBy:
      b.status === 'dibatalkan_mentor'
        ? 'mentor'
        : b.status === 'dibatalkan_sistem'
          ? 'sistem'
          : b.status === 'dibatalkan_admin'
            ? 'admin'
            : 'mentee',
    cancelNote: b.status_note || '',
    rejectReason: b.status_note || '',
    refund: b.refund ? Number(b.refund.main || 0) + Number(b.refund.promo || 0) : 0,
    online: true,
  };
}
