import { NextResponse } from 'next/server';
import { captureException } from '@sentry/nextjs';
import { validateEmail } from '@/lib/validators';
import { postHogLog } from '@/lib/posthog-logs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body.' }, { status: 400 });
  }

  const email = String(body?.email || '').trim();
  const error = validateEmail(email);
  if (error) {
    return NextResponse.json({ ok: false, error }, { status: 422 });
  }

  const internalOrigin = process.env.CRM_API_INTERNAL_URL?.replace(/\/$/, '');
  const publicBase = process.env.NEXT_PUBLIC_CRM_API_URL?.replace(/\/$/, '');
  const apiBase = internalOrigin
    ? `${internalOrigin}/api/v1`
    : (publicBase?.startsWith('https://') || publicBase?.startsWith('http://') ? publicBase : 'http://127.0.0.1:4000/api/v1');
  const unavailable = 'Newsletter signup is temporarily unavailable. Please try again shortly or email contact.beltuz@gmail.com.';

  try {
    const response = await fetch(`${apiBase}/public/email/newsletter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 429) {
      return NextResponse.json({ ok: false, error: 'Too many signups. Please try again shortly.' }, { status: 429 });
    }
    const result = await response.json();
    if (!response.ok || result?.data?.subscribed !== true) {
      console.error('[newsletter] CRM signup failed:', response.status);
      postHogLog('WARN', 'newsletter signup rejected by CRM', { route: '/api/newsletter', upstream_status: response.status });
      return NextResponse.json({ ok: false, error: unavailable }, { status: 503 });
    }
    postHogLog('INFO', 'newsletter signup succeeded', { route: '/api/newsletter' });
    return NextResponse.json({ ok: true, message: 'You are subscribed. Thank you!' });
  } catch (err) {
    postHogLog('ERROR', 'newsletter signup request to CRM failed', { route: '/api/newsletter', error_name: err.name });
    captureException(err, { tags: { source: 'frontend-api', operation: 'newsletter' } });
    console.error('[newsletter] CRM request failed:', err.name);
    return NextResponse.json({ ok: false, error: unavailable }, { status: 503 });
  }
}

export function GET() {
  return NextResponse.json({ ok: true, message: 'Beltus newsletter endpoint. POST { email }.' });
}
