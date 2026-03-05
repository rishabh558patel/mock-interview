const API_BASE = '/api';
const SUMMARY_CACHE_MS = 30 * 1000;
const REQUEST_TIMEOUT_MS = 15000;
const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 1000;

let summaryCache = { key: null, data: null, ts: 0 };

const ROLE_KEY = 'userRole';
const TOKEN_COOKIE = 'token';

function setCookie(name, value, days = 7) {
  const expires = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/`;
}

function getCookie(name) {
  const parts = document.cookie.split(';').map((c) => c.trim());
  for (const part of parts) {
    if (part.startsWith(name + '=')) {
      return decodeURIComponent(part.slice(name.length + 1));
    }
  }
  return null;
}

function deleteCookie(name) {
  document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
}

export function getToken() {
  return getCookie(TOKEN_COOKIE);
}

export function setToken(token) {
  if (token) {
    setCookie(TOKEN_COOKIE, token);
  } else {
    deleteCookie(TOKEN_COOKIE);
  }
}

export function getUserRole() {
  return localStorage.getItem(ROLE_KEY) || '';
}

export function setUserRole(role) {
  if (role) localStorage.setItem(ROLE_KEY, role);
  else localStorage.removeItem(ROLE_KEY);
}

export function clearToken() {
  deleteCookie(TOKEN_COOKIE);
  localStorage.removeItem(ROLE_KEY);
}

function isAuthError(res) {
  return res.status === 401;
}

function isRateLimitError(res) {
  return res.status === 429;
}

export async function register(username, password, role) {
  const res = await fetch(`${API_BASE}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, role }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Registration failed');
  return data;
}

export async function login(username, password, role) {
  const res = await fetch(`${API_BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, role }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Login failed');
  return data;
}

export async function getSummary(params = {}, options = {}) {
  const { signal, skipCache = false } = options;
  const cacheKey = JSON.stringify(params);
  if (!skipCache && summaryCache.key === cacheKey && Date.now() - summaryCache.ts < SUMMARY_CACHE_MS) {
    return { data: summaryCache.data };
  }

  const q = new URLSearchParams();
  if (params.startDate) q.set('startDate', params.startDate);
  if (params.endDate) q.set('endDate', params.endDate);
  if (params.shift) q.set('shift', params.shift);
  if (params.machineId) q.set('machineId', params.machineId);

  const token = getToken();
  const url = `${API_BASE}/production/summary?${q}`;

  let lastError;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    if (signal) {
      signal.addEventListener('abort', () => controller.abort());
    }
    try {
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (isAuthError(res)) {
        clearToken();
        const err = new Error('Session expired. Please log in again.');
        err.code = 'UNAUTHORIZED';
        throw err;
      }
      if (isRateLimitError(res)) {
        const data = await res.json().catch(() => ({}));
        const err = new Error(data.message || 'Too many requests. Please try again in a moment.');
        err.code = 'RATE_LIMIT';
        throw err;
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to fetch summary');

      summaryCache = { key: cacheKey, data: data.data, ts: Date.now() };
      return data;
    } catch (err) {
      clearTimeout(timeoutId);
      lastError = err;
      if (err.name === 'AbortError') {
        throw err;
      }
      if (err.code === 'UNAUTHORIZED' || err.code === 'RATE_LIMIT') throw err;
      if (attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS * (attempt + 1)));
      } else {
        throw err;
      }
    }
  }
  throw lastError;
}

export async function createProduction(body) {
  const token = getToken();
  const url = `${API_BASE}/production`;

  let lastError;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      const data = await res.json();

      if (res.status === 401) {
        clearToken();
        const err = new Error('Session expired. Please log in again.');
        err.code = 'UNAUTHORIZED';
        throw err;
      }
      if (res.status === 429) {
        const err = new Error(data.message || 'Too many requests. Please try again later.');
        err.code = 'RATE_LIMIT';
        throw err;
      }

      if (!res.ok) {
        // Treat 5xx errors as transient and retry; 4xx are final
        if (res.status >= 500 && attempt < MAX_RETRIES) {
          lastError = new Error(data.message || data.errors?.[0] || 'Failed to create production');
          await new Promise((r) => setTimeout(r, RETRY_DELAY_MS * (attempt + 1)));
          continue;
        }
        throw new Error(data.message || data.errors?.[0] || 'Failed to create production');
      }

      return data;
    } catch (err) {
      clearTimeout(timeoutId);
      lastError = err;
      if (err.name === 'AbortError') {
        // Our own timeout -> retry if attempts left
        if (attempt < MAX_RETRIES) {
          await new Promise((r) => setTimeout(r, RETRY_DELAY_MS * (attempt + 1)));
          continue;
        }
        throw err;
      }
      if (err.code === 'UNAUTHORIZED' || err.code === 'RATE_LIMIT') {
        throw err;
      }
      if (attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS * (attempt + 1)));
      } else {
        throw err;
      }
    }
  }
  throw lastError;
}
