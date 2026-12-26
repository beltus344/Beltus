import { clearPortalRefresh } from './portal-refresh.mjs';
import { apiRequest } from '@/lib/api/client';

export async function createPortalSession(identifier, password, loginType) {
  clearPortalRefresh();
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
  clearPortalRefresh();
  return apiRequest('/auth/logout', { method: 'POST' });
}
