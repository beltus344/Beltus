import axios from 'axios';

const API_BASE_URL = (process.env.NEXT_PUBLIC_CRM_API_URL || '/api/v1').replace(/\/$/, '');
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: { Accept: 'application/json' },
});
let sessionRefresh;

export class ApiError extends Error {
  constructor(message, { status, code, fields, requestId } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.requestId = requestId;
  }
}

function createApiError(error) {
  if (!error?.response) {
    return new ApiError('The login service is unavailable. Please try again shortly.', {
      status: 0,
      code: 'API_UNREACHABLE',
    });
  }

  const payload = error.response.data;
  const apiError = payload?.error || {};
  return new ApiError(apiError.message || 'The request could not be completed.', {
    status: error.response.status,
    code: apiError.code,
    fields: apiError.fields,
    requestId: apiError.requestId || error.response.headers?.['x-request-id'],
  });
}

export async function apiRequest(path, options = {}) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const pathWithoutQuery = normalizedPath.split('?')[0];
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = { ...options.headers };
  const hasContentType = Object.keys(headers).some((name) => name.toLowerCase() === 'content-type');
  if (options.body !== undefined && options.body !== null && !isFormData && !hasContentType) {
    headers['Content-Type'] = 'application/json';
  }
  const requestConfig = {
    url: normalizedPath,
    method: options.method || 'GET',
    data: options.body,
    headers,
    signal: options.signal,
    responseType: options.responseType,
    withCredentials: true,
  };

  if (options.cache === 'no-store') {
    requestConfig.headers['Cache-Control'] = 'no-cache, no-store';
    requestConfig.headers.Pragma = 'no-cache';
  }

  let response;
  try {
    response = await apiClient.request(requestConfig);
  } catch (error) {
    if (!options.signal?.aborted && error.response?.status === 401 && !['/auth/login', '/auth/logout', '/auth/refresh'].includes(pathWithoutQuery)) {
      try {
        sessionRefresh ??= apiClient.post('/auth/refresh', null).finally(() => { sessionRefresh = undefined; });
        await sessionRefresh;
        response = await apiClient.request(requestConfig);
      } catch (refreshError) {
        if (!refreshError.response) throw createApiError(refreshError);
        throw createApiError(error);
      }
    } else {
      throw createApiError(error);
    }
  }

  if (response.data?.ok === false) {
    const apiError = response.data.error || {};
    throw new ApiError(apiError.message || 'The request could not be completed.', {
      status: response.status,
      code: apiError.code,
      fields: apiError.fields,
      requestId: apiError.requestId || response.headers?.['x-request-id'],
    });
  }

  const data = response.data?.data ?? response.data;
  return options.includeHeaders ? { data, headers: response.headers } : data;
}
