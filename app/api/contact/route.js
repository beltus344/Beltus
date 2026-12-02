import { NextResponse } from 'next/server';
import { validateContactForm } from '@/lib/validators';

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

async function forwardToWebhook(payload, url) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(process.env.CONTACT_WEBHOOK_TOKEN
        ? { Authorization: `Bearer ${process.env.CONTACT_WEBHOOK_TOKEN}` }
        : {}),
    },
    body: JSON.stringify({ source: 'beltuz.com', receivedAt: new Date().toISOString(), ...payload }),
  });
  if (!res.ok) throw new Error(`Webhook responded ${res.status}`);
}

async function sendWithResend(payload) {
  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.CONTACT_TO_EMAIL;
  const from = process.env.CONTACT_FROM_EMAIL || 'Beltus Website <onboarding@resend.dev>';

  const lines = [
    `Name: ${payload.firstName} ${payload.lastName || ''}`.trim(),
    `Email: ${payload.email}`,
    `Phone: ${payload.phone}`,
    `Company: ${payload.company || '—'}`,
    `Service: ${payload.service}`,
    `Budget: ${payload.budget || '—'}`,
    '',
    'Message:',
    payload.message,
  ].join('\n');

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: [to],
      reply_to: payload.email,
      subject: `New enquiry: ${payload.service} — ${payload.firstName} ${payload.lastName || ''}`.trim(),
      text: lines,
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Mail provider error ${res.status} ${detail.slice(0, 200)}`);
  }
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
    email: String(body.email).trim().slice(0, 160),
    phone: String(body.phone).trim().slice(0, 40),
    company: String(body.company || '').trim().slice(0, 160),
    service: String(body.service).trim().slice(0, 120),
    budget: String(body.budget || '').trim().slice(0, 80),
    message: String(body.message).trim().slice(0, 2000),
  };

  const webhook = process.env.CONTACT_WEBHOOK_URL;
  const resendKey = process.env.RESEND_API_KEY;
  const resendTo = process.env.CONTACT_TO_EMAIL;

  try {
    if (webhook) {
      await forwardToWebhook(payload, webhook);
      return NextResponse.json({ ok: true, message: 'Enquiry delivered.' });
    }

    if (resendKey && resendTo) {
      await sendWithResend(payload);
      return NextResponse.json({ ok: true, message: 'Enquiry delivered.' });
    }

    // No transport configured: do not pretend the message was sent.
    console.warn(
      '[contact] No delivery transport configured. Set CONTACT_WEBHOOK_URL or (RESEND_API_KEY + CONTACT_TO_EMAIL). Enquiry not delivered:',
      { service: payload.service, email: payload.email }
    );
    return NextResponse.json(
      {
        ok: false,
        error:
          'Our enquiry form is not connected to a mailbox on this deployment yet. Please email contact.beltuz@gmail.com or WhatsApp +91 94775 42637 and we will respond right away.',
      },
      { status: 503 }
    );
  } catch (err) {
    console.error('[contact] delivery failed:', err.message);
    return NextResponse.json(
      {
        ok: false,
        error:
          'We could not deliver your message just now. Please email contact.beltuz@gmail.com or call +91 94775 42637.',
      },
      { status: 502 }
    );
  }
}

export function GET() {
  return NextResponse.json({ ok: true, message: 'Beltus contact endpoint. POST a JSON enquiry.' });
}
