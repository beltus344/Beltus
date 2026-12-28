import { dateLabel, money } from './billing-values.js';

export const clientLoginUrl = 'https://beltus.in/login?type=client';
const supportEmail = 'support@beltus.in';
const supportLine = 'If you have any questions or need assistance, please contact';
const company = 'Beltus India Private Limited';
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const lines = (value) => escape(value).replace(/\r?\n/g, '<br>');

// Keep the support contact last in both formats, including on resends.
function clientMessage({ to, subject, heading, name, intro, details = [], instructions, action = 'Open Client Portal', url = clientLoginUrl }) {
  const greeting = name ? `Dear ${name},` : 'Hello,';
  const text = [
    greeting, intro,
    details.map(([label, value]) => `${label}: ${value}`).join('\n'),
    instructions, `${action}\n${url}`,
    `Kind regards,\n${company}`, `${supportLine} ${supportEmail}.`,
  ].filter(Boolean).join('\n\n');

  const rows = details.map(([label, value]) => {
    const content = label === 'Password' ? `<code>${escape(value)}</code>` : lines(value);
    return `<div style="padding:3px 0"><strong>${escape(label)}</strong> ${content}</div>`;
  }).join('');
  const html = `<div style="background:#f5f6f8;padding:20px 8px;font:15px/1.6 Arial,sans-serif;color:#243341">
    <div style="max-width:580px;margin:auto;background:#fff;border-top:4px solid #c44a1a;border-radius:10px;padding:24px;overflow-wrap:anywhere">
      <div style="color:#182536"><img src="https://beltus.in/logo.png" alt="Beltus logo" width="36" height="36" style="vertical-align:middle;margin-right:8px"> <strong>${company}</strong></div>
      <h1 style="font-size:22px;line-height:1.3;margin:24px 0 18px">${escape(heading)}</h1>
      <p>${escape(greeting)}</p>
      <p>${lines(intro)}</p>
      ${rows ? `<div style="background:#f3f7f7;padding:14px 16px;border-radius:8px;word-break:break-word">${rows}</div>` : ''}
      <p>${lines(instructions)}</p>
      <p style="margin:20px 0"><a href="${escape(url)}" style="display:inline-block;color:#fff;background:#b83f14;font-weight:bold;text-decoration:none;padding:11px 20px;border-radius:7px">${escape(action)}</a></p>
      <p>Kind regards,<br><strong>${company}</strong></p>
      <p style="margin:22px 0 0;padding-top:16px;border-top:1px solid #dce2e6;font-size:14px;color:#475564">${supportLine} <a style="color:#15675e;font-weight:bold" href="mailto:${supportEmail}">${supportEmail}</a>.</p>
    </div>
  </div>`;
  return { to, subject, text, html };
}

export function clientQuotation(quote, account) {
  const packages = quote.items.flatMap((item) => {
    const fields = [
      ['Package note', item.packageNote], ['Delivery time', item.packageDelivery],
      ['Include Support', item.packageSupport], ['Minimum Duration', item.packageMinimumDuration],
    ].filter(([, value]) => value);
    return fields.length ? [['Package', item.packageName || item.title], ...fields] : [];
  });
  return clientMessage({
    to: account.email, name: quote.clientName, subject: `Quote ${quote.quoteNumber}: ${quote.title}`,
    heading: 'Your quotation is ready for review',
    intro: `Thank you for considering Beltus. We’ve attached your quotation for “${quote.title}” as a PDF. It outlines the proposed services, pricing and terms.`,
    details: [
      ['Client ID', account.clientId || account.employeeId], ['Quotation number', quote.quoteNumber],
      ['Quotation date', dateLabel(quote.createdDate)], ['Valid until', dateLabel(quote.validUntil)],
      ['Quotation total', money(quote.total)], ...packages,
    ],
    instructions: 'To proceed, sign in to the Client Portal, open Services and select “Accept quote” beside this quotation. If you would like changes, please include the quotation number when contacting us.',
    action: 'Review quotation in Client Portal',
  });
}

export function clientInvoice(invoice, account) {
  return clientMessage({
    to: account.email, name: invoice.clientName, subject: `Invoice ${invoice.invoiceNumber}: ${invoice.title}`,
    heading: 'Your invoice is attached',
    intro: `Thank you for choosing Beltus. Your invoice for “${invoice.title}” is attached as a PDF with an itemised breakdown of the charges.`,
    details: [
      ['Invoice number', invoice.invoiceNumber], ['Issue date', dateLabel(invoice.issuedAt)],
      ['Quotation number', invoice.quoteNumber], ['Invoice total', money(invoice.total)],
    ],
    instructions: 'Please check the billing details and keep a copy for your records. You can download the invoice again from Services in the Client Portal. If you have a billing query, please include the invoice number.',
    action: 'View invoices in Client Portal',
  });
}

export function clientInvitation(account, password) {
  return clientMessage({
    to: account.email, name: account.firstName, subject: 'Your Beltus Client Portal sign-in details',
    heading: 'Your Client Portal sign-in details',
    intro: 'Your Beltus Client Portal is ready. You can review quotations, check your services and download invoices in one place.',
    details: [['Client ID', account.clientId || account.employeeId], ['Registered email', account.email], ['Password', password]],
    instructions: 'Sign in with your Client ID or registered email and the password above. If you received earlier sign-in details, use this latest password. Keep it private and never share it with anyone, including our support team.',
    action: 'Sign in to the Client Portal',
  });
}

export function clientPasswordReset(account, resetUrl) {
  return clientMessage({
    to: account.email, name: account.firstName, subject: 'Reset your Beltus Client Portal password',
    heading: 'Reset your Client Portal password',
    intro: 'We received a request to reset your Beltus Client Portal password. Use the link below within 15 minutes to choose a new password.',
    instructions: 'Please keep this link private. If you did not request a reset, you can ignore this email. Your password will remain unchanged.',
    action: 'Reset my password', url: resetUrl,
  });
}

export function clientNotification({ to, subject, template, firstName, text }) {
  const welcome = template === 'welcome';
  return clientMessage({
    to, name: firstName, subject: welcome ? 'Welcome to the Beltus Client Portal' : subject,
    heading: welcome ? 'Welcome to Beltus' : subject,
    intro: welcome ? 'Your Beltus Client Portal is ready. You can now review quotations and download invoices for your projects.' : text,
    instructions: template === 'invoice-notification'
      ? 'Open Services in the Client Portal to review your invoice. Please include your invoice number in any billing enquiry.'
      : welcome ? 'Sign in with your Client ID or registered email and open Services to get started.'
        : 'If you have questions about this update, please mention the project name when you contact us.',
  });
}
