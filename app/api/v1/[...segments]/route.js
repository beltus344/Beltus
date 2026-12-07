import { captureException } from '@sentry/nextjs';

const CRM_API_ORIGIN = (process.env.CRM_API_INTERNAL_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
const FORWARDED_RESPONSE_HEADERS = [
  'content-type',
  'cache-control',
  'x-request-id',
  'ratelimit',
  'ratelimit-policy',
  'retry-after',
];

async function proxyRequest(request, context) {
  const { segments } = await context.params;
  const target = new URL(`${CRM_API_ORIGIN}/api/v1/${segments.map(encodeURIComponent).join('/')}`);
  target.search = new URL(request.url).search;

  const headers = new Headers();
  for (const name of ['accept', 'authorization', 'content-type', 'cookie', 'x-request-id']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),
      cache: 'no-store',
      redirect: 'manual',
    });
    const responseHeaders = new Headers();
    for (const name of FORWARDED_RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    for (const cookie of upstream.headers.getSetCookie?.() || []) {
      responseHeaders.append('set-cookie', cookie);
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (error) {
    captureException(error, { tags: { source: 'frontend-api', operation: 'crm-proxy' } });
    return Response.json({
      ok: false,
      error: { code: 'CRM_API_UNAVAILABLE', message: 'The CRM service is temporarily unavailable.' },
    }, { status: 503 });
  }
}

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const GET = proxyRequest;
export const POST = proxyRequest;
export const PATCH = proxyRequest;
export const PUT = proxyRequest;
export const DELETE = proxyRequest;
