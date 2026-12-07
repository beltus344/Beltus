import { site } from '@/data/site';

const logoUrl = 'https://beltuz.com/wp-content/uploads/2026/11/cropped-1-192x192.png';

function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return value.replace(/[&<>"']/g, (character) => entities[character]);
}

export function contactConfirmation({ firstName, email }) {
  const replyAddress = process.env.CONTACT_TO_EMAIL?.trim() || site.email;

  return {
    to: email,
    replyTo: { address: replyAddress, name: 'Beltus Team' },
    subject: 'Thank you for contacting Beltus',
    html: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Thank you for contacting Beltus</title>
</head>
<body style="margin:0;padding:0;background-color:#f8f1ec;color:#141b2e;font-family:Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8f1ec;">
    <tr>
      <td align="center" style="padding:28px 12px;">
        <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border:1px solid #ede2d9;border-radius:16px;">
          <tr>
            <td style="padding:24px 28px;border-top:4px solid #e8834e;border-bottom:1px solid #ede2d9;border-radius:15px 15px 0 0;">
              <table role="presentation" cellspacing="0" cellpadding="0">
                <tr>
                  <td><img src="${logoUrl}" width="44" height="44" style="display:block;border:0;border-radius:10px;" alt=""></td>
                  <td style="padding-left:12px;font-size:23px;line-height:28px;font-weight:bold;color:#070912;">Beltus</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;font-size:16px;line-height:25px;">
              <h1 style="margin:0 0 20px;color:#070912;font-size:28px;line-height:34px;">We received your enquiry</h1>
              <p style="margin:0 0 14px;">Hello ${escapeHtml(firstName)},</p>
              <p style="margin:0 0 14px;">Thank you for getting in touch with Beltus. Our team will review your enquiry and get back to you within one working day.</p>
              <p style="margin:0 0 22px;">If you have anything to add in the meantime, just reply to this email.</p>
              <p style="margin:0;">Kind regards,<br><strong>The Beltus Team</strong></p>
            </td>
          </tr>
          <tr>
            <td style="padding:17px 28px;border-top:1px solid #ede2d9;background-color:#fffcfa;border-radius:0 0 15px 15px;font-size:14px;line-height:24px;">
              <a href="${site.url}" style="color:#914222;font-weight:bold;">Visit the Beltus website</a>
              &nbsp;&middot;&nbsp;
              <a href="tel:${site.phoneHref}" style="color:#914222;">${site.phoneDisplay}</a>
            </td>
          </tr>
        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td>
    </tr>
  </table>
</body>
</html>`,
  };
}
