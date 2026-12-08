import { NextResponse } from 'next/server';
import { aggregateStatsEnabled, pageBucket, referrerCategory } from './backend/src/config/website-privacy.mjs';

const CRM_API_ORIGIN = (process.env.CRM_API_INTERNAL_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');

export function proxy(request, event) {
  if (!aggregateStatsEnabled(process.env) || request.method !== 'GET') return NextResponse.next();

  const headers = request.headers;
  const page = pageBucket(request.nextUrl.pathname);
  const purpose = `${headers.get('purpose') || ''} ${headers.get('sec-purpose') || ''}`;
  const userAgent = headers.get('user-agent') || '';
  const isDocument = (headers.get('sec-fetch-dest') || 'document') === 'document'
    && headers.get('accept')?.includes('text/html');
  if (!page || !isDocument || headers.has('rsc') || headers.has('next-router-prefetch')
    || /prefetch|prerender/i.test(purpose) || !userAgent || /bot|crawl|spider|slurp|headless|healthcheck|lighthouse/i.test(userAgent)
    || request.cookies.has('beltuzAccessToken') || request.cookies.has('beltuzRefreshToken')) {
    return NextResponse.next();
  }

  // Forward a coarse bucket only. The backend never receives the referrer URL, UA, or visitor IP for this request.
  const source = referrerCategory(headers.get('referer'), request.nextUrl.origin);
  event.waitUntil(fetch(`${CRM_API_ORIGIN}/api/v1/website/internal/request`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-website-analytics-key': process.env.WEBSITE_ANALYTICS_INTERNAL_KEY },
    body: JSON.stringify({ page, source }),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(2500),
  }).catch(() => {}));
  return NextResponse.next();
}

export const config = {
  matcher: [{
    source: '/((?!api/|_next/|favicon.ico|sitemap.xml|robots.txt).*)',
    has: [{ type: 'header', key: 'accept', value: '.*text/html.*' }],
    missing: [
      { type: 'header', key: 'rsc' },
      { type: 'header', key: 'next-router-prefetch' },
      { type: 'query', key: '_rsc' },
    ],
  }],
};
