const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function request(path, { method = 'GET', body, signal, timeout = 8000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  if (signal) signal.addEventListener('abort', () => ctrl.abort());
  try {
    const res = await fetch(BASE + path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(typeof data.detail === 'string' ? data.detail : `Request failed (${res.status})`, res.status);
    return data;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(e.name === 'AbortError' ? 'Backend did not respond in time' : 'Backend unreachable', 0);
  } finally { clearTimeout(timer); }
}

export const api = {
  vocabulary: (signal) => request('/api/vocabulary', { signal, timeout: 4000 }),
  health: () => request('/api/health', { timeout: 4000 }),
  reloadModel: () => request('/api/model/reload', { method: 'POST' }),
  predict: (hands, aspect) => request('/api/predict', { method: 'POST', body: { hands, aspect }, timeout: 3000 }),
  predictSequence: (frames, aspect) => request('/api/predict_sequence', { method: 'POST', body: { frames, aspect }, timeout: 8000 }),
  sentence: (signs) => request('/api/sentence', { method: 'POST', body: { signs }, timeout: 20000 }),
  compose: (signs) => request('/api/compose', { method: 'POST', body: { signs } }),
  history: () => request('/api/history'),
  addHistory: (item) => request('/api/history', { method: 'POST', body: item }),
  deleteHistory: (id) => request(`/api/history/${id}`, { method: 'DELETE' }),
  clearHistory: () => request('/api/history', { method: 'DELETE' }),
};
