import { apiRequest } from '@/lib/api/client';

// Keep CRM endpoint calls in this file so UI components do not depend on URL details.
export const crmApi = {
  health: () => apiRequest('/health/live'),
};
