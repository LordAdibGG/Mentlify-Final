const BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'mentlify_token';
const REFRESH_TOKEN_KEY = 'mentlify_refresh_token';

export const tokenStore = {
  get() {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set(token) {
    try { localStorage.setItem(TOKEN_KEY, token); } catch { /* ignore */ }
  },
  getRefresh() {
    try { return localStorage.getItem(REFRESH_TOKEN_KEY); } catch { return null; }
  },
  setRefresh(token) {
    try {
      if (token) localStorage.setItem(REFRESH_TOKEN_KEY, token);
      else localStorage.removeItem(REFRESH_TOKEN_KEY);
    } catch { /* ignore */ }
  },
  clear() {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
    } catch { /* ignore */ }
  },
};

let pendingRefresh = null;

async function doRefreshToken(failedAccessToken = null) {
  const currentAccess = tokenStore.get();
  if (failedAccessToken && currentAccess && currentAccess !== failedAccessToken) {
    return true;
  }

  const refreshToken = tokenStore.getRefresh();
  if (!refreshToken) return false;

  try {
    const res = await fetch(buildUrl('/api/refresh'), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!res.ok) {
      return false;
    }
    const data = await res.json();
    const nextToken = data?.token ?? data?.access_token ?? null;
    if (!nextToken) return false;
    tokenStore.set(nextToken);
    if (data?.refresh_token) {
      tokenStore.setRefresh(data.refresh_token);
    }
    return true;
  } catch {
    return false;
  }
}

export async function refreshAccessToken(failedAccessToken = null) {
  if (pendingRefresh) return pendingRefresh;

  const runner = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.locks?.request) {
        return await navigator.locks.request('mentlify-refresh-token', () => doRefreshToken(failedAccessToken));
      }
      return await doRefreshToken(failedAccessToken);
    } finally {
      pendingRefresh = null;
    }
  };

  pendingRefresh = runner();
  return pendingRefresh;
}

export class ApiError extends Error {
  constructor(status, body) {
    super(ApiError.pickMessage(status, body));
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
    this.code = body && body.code ? body.code : null;
    this.fieldErrors = body && body.errors ? body.errors : null;
  }

  static pickMessage(status, body) {
    if (body && body.errors) {
      const first = Object.values(body.errors).flat()[0];
      if (first) return String(first);
    }
    if (body && body.message) return String(body.message);
    if (status === 0) return 'Tidak bisa terhubung ke server. Pastikan backend berjalan.';
    if (status === 401) return 'Sesi berakhir. Silakan masuk lagi.';
    if (status === 403) return 'Kamu tidak punya akses untuk aksi ini.';
    if (status === 429) return 'Terlalu banyak permintaan. Coba lagi sebentar.';
    return `Terjadi kesalahan (kode ${status}).`;
  }
}

function buildUrl(path, query) {
  const url = `${BASE_URL}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') params.append(k, v);
  });
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

export async function api(path, { method = 'GET', body, query, auth = true, _retried = false } = {}) {
  const headers = { Accept: 'application/json' };
  const token = tokenStore.get();
  if (auth && token) headers.Authorization = `Bearer ${token}`;

  let payload;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(buildUrl(path, query), { method, headers, body: payload });
  } catch {
    throw new ApiError(0, null);
  }

  let data = null;
  const text = await res.text();
  if (text) {
    try { data = JSON.parse(text); } catch { data = { message: text.slice(0, 200) }; }
  }

  if (!res.ok) {
    if (res.status === 401 && auth && token) {
      if (!_retried && path !== '/api/refresh' && path !== '/api/logout') {
        const latest = tokenStore.get();
        if (latest && latest !== token) {
          return api(path, { method, body, query, auth, _retried: true });
        }
        if (tokenStore.getRefresh()) {
          const refreshed = await refreshAccessToken(token);
          if (refreshed) {
            return api(path, { method, body, query, auth, _retried: true });
          }
        }
      }
      tokenStore.clear();
      window.dispatchEvent(new CustomEvent('mentlify:unauthorized'));
    }
    throw new ApiError(res.status, data);
  }
  return data;
}

export async function fetchSignedPrivateFile(type, id, errorMessage = 'Gagal memuat berkas.') {
  const signed = await api('/api/files/signed-url', {
    method: 'POST',
    body: { type, id },
  });
  const targetUrl = /^https?:\/\//i.test(signed?.url || '')
    ? signed.url
    : buildUrl(signed?.url || '');

  const runFetch = async (retried = false) => {
    const token = tokenStore.get();
    let res;
    try {
      res = await fetch(targetUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    } catch {
      throw new ApiError(0, null);
    }

    if (res.status === 401 && !retried) {
      const latest = tokenStore.get();
      if (token && latest && latest !== token) {
        return runFetch(true);
      }
      if (tokenStore.getRefresh()) {
        const refreshed = await refreshAccessToken(token);
        if (refreshed) {
          return runFetch(true);
        }
      }
      tokenStore.clear();
      window.dispatchEvent(new CustomEvent('mentlify:unauthorized'));
    }

    if (!res.ok) {
      let body = { message: errorMessage };
      try {
        const parsed = await res.json();
        if (parsed && parsed.message) body = parsed;
      } catch { /* ignore */ }
      throw new ApiError(res.status, body);
    }

    const contentType = res.headers.get('Content-Type') || '';
    const blob = await res.blob();
    return { blob, contentType };
  };

  return runFetch(false);
}
