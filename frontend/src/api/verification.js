import { api, fetchSignedPrivateFile } from './client.js';

export function getMyVerification() {
  return api('/api/mentor/verification');
}

export function submitMentorVerification({
  mentorType,
  documentType,
  documentFile,
  cvFile,
  transcriptFile,
  nomorInduk,
  jurusan,
  detailAkademik,
  ipk,
  organisasi,
  keahlian,
  motivasi,
}) {
  const fd = new FormData();
  fd.append('mentor_type', mentorType);
  fd.append('document_type', documentType);
  fd.append('document', documentFile);
  if (cvFile) fd.append('cv', cvFile);
  if (transcriptFile) fd.append('transcript', transcriptFile);
  if (nomorInduk) fd.append('nomor_induk', nomorInduk);
  if (jurusan) fd.append('jurusan', jurusan);
  if (detailAkademik) fd.append('detail_akademik', detailAkademik);
  if (ipk !== undefined && ipk !== null && ipk !== '') fd.append('ipk', String(ipk));
  if (Array.isArray(organisasi)) {
    organisasi.forEach((item) => {
      if (item && String(item).trim()) fd.append('organisasi[]', String(item).trim());
    });
  }
  if (Array.isArray(keahlian)) {
    keahlian.forEach((item) => {
      if (item && String(item).trim()) fd.append('keahlian[]', String(item).trim());
    });
  }
  if (motivasi) fd.append('motivasi', motivasi);
  return api('/api/mentor/verification', { method: 'POST', body: fd });
}

export function listAdminVerifications(status = 'semua') {
  return api('/api/admin/verifications', { query: { status } });
}

export function fetchAdminDocumentBlob(id, fileType = 'verification') {
  return fetchSignedPrivateFile(fileType, id, 'Gagal memuat dokumen dari server.');
}

export function approveVerification(id) {
  return api(`/api/admin/verifications/${id}/approve`, { method: 'POST' });
}

export function rejectVerification(id, reviewNote) {
  return api(`/api/admin/verifications/${id}/reject`, {
    method: 'POST',
    body: { review_note: reviewNote },
  });
}
