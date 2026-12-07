export async function classifySafeDocumentBlob(blob, contentType = '') {
  if (!blob) throw new Error('Berkas kosong.');
  const ct = String(contentType || blob.type || '').toLowerCase();
  const buf = await blob.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 8));

  const isPng =
    head.length >= 4 &&
    head[0] === 0x89 &&
    head[1] === 0x50 &&
    head[2] === 0x4e &&
    head[3] === 0x47;
  const isJpg =
    head.length >= 3 &&
    head[0] === 0xff &&
    head[1] === 0xd8 &&
    head[2] === 0xff;
  const isPdfMagic =
    head.length >= 4 &&
    head[0] === 0x25 &&
    head[1] === 0x50 &&
    head[2] === 0x44 &&
    head[3] === 0x46;

  if (isPng) {
    return { blob: new Blob([buf], { type: 'image/png' }), kind: 'image', contentType: 'image/png' };
  }
  if (isJpg) {
    return { blob: new Blob([buf], { type: 'image/jpeg' }), kind: 'image', contentType: 'image/jpeg' };
  }
  if (isPdfMagic && (!ct || ct.includes('pdf') || ct === 'application/octet-stream')) {
    return { blob: new Blob([buf], { type: 'application/pdf' }), kind: 'pdf', contentType: 'application/pdf' };
  }

  throw new Error('Format berkas tidak didukung untuk pratinjau aman (hanya PDF, JPG, PNG).');
}

export function isSafeHttpsUrl(raw) {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
