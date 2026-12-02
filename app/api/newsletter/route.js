import { NextResponse } from 'next/server';
import { validateEmail } from '@/lib/validators';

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

  const webhook = process.env.NEWSLETTER_WEBHOOK_URL;
  const mailchimpWebhook = process.env.MAILCHIMP_WEBHOOK_URL;
  const webhookSecret = process.env.MAILCHIMP_WEBHOOK_SIGNING_SECRET;
  const apiKey = process.env.MAILCHIMP_API_KEY;
  const listId = process.env.MAILCHIMP_LIST_ID;
  const dc = process.env.MAILCHIMP_DC;
  const hasMailchimp = Boolean(apiKey && listId && dc);

  try {
    const targetWebhook = mailchimpWebhook || webhook;

    if (targetWebhook) {
      try {
        const res = await fetch(targetWebhook, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(webhookSecret
              ? {
                  Authorization: `Bearer ${webhookSecret}`,
                  'X-Webhook-Secret': webhookSecret,
                }
              : {}),
          },
          body: JSON.stringify({ email, source: 'beltuz.com', subscribedAt: new Date().toISOString() }),
        });
        if (res.ok) {
          return NextResponse.json({ ok: true, message: 'You are subscribed. Thank you!' });
        }
        console.warn(`[newsletter] Webhook responded ${res.status}.`);
      } catch (err) {
        console.warn('[newsletter] Webhook request failed:', err.message);
      }

      // If Pipedream is unavailable or rejects the request, use the configured
      // Mailchimp connection so a webhook outage does not block subscriptions.
      if (!hasMailchimp) {
        return NextResponse.json(
          { ok: false, error: 'The newsletter service could not accept your signup. Please try again shortly.' },
          { status: 502 }
        );
      }
    }

    if (hasMailchimp) {
      const res = await fetch(`https://${dc}.api.mailchimp.com/3.0/lists/${listId}/members`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`anystring:${apiKey}`).toString('base64')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email_address: email, status: 'subscribed' }),
      });

      if (res.status === 400) {
        const data = await res.json().catch(() => ({}));
        if (data?.title === 'Member Exists') {
          return NextResponse.json({ ok: true, message: 'You are already on the list.' });
        }
        throw new Error('Mailchimp rejected the address.');
      }
      if (!res.ok) throw new Error(`Mailchimp responded ${res.status}`);
      return NextResponse.json({ ok: true, message: 'You are subscribed. Thank you!' });
    }

    console.warn('[newsletter] No transport configured. Set a newsletter webhook or Mailchimp env vars.');
    return NextResponse.json(
      {
        ok: false,
        error:
          'Newsletter signup is not connected on this deployment yet. Email contact.beltuz@gmail.com to be added to the list.',
      },
      { status: 503 }
    );
  } catch (err) {
    console.error('[newsletter] failed:', err.message);
    let message = 'Subscription failed. Please try again or email contact.beltuz@gmail.com.';
    if (/Mailchimp responded (401|403)/.test(err.message)) {
      message = 'Mailchimp rejected the API credentials. Check the API key and server prefix.';
    } else if (/Mailchimp responded 404/.test(err.message)) {
      message = 'Mailchimp could not find the audience. Check the Audience ID and server prefix.';
    } else if (/Mailchimp rejected the address/.test(err.message)) {
      message = 'Mailchimp rejected this signup. Check the audience settings and try another email address.';
    }
    return NextResponse.json(
      { ok: false, error: message },
      { status: 502 }
    );
  }
}

export function GET() {
  return NextResponse.json({ ok: true, message: 'Beltus newsletter endpoint. POST { email }.' });
}
