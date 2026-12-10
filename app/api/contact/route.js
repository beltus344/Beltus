import { NextResponse } from 'next/server';
import { captureException } from '@sentry/nextjs';
import { createBrevoMailer } from '@/backend/src/config/brevo.mjs';
import { site } from '@/data/site';
import { contactConfirmation } from '@/lib/contact-confirmation';
import { validateContactForm } from '@/lib/validators';
import { postHogLog } from '@/lib/posthog-logs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Simple in-memory rate limiting (per instance). For multi-instance deployments,
// move this to Redis or your platform's built-in rate limiter.
const buckets = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;

function rateLimited(ip) {
  const now = Date.now();
  const entry = buckets.get(ip) || { count: 0, start: now };
  if (now - entry.start > WINDOW_MS) {
    entry.count = 0;
    entry.start = now;
  }
  entry.count += 1;
  buckets.set(ip, entry);
  return entry.count > MAX_PER_WINDOW;
}

async function sendEnquiry(mailer, payload) {
  const fullName = `${payload.firstName} ${payload.lastName}`.trim();

  const lines = [
    `Name: ${fullName}`,
    `Email: ${payload.email}`,
    `Phone: ${payload.phone}`,
    `Company: ${payload.company || '—'}`,
    `Service: ${payload.service}`,
    `Budget: ${payload.budget || '—'}`,
    '',
    'Message:',
    payload.message,
  ].join('\n');

  await mailer.sendMail({
    to: process.env.CONTACT_TO_EMAIL?.trim() || site.email,
    replyTo: { address: payload.email, name: fullName },
    subject: `New website enquiry: ${payload.service} — ${fullName}`,
    text: lines,
  });
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body.' }, { status: 400 });
  }

  // Honeypot — silently accept and drop obvious bots.
  if (body?.website) return NextResponse.json({ ok: true, message: 'Received.' });

  const errors = validateContactForm(body || {});
  if (Object.keys(errors).length) {
    return NextResponse.json(
      { ok: false, error: 'Please correct the highlighted fields.', fields: errors },
      { status: 422 }
    );
  }

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown';

  if (rateLimited(ip)) {
    return NextResponse.json(
      { ok: false, error: 'Too many submissions from this address. Please try again shortly or email us.' },
      { status: 429 }
    );
  }

  const payload = {
    firstName: String(body.firstName).trim().slice(0, 80),
    lastName: String(body.lastName || '').trim().slice(0, 80),
    email: String(body.email).trim(),
    phone: String(body.phone).trim().slice(0, 40),
    company: String(body.company || '').trim().slice(0, 160),
    service: String(body.service).trim().slice(0, 120),
    budget: String(body.budget || '').trim().slice(0, 80),
    message: String(body.message).trim().slice(0, 2000),
  };

  const mailer = createBrevoMailer(process.env);
  const error = `We could not deliver your message just now. Please email ${site.email} or WhatsApp ${site.phoneDisplay}.`;
  if (!mailer) {
    console.error('[contact] Brevo API key or sender email is missing.');
    postHogLog('ERROR', 'contact mailer is not configured', { route: '/api/contact' });
    return NextResponse.json({ ok: false, error }, { status: 503 });
  }

  try {
    await sendEnquiry(mailer, payload);
  } catch (err) {
    captureException(err, { tags: { source: 'frontend-api', operation: 'contact-delivery' } });
    console.error('[contact] Delivery failed:', err.code || err.name, err.message);
    postHogLog('ERROR', 'contact enquiry delivery failed', { route: '/api/contact', error_name: err.name });
    return NextResponse.json({ ok: false, error }, { status: 502 });
  }

  try {
    await mailer.sendMail(contactConfirmation(payload));
  } catch (err) {
    captureException(err, { tags: { source: 'frontend-api', operation: 'contact-confirmation' } });
    console.error('[contact] Confirmation email failed:', err.code || err.name, err.message);
  }

  postHogLog('INFO', 'contact enquiry delivered', { route: '/api/contact', service: payload.service });
  return NextResponse.json({ ok: true, message: 'Enquiry delivered.' });
}

export function GET() {
  return NextResponse.json({ ok: true, message: 'Beltus contact endpoint. POST a JSON enquiry.' });
}
