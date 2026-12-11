import { captureException } from '@sentry/nextjs';
import { CONSENT_COOKIE, VISITOR_COOKIE, VISITOR_GEO_HEADERS } from '../../../../backend/src/config/website-privacy.mjs';

const CRM_API_ORIGIN = (process.env.CRM_API_INTERNAL_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
const FORWARDED_RESPONSE_HEADERS = [
  'content-type',
  'content-disposition',
  'x-content-type-options',
  'cache-control',
  'x-request-id',
  'ratelimit',
  'ratelimit-policy',
  'retry-after',
];

async function proxyRequest(request, context) {
  const { segments } = await context.params;
  const website = segments[0] === 'website';
  if (website && segments[1] === 'internal') return new Response(null, { status: 404 });
  const isPublicPrivacy = website && ['consent', 'events'].includes(segments[1]);
  const target = new URL(`${CRM_API_ORIGIN}/api/v1/${segments.map(encodeURIComponent).join('/')}`);
  target.search = new URL(request.url).search;

  const headers = new Headers();
  for (const name of ['accept', 'authorization', 'content-type', 'cookie', 'x-request-id']) {
    if (isPublicPrivacy && ['authorization', 'cookie', 'x-request-id'].includes(name)) continue;
    const input = request.headers.get(name);
    const value = name === 'cookie' ? input?.split(';').filter((item) => !item.trimStart().startsWith(`${VISITOR_COOKIE}=`)).join(';') : input;
    if (value) headers.set(name, value);
  }

  if (segments[0] === 'payroll' && request.headers.get('x-beltus-payroll') === '1') {
    headers.set('x-beltus-payroll', '1');
  }

  if (isPublicPrivacy) {
    const visitorEvent = segments[1] === 'events' && segments[2] === 'visitor';
    const allowedCookies = visitorEvent || segments[1] === 'consent' ? [CONSENT_COOKIE, VISITOR_COOKIE] : [CONSENT_COOKIE];
    const cookies = allowedCookies.map((name) => request.cookies.get(name)).filter(Boolean);
    if (cookies.length) headers.set('cookie', cookies.map(({ name, value }) => `${name}=${encodeURIComponent(value)}`).join('; '));
    const origin = request.headers.get('origin');
    if (origin) headers.set('origin', origin);
    if (visitorEvent) {
      for (const name of ['user-agent', ...VISITOR_GEO_HEADERS]) {
        const value = request.headers.get(name);
        if (value) headers.set(name, value);
      }
    }
  }

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),
      cache: 'no-store',
      redirect: 'manual',
      ...(website && segments[1] === 'consent' && request.method === 'GET' && { signal: AbortSignal.timeout(4000) }),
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
