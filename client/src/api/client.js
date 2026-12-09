const API_BASE =
  (import.meta.env?.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '') || '/api';

const DEFAULT_TIMEOUT_MS = 28000;

async function request(path, options = {}) {
  const { headers = {}, body, timeoutMs = DEFAULT_TIMEOUT_MS, signal: externalSignal, ...rest } =
    options;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  const finalHeaders = isFormData
    ? headers
    : {
        'Content-Type': 'application/json',
        ...headers,
      };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
    }
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...rest,
      headers: finalHeaders,
      body,
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      const timeoutErr = new Error('Request timed out. Please try again.');
      timeoutErr.code = 'REQUEST_TIMEOUT';
      timeoutErr.status = 408;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const message =
      data?.error?.message ||
      data?.message ||
      `Request failed with status ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.code = data?.error?.code || 'API_ERROR';
    err.details = data?.error?.details;
    throw err;
  }

  return data;
}

export const api = {
  getHealth: () => request('/health', { timeoutMs: 12000 }),
  getDashboardStats: () => request('/dashboard/stats', { timeoutMs: 15000 }),

  getItems: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v && v !== 'all') qs.set(k, v);
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/items${suffix}`, { timeoutMs: 15000 });
  },
  createLostReport: (formData) =>
    request('/items/lost', { method: 'POST', body: formData }),
  createFoundReport: (formData) =>
    request('/items/found', { method: 'POST', body: formData }),
  analyzeItem: (id, file = null) => {
    if (file) {
      const fd = new FormData();
      fd.append('image', file);
      return request(`/items/${id}/analyze`, { method: 'POST', body: fd });
    }
    return request(`/items/${id}/analyze`, { method: 'POST' });
  },
  seedDemoData: () =>
    request('/items/demo-seed', { method: 'POST' }),

  getMatches: (status = 'all') => {
    const qs = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
    return request(`/matches${qs}`, { timeoutMs: 15000 });
  },
  investigateItem: (itemId) =>
    request(`/matches/investigate/${itemId}`, { method: 'POST' }),
  dismissMatch: (matchId, passcode = '') =>
    request(`/matches/${matchId}/dismiss`, {
      method: 'PATCH',
      headers: passcode ? { 'x-investigator-passcode': passcode } : {},
    }),

  getVerifications: () => request('/verifications', { timeoutMs: 15000 }),
  getVerification: (id) => request(`/verifications/${id}`, { timeoutMs: 15000 }),
  getReviewDossier: (id, passcode = '') =>
    request(`/verifications/${id}/review-dossier`, {
      headers: passcode ? { 'x-investigator-passcode': passcode } : {},
      timeoutMs: 15000,
    }),
  initiateVerification: (payload) =>
    request('/verifications/initiate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitClaimAnswers: (id, answers) =>
    request(`/verifications/${id}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),
  reviewVerification: (id, payload, passcode = '') =>
    request(`/verifications/${id}/review`, {
      method: 'POST',
      headers: passcode ? { 'x-investigator-passcode': passcode } : {},
      body: JSON.stringify(payload),
    }),

  getNotifications: () => request('/notifications', { timeoutMs: 15000 }),
  markNotificationRead: (id) =>
    request(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () =>
    request('/notifications/read-all', { method: 'POST' }),
};
