const API_BASE =
  (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '') || '/api';

async function request(path, options = {}) {
  const { headers = {}, body, ...rest } = options;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  const finalHeaders = isFormData
    ? headers
    : {
        'Content-Type': 'application/json',
        ...headers,
      };

  const response = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: finalHeaders,
    body,
  });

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
  getHealth: () => request('/health'),
  getDashboardStats: () => request('/dashboard/stats'),

  getItems: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v && v !== 'all') qs.set(k, v);
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/items${suffix}`);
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
    return request(`/matches${qs}`);
  },
  investigateItem: (itemId) =>
    request(`/matches/investigate/${itemId}`, { method: 'POST' }),
  dismissMatch: (matchId, passcode = '') =>
    request(`/matches/${matchId}/dismiss`, {
      method: 'PATCH',
      headers: passcode ? { 'x-investigator-passcode': passcode } : {},
    }),

  getVerifications: () => request('/verifications'),
  getVerification: (id) => request(`/verifications/${id}`),
  getReviewDossier: (id, passcode = '') =>
    request(`/verifications/${id}/review-dossier`, {
      headers: passcode ? { 'x-investigator-passcode': passcode } : {},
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

  getNotifications: () => request('/notifications'),
  markNotificationRead: (id) =>
    request(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () =>
    request('/notifications/read-all', { method: 'POST' }),
};
