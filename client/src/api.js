const TOKEN_KEY = 'bimtek_admin_token';
import { eventPath } from './event.js';

const USER_KEY = 'bimtek_admin_user';

export const adminToken = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (t) => { try { localStorage.setItem(TOKEN_KEY, t); } catch {} },
  clear: () => { try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); } catch {} },
};

/** Info akun dashboard yang login: { role: 'admin' | 'lo', name, venue?: { id, name } } */
export const adminUser = {
  get: () => { try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; } },
  set: (u) => { try { localStorage.setItem(USER_KEY, JSON.stringify(u)); } catch {} },
};
export const isLO = () => adminUser.get()?.role === 'lo';

export class ApiError extends Error {
  constructor(status, data) {
    super(data?.error || `Error ${status}`);
    this.status = status;
    this.data = data || {};
  }
}

// Jumlah permintaan API yang sedang berjalan → dipakai garis progres di atas layar
let pending = 0;
const listeners = new Set();
const setPending = (d) => { pending += d; listeners.forEach((fn) => fn(pending)); };
export const onPendingChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const inFlightReads = new Map();

export async function api(path, opts = {}) {
  // A caller-owned cancellation signal must never cancel another caller's read.
  const reading = (opts.method || 'GET').toUpperCase() === 'GET' && !opts.signal;
  const key = reading ? JSON.stringify([eventPath(path), !!opts.admin, opts.admin ? adminToken.get() : null]) : null;
  if (reading && inFlightReads.has(key)) return inFlightReads.get(key);
  setPending(1);
  const pending = request(path, opts).finally(() => {
    setPending(-1);
    if (reading) inFlightReads.delete(key);
  });
  if (reading) inFlightReads.set(key, pending);
  return pending;
}

async function request(path, { method = 'GET', body, admin = false, signal, idempotencyKey } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (idempotencyKey) headers['Idempotency-Key']=idempotencyKey;
  if (admin) headers.Authorization = `Bearer ${adminToken.get()}`;
  let res;
  try {
    res = await fetch(`/api${eventPath(path)}`, { method, headers, signal, body: body ? JSON.stringify(body) : undefined });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError(0, { error: 'Tidak dapat terhubung ke server. Periksa koneksi internet.' });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (admin && res.status === 401) {
      adminToken.clear();
      const next = window.location.pathname + window.location.search;
      window.location.href = next.startsWith('/admin/absensi/foto/')
        ? eventPath(`/admin/login?next=${encodeURIComponent(next)}`) : eventPath('/admin/login');
    }
    throw new ApiError(res.status, data);
  }
  return data;
}

export const adminUrl = (path) => `/api/admin${eventPath(path)}${eventPath(path).includes('?') ? '&' : '?'}t=${encodeURIComponent(adminToken.get() || '')}`;
