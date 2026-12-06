export function createBrevoMailer({ BREVO_API_KEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NAME }) {
  if (!BREVO_API_KEY?.trim() || !BREVO_SENDER_EMAIL?.trim()) return null;

  const sender = {
    email: BREVO_SENDER_EMAIL.trim(),
    name: BREVO_SENDER_NAME?.trim() || 'Beltuz',
  };

  return {
    async sendMail({ to, subject, text, html, replyTo, attachments }) {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': BREVO_API_KEY.trim(),
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender,
          to: [{ email: to }],
          subject,
          ...(html ? { htmlContent: html } : { textContent: text }),
          replyTo: replyTo && { email: replyTo.address, name: replyTo.name },
          attachment: attachments?.map(({ filename, content }) => ({
            name: filename,
            content: content.toString('base64'),
          })),
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        const detail = await response.json().catch(() => null);
        const code = typeof detail?.code === 'string' && /^[a-z_]{1,60}$/.test(detail.code)
          ? detail.code
          : 'BREVO_REQUEST_FAILED';
        throw Object.assign(new Error(`Brevo rejected the email (HTTP ${response.status}).`), { code });
      }
    },
  };
}
