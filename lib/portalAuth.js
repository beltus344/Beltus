import { apiRequest } from '@/lib/api/client';

export async function createPortalSession(identifier, password, loginType) {
  return apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, password, loginType }),
  });
}

export async function getPortalSession() {
  const result = await apiRequest('/auth/me');
  return result.user;
}

export async function clearPortalSession() {
  return apiRequest('/auth/logout', { method: 'POST' });
}
