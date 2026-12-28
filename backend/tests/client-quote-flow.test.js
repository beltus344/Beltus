import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { formatDocumentNumber } from '../src/services/billing-number.service.js';
import { generateQuotePdf } from '../src/services/quote-pdf.service.js';

function assertClientFooter(message) {
  const lastLine = 'If you have any questions or need assistance, please contact support@beltus.in.';
  assert.ok(message.text.endsWith(lastLine));
  assert.ok(message.html.replace(/<[^>]+>/g, '').trim().endsWith(lastLine));
  assert.equal(message.html.split('href="mailto:support@beltus.in"').length, 2);
}

const templateFor = (kind) => readFileSync(new URL(`../src/templates/${kind}Bill.png`, import.meta.url));
function assertClientTemplate(pdf, kind = 'Invoice') {
  const content = pdf.toString('latin1');
  if (kind === 'Invoice') assert.equal(content.match(/\/Type \/Page\b/g).length, 1);
  assert.equal(/\/Width 512\s+\/Height 512\b/.test(content), kind === 'Invoice', 'Only invoices use the bill logo');
  const template = templateFor(kind);
  // PDFKit embeds the RGB PNG's compressed image data in the PDF image stream.
  const chunk = template.indexOf('IDAT');
  assert.ok(chunk > 0);
  const size = template.readUInt32BE(chunk - 4);
  assert.ok(pdf.includes(template.subarray(chunk + 4, chunk + 4 + size)), 'The client template is missing from the PDF');
}

test('the backend ships matching billing templates and renders the invoice with the bill logo', async () => {
  for (const name of ['InvoiceBill.png', 'QuotationBill.png', 'bill_logo.png']) {
    const original = new URL(`../../public/${name}`, import.meta.url);
    const bundled = readFileSync(new URL(`../src/templates/${name}`, import.meta.url));
    if (existsSync(original)) assert.ok(bundled.equals(readFileSync(original)), name);
  }
  const pdf = await generateQuotePdf({
    documentType: 'Invoice', invoiceNumber: 'INV-1', quoteNumber: 'QUO-1', issuedAt: new Date(),
    title: 'Web design', clientName: 'Test Client', clientEmail: 'invoice@example.invalid',
    items: [{ title: 'Hosting', quantity: 1, rate: 100, amount: 100 }],
    subtotal: 100, discountTotal: 0, taxRate: 18, taxTotal: 18, total: 118,
  });
  assertClientTemplate(pdf);
});

const mongoUri = process.env.CLIENT_TEST_MONGO_URI;
const redisUrl = process.env.QUOTE_TEST_REDIS_URL;
if (mongoUri && !/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(mongoUri)) throw new Error('Use a disposable loopback MongoDB server.');
if (redisUrl && !/^redis:\/\/127\.0\.0\.1:\d+\/?$/.test(redisUrl)) throw new Error('Use a disposable loopback Redis server.');

test('admin and employee can register clients, deliver quotes and grant single-use portal access', { skip: !mongoUri || !redisUrl }, async (t) => {
  Object.assign(process.env, {
    NODE_ENV: 'test', MONGODB_URI: mongoUri, REDIS_URL: redisUrl, FRONTEND_ORIGIN: 'http://localhost:3000',
    BREVO_API_KEY: 'test-only', BREVO_SENDER_EMAIL: 'sender@example.invalid',
    JWT_ACCESS_SECRET: 'local-quote-client-test-access-secret-32',
    JWT_REFRESH_SECRET: 'local-quote-client-test-refresh-secret-32',
  });
  const { default: mongoose } = await import('mongoose');
  const { default: jwt } = await import('jsonwebtoken');
  const { app } = await import('../src/app.js');
  const { mailer } = await import('../src/config/email.js');
  const { redis } = await import('../src/config/redis.js');
  const invoices = [];
  t.mock.method(mailer, 'sendMail', async (message) => { invoices.push(message); });
  const { User } = await import('../src/models/user.model.js');
  const { Role } = await import('../src/models/role.model.js');
  const { Quote } = await import('../src/models/quote.model.js');
  const { Invoice } = await import('../src/models/invoice.model.js');
  const { Package } = await import('../src/models/package.model.js');
  const { closeQueues, getQueue, QUEUE_NAMES } = await import('../src/jobs/queues/registry.js');
  const queue = getQueue(QUEUE_NAMES.email);
  // This test drives each queued job manually, including retries and delayed jobs.
  t.mock.method(queue, 'getWorkersCount', async () => 1);
  const { createEmailProcessor } = await import('../src/jobs/processors/email.processor.js');
  const { enqueuePendingClientEmails } = await import('../src/services/client-quote-delivery.service.js');

  await mongoose.connect(mongoUri, { dbName: `quote_flow_${randomUUID().replaceAll('-', '')}` });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await Promise.all([User.init(), Role.init(), Quote.init()]);
    const [adminRole, employeeRole, delegatedRole] = await Role.create([
      { name: 'Super Admin', permissions: ['clients.manage'] }, { name: 'Employee' },
      { name: 'Admin', permissions: ['clients.manage'] }, { name: 'Client' },
    ]);
    const [admin, employee, delegated] = await Promise.all([adminRole, employeeRole, delegatedRole].map((role, index) => User.create({
      firstName: 'Fixture', lastName: role.name, employeeId: `STAFF-${index}`,
      email: `staff-${index}@example.invalid`, passwordHash: 'test', roles: [role._id],
    })));
    const plan = await Package.create({ category: 'websites', name: 'Fixture package', price: '500', priceType: 'fixed', taxRate: 12, termsAndConditions: 'Test terms' });
    const request = (path, method, user, body) => fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, {
      method, headers: {
        'content-type': 'application/json',
        ...(user && { authorization: `Bearer ${jwt.sign({}, process.env.JWT_ACCESS_SECRET, {
          subject: String(user.id), issuer: 'beltuz-crm-api', audience: 'beltuz-crm', expiresIn: '5m',
        })}` }),
      }, body: JSON.stringify(body),
    });
    const expect = async (path, method, user, body, status = 200) => {
      const response = await request(path, method, user, body);
      const payload = await response.json();
      assert.equal(response.status, status, JSON.stringify(payload));
      return payload.data;
    };
    const delegatedSession = await expect('/auth/me', 'GET', delegated);
    assert.equal(delegatedSession.user.role, 'admin');
    assert.equal(delegatedSession.user.quoteClientAdmin, true);
    await expect('/employees', 'GET', delegated, undefined, 403);
    const primary = [];
    for (const [index, staff] of [admin, employee].entries()) {
      const input = { name: `Client Fixture ${index}`, company: index ? 'Example Company' : undefined, email: `new-client-${index}@example.invalid`, phone: '+91 90000 12345', billingAddress: '12 Market Road, Kolkata', sendInvitation: true };
      const { client } = await expect('/clients', 'POST', staff, input, 201);
      assert.match(client.clientId, /^CLI\d{2}[A-Z]{3}\d{2}(?:-\d{2,})?$/);
      assert.equal(client.company, input.company || '');
      assert.equal(client.invitationStatus, 'Pending');
      await expect('/clients', 'POST', staff, input, 409);
      assert.ok((await expect('/quotes/clients', 'GET', staff)).clients.some(({ id, clientId }) => id === client.id && clientId === client.clientId));
      const quoteInput = {
        clientId: client.id, clientEmail: 'override@example.invalid', title: 'Preserved proposal', description: 'Preserved scope',
        items: [{ title: 'Package deliverable', packageId: String(plan._id), rate: 500, quantity: 2, taxable: true }],
        taxRate: 12, pricesIncludeTax: true, terms: 'Test terms', createdDate: '2026-12-12', validUntil: '2090-01-01',
        sendToClient: true, creationKey: randomUUID(),
      };
      await expect('/quotes', 'POST', staff, { ...quoteInput, clientId: staff.id }, 404);
      const { quote } = await expect('/quotes', 'POST', staff, quoteInput, 201);
      assert.equal(quote.status, 'Sent');
      assert.equal(quote.quoteNumber, index ? 'QUO100112DEC26' : 'QUO100012DEC26');
      assert.equal(quote.clientAddress, input.billingAddress);
      assert.equal(quote.total, 1120);
      assert.equal(quote.clientEmail, client.email);
      assert.equal(quote.clientCode, client.clientId);
      assert.equal(quote.clientCompany, input.company || '');
      assert.equal(quote.creationHash, undefined);
      assert.equal((await expect('/quotes', 'POST', staff, quoteInput)).quote._id, quote._id);
      await expect('/quotes', 'POST', staff, { ...quoteInput, title: 'Changed after save' }, 409);
      assert.equal((await expect(`/quotes/${quote._id}/send`, 'POST', staff)).quote.quoteDelivery.attempt, 1);
      primary.push({ client, quote, quoteInput });
    }
    assert.notEqual(primary[0].client.clientId, primary[1].client.clientId);
    assert.equal((await expect('/clients', 'GET', admin)).clients.length, 2);
    assert.equal(await Quote.countDocuments(), 2);
    const draft = (await expect('/quotes', 'POST', admin, {
      ...primary[0].quoteInput, createdDate: '2027-01-01', sendToClient: false, creationKey: randomUUID(),
    }, 201)).quote;
    assert.equal(draft.quoteNumber, 'QUO100201JAN27');
    await expect('/clients', 'POST', primary[0].client, { name: 'Forbidden' }, 403);
    await expect('/quotes', 'POST', primary[0].client, primary[0].quoteInput, 403);

    await enqueuePendingClientEmails();
    await enqueuePendingClientEmails();
    const jobs = (await queue.getJobs(['waiting'])).filter(({ data }) =>
      primary.some(({ client, quote }) => data.userId === client.id || data.quoteId === quote._id));
    assert.equal(jobs.length, 4);
    const messages = [];
    const processEmail = createEmailProcessor({ sendEmail: async (message) => messages.push(message) });
    const failedInvite = jobs.find(({ data }) => data.template === 'client-invitation' && data.userId === primary[0].client.id);
    const rejectInvitation = createEmailProcessor({ sendEmail: async () => { throw new Error('Brevo rejected the email (HTTP 401).'); } });
    assert.deepEqual(await rejectInvitation(failedInvite), { delivered: false });
    const edited = await expect(`/clients/${primary[0].client.id}`, 'PATCH', admin, { company: 'Example Company' });
    assert.equal(edited.client.invitationStatus, 'Failed');
    assert.equal(edited.client.phone, primary[0].client.phone);
    const retryPath = `/clients/${primary[0].client.id}/retry-invitation`;
    await expect(retryPath, 'POST', employee, undefined, 403);
    await expect(retryPath, 'POST', primary[0].client, undefined, 403);
    const retries = await Promise.all([request(retryPath, 'POST', admin), request(retryPath, 'POST', admin)]);
    assert.ok(retries.some(({ status }) => status === 200));
    assert.ok(retries.every(({ status }) => [200, 409].includes(status)));
    const retried = await User.findById(primary[0].client.id).select('+clientInvite').lean();
    assert.equal(retried.clientInvite.attempt, 2);
    assert.deepEqual(await processEmail(failedInvite), { delivered: false });
    await enqueuePendingClientEmails();
    await enqueuePendingClientEmails();
    const retryJobs = (await queue.getJobs(['waiting'])).filter(({ data }) => data.template === 'client-invitation' && data.userId === primary[0].client.id && data.attempt === 2);
    assert.equal(retryJobs.length, 1);
    for (const job of [...jobs.filter(({ id }) => id !== failedInvite.id), ...retryJobs]) {
      assert.deepEqual(await processEmail(job), { delivered: true });
      assert.deepEqual(await processEmail(job), { delivered: false });
    }
    assert.equal(messages.length, 4);
    await expect(retryPath, 'POST', admin, undefined, 409);
    for (const [index, { quote, client }] of primary.entries()) {
      const email = messages.find(({ to, attachments }) => to === client.email && attachments?.length);
      assert.equal(email.attachments[0].filename, `Beltus-${quote.quoteNumber}.pdf`);
      assert.match(email.attachments[0].content.toString('ascii', 0, 8), /^%PDF/);
      assertClientTemplate(email.attachments[0].content, 'Quotation');
      assertClientFooter(email);
      assert.match(email.html, /Accept quote/);
      assert.match(email.html, /Quotation total/);
      assert.ok(email.html.includes(client.clientId));
      assert.ok(email.html.includes(quote.title));
      const invitation = messages.find(({ to, subject }) => to === client.email && subject.includes('sign-in details'));
      assertClientFooter(invitation);
      assert.match(invitation.text, /never share it/);
      assert.ok(invitation.html.includes(client.email));
      assert.ok(invitation.html.includes(client.clientId));
      assert.ok(invitation.html.includes('href="https://beltus.in/login?type=client"'));
      assert.ok(email.html.includes('href="https://beltus.in/login?type=client"'));
      assert.equal(invitation.html.includes('/reset-password'), false);
      const password = invitation.html.match(/Password<\/strong> <code>([A-Za-z0-9]{16})<\/code>/)[1];
      assert.match(password, /[A-Za-z]/);
      assert.match(password, /\d/);
      const identifier = index === 0 ? client.clientId : client.email;
      const loginDetails = { identifier, password, loginType: 'client' };
      await expect('/auth/login', 'POST', null, { ...loginDetails, loginType: 'admin' }, 401);
      const login = await request('/auth/login', 'POST', null, loginDetails);
      assert.equal(login.status, 200);
      assert.ok(login.headers.get('set-cookie').includes('beltuzAccessToken='));
      const { data } = await login.json();
      assert.equal(data.user.clientId, client.clientId);
      assert.equal(data.passwordSetupToken, undefined);
      assert.equal((await expect('/auth/login', 'POST', null, loginDetails)).user.clientId, client.clientId);
      const { quotes } = await expect('/quotes/portal', 'GET', client);
      assert.deepEqual(quotes.map(({ _id }) => _id), [quote._id]);
      const download = await request(`/quotes/portal/${quote._id}/pdf?download=true`, 'GET', client);
      assert.equal(download.status, 200);
      assert.match(download.headers.get('content-disposition'), /^attachment;/);
      assert.match(download.headers.get('cache-control'), /private, no-store/);
      assert.equal((await Quote.findById(quote._id).lean()).quoteDelivery.status, 'Sent');
    }
    assert.equal((await request(`/quotes/portal/${draft._id}/pdf`, 'GET', primary[0].client)).status, 404);
    assert.equal((await request(`/quotes/portal/${primary[0].quote._id}/pdf`, 'GET', primary[1].client)).status, 404);
    assert.equal((await request(`/quotes/${primary[0].quote._id}/pdf`, 'GET', employee)).status, 404);

    await t.test('private review shows the next invoice number without issuing or reserving it', async () => {
      const pdf = `/quotes/${draft._id}/pdf`;
      const preview = `${pdf}?document=invoice-preview`;
      const saved = await Quote.findById(draft._id).lean();
      const queued = await queue.getJobCounts();
      for (const [staff, download] of [[admin, false], [delegated, true]]) {
        const response = await request(`${preview}&download=${download}`, 'GET', staff);
        const expected = formatDocumentNumber('INV', 1000, new Date(response.headers.get('date')));
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('content-type'), 'application/pdf');
        assert.match(response.headers.get('cache-control'), /private, no-store/);
        assert.equal(response.headers.get('content-disposition'),
          `${download ? 'attachment' : 'inline'}; filename="Beltus-${expected}.pdf"`);
        const buffer = Buffer.from(await response.arrayBuffer());
        assertClientTemplate(buffer);
        assert.ok(buffer.includes(Buffer.from(`${expected} - ${draft.title}`)));
        assert.doesNotMatch(buffer.toString('latin1'), /draft invoice|for review only/i);
      }
      const quotation = await request(pdf, 'GET', admin);
      assertClientTemplate(Buffer.from(await quotation.arrayBuffer()), 'Quotation');
      assert.equal((await request(preview, 'GET', employee)).status, 404);
      assert.equal((await request(preview, 'GET', primary[0].client)).status, 403);
      assert.equal((await request(`/quotes/portal/${draft._id}/pdf?document=invoice-preview`, 'GET', primary[0].client)).status, 404);
      assert.equal((await request(`/quotes/${primary[0].quote._id}/pdf?document=invoice-preview`, 'GET', admin)).status, 409);
      assert.deepEqual(await Quote.findById(draft._id).lean(), saved);
      assert.deepEqual(await queue.getJobCounts(), queued);
    });

    assert.equal(await Invoice.countDocuments(), 0);
    assert.equal(invoices.length, 0);
    for (const [index, { client, quote }] of primary.entries()) {
      const path = `/quotes/${quote._id}`;
      const portal = `/quotes/portal/${quote._id}`;
      const accept = () => index === 0
        ? expect(`${portal}/decision`, 'POST', client, { decision: 'Accepted' })
        : expect(`${path}/status`, 'PATCH', admin, { status: 'Accepted' });
      await t.test(`${index === 0 ? 'client' : 'admin'} acceptance delivers one invoice to the registered account and email`, async () => {
        const before = invoices.length;
        const result = await accept();
        assert.equal(result.invoiceEmailSent, true);
        const { invoiceNumber } = result.invoice;
        assert.equal(result.invoice.clientId, client.id);
        assert.equal(result.invoice.clientAddress, client.billingAddress);
        assert.equal(result.invoice.quotationDate, quote.createdDate);
        assert.equal(invoiceNumber, formatDocumentNumber('INV', 1000 + index, new Date(result.invoice.issuedAt)));
        assert.equal(result.invoice.quoteNumber, quote.quoteNumber);
        assert.equal(result.invoice.total, quote.total);
        const message = invoices.at(-1);
        assert.equal(message.to, client.email);
        assertClientFooter(message);
        assert.ok(message.html.includes(invoiceNumber));
        assert.ok(message.html.includes(quote.quoteNumber));
        assert.match(message.html, /Invoice total/);
        assert.ok(message.subject.includes(invoiceNumber));
        assert.equal(message.attachments[0].filename, `Beltus-${invoiceNumber}.pdf`);
        assertClientTemplate(message.attachments[0].content);
        assert.ok(result.invoice.acceptedAt);
        assert.match(message.attachments[0].content.toString('ascii', 0, 8), /^%PDF/);
        const listed = (await expect('/quotes/portal', 'GET', client)).quotes.find(({ _id }) => _id === quote._id);
        assert.equal(listed.invoiceNumber, invoiceNumber);
        assert.ok(listed.invoiceEmailSentAt);
        const pdf = await request(`${portal}/pdf?download=true`, 'GET', client);
        assert.equal(pdf.status, 200);
        assert.ok(pdf.headers.get('content-disposition').includes(invoiceNumber));
        assert.ok(Buffer.from(await pdf.arrayBuffer()).equals(message.attachments[0].content),
          'The portal PDF should match the email attachment');
        await expect(`${portal}/pdf`, 'GET', primary[1 - index].client, undefined, 404);
        await expect(`${portal}/invoice/resend`, 'POST', primary[1 - index].client, undefined, 404);
        await accept();
        await expect(`${portal}/invoice/resend`, 'POST', client);
        await expect(`${path}/send`, 'POST', admin);
        assert.equal(await Invoice.countDocuments({ quoteId: quote._id }), 1);
        assert.equal(invoices.length, before + 1);
      });
    }

    await t.test('review refreshes the number after other invoices have been issued', async () => {
      const response = await request(`/quotes/${draft._id}/pdf?document=invoice-preview`, 'GET', admin);
      assert.equal(response.status, 200);
      const expected = formatDocumentNumber('INV', 1002, new Date(response.headers.get('date')));
      assert.equal(response.headers.get('content-disposition'), `inline; filename="Beltus-${expected}.pdf"`);
      assert.equal(await Invoice.countDocuments(), 2);
    });

    await t.test('only an admin can directly invoice a sent quote, with one PDF and no recorded acceptance', async () => {
      const { client, quoteInput } = primary[1];
      const { quote } = await expect('/quotes', 'POST', employee, { ...quoteInput, creationKey: randomUUID() }, 201);
      const path = `/quotes/${quote._id}`;
      const portal = `/quotes/portal/${quote._id}`;
      const issue = `${path}/invoice`;
      await expect(issue, 'POST', employee, undefined, 403);
      await expect(issue, 'POST', client, undefined, 403);
      await expect(`/quotes/${draft._id}/invoice`, 'POST', admin, undefined, 409);
      await expect(`${path}/status`, 'PATCH', admin, { status: 'Invoiced' }, 422);
      assert.deepEqual(await processEmail({ data: { template: 'client-quote', quoteId: quote._id, attempt: 1, idempotencyKey: 'before-invoice' } }), { delivered: true });
      const before = invoices.length;
      const result = await expect(issue, 'POST', delegated, { clientId: primary[0].client.id, email: 'override@example.invalid' });
      const { invoice } = result;
      assert.equal(invoice.invoiceNumber, formatDocumentNumber('INV', 1002, new Date(invoice.issuedAt)));
      assert.equal(invoice.quoteNumber, 'QUO100312DEC26');
      assert.equal(result.quote.status, 'Invoiced');
      assert.equal(result.quote.acceptedAt, null);
      assert.equal(invoice.acceptedAt, null);
      assert.equal(invoice.issuedAt, result.quote.invoiceIssuedAt);
      assert.equal(invoice.clientId, client.id);
      assert.equal(invoice.clientPhone, client.phone);
      assert.equal(invoice.sentByRole, 'Admin');
      assert.equal(invoice.total, quote.total);
      assert.equal(result.invoiceEmailSent, true);
      const message = invoices.at(-1);
      assert.equal(message.to, client.email);
      assertClientFooter(message);
      assert.ok(message.html.includes('href="https://beltus.in/login?type=client"'));
      assert.ok(message.text.includes('https://beltus.in/login?type=client'));
      assert.equal(message.attachments[0].filename, `Beltus-${invoice.invoiceNumber}.pdf`);
      assertClientTemplate(message.attachments[0].content);
      const listed = (await expect('/quotes/portal', 'GET', client)).quotes.find(({ _id }) => _id === quote._id);
      assert.equal(listed.invoiceNumber, invoice.invoiceNumber);
      assert.ok(listed.invoiceEmailSentAt);
      const download = await request(`${portal}/pdf?download=true`, 'GET', client);
      assert.ok(download.headers.get('content-disposition').includes(invoice.invoiceNumber));
      assert.ok(Buffer.from(await download.arrayBuffer()).equals(message.attachments[0].content));
      await expect(`${portal}/pdf`, 'GET', primary[0].client, undefined, 404);
      await expect(`${portal}/decision`, 'POST', client, { decision: 'Accepted' }, 409);
      await expect(`${path}/status`, 'PATCH', admin, { status: 'Draft' }, 409);
      await expect(path, 'PATCH', admin, quoteInput, 409);
      await expect(`${portal}/invoice/resend`, 'POST', client);
      assert.equal((await expect(issue, 'POST', admin)).invoice.invoiceNumber, invoice.invoiceNumber);
      assert.equal(invoices.length, before + 1);
      assert.equal(await Invoice.countDocuments({ quoteId: quote._id }), 1);
    });

    await t.test('parallel submissions allocate one serial per distinct quote across dates', async () => {
      const input = { ...primary[0].quoteInput, sendToClient: false, creationKey: randomUUID() };
      const submit = (body) => request('/quotes', 'POST', admin, body);
      const duplicated = await Promise.all([submit(input), submit(input)]);
      assert.deepEqual(duplicated.map(({ status }) => status).sort(), [200, 201]);
      for (const response of duplicated) {
        assert.equal((await response.json()).data.quote.quoteNumber, 'QUO100412DEC26');
      }
      const quotes = await Promise.all(['2026-12-31', '2027-01-01'].map((createdDate) =>
        expect('/quotes', 'POST', admin, { ...input, createdDate, creationKey: randomUUID() }, 201)));
      assert.deepEqual(quotes.map(({ quote }) => quote.quoteNumber.slice(0, -7)).sort(), ['QUO1005', 'QUO1006']);
      assert.ok(quotes[0].quote.quoteNumber.endsWith('31DEC26'));
      assert.ok(quotes[1].quote.quoteNumber.endsWith('01JAN27'));
    });

    await t.test('a pending quote email is superseded and direct invoice email can be retried without a second invoice', async () => {
      const { client, quoteInput } = primary[0];
      const { quote } = await expect('/quotes', 'POST', admin, { ...quoteInput, creationKey: randomUUID() }, 201);
      const path = `/quotes/${quote._id}/invoice`;
      const before = invoices.length;
      mailer.sendMail.mock.mockImplementationOnce(async () => { throw new Error('Test provider rejected invoice'); });
      const first = await expect(path, 'POST', admin);
      assert.equal(first.invoiceEmailSent, false);
      assert.ok(first.invoiceEmailMessage);
      assert.equal(first.quote.quoteDelivery.status, 'Cancelled');
      assert.deepEqual(await processEmail({ data: { template: 'client-quote', quoteId: quote._id, attempt: 1, idempotencyKey: 'late-quote' } }), { delivered: false });
      const pdf = await request(`/quotes/portal/${quote._id}/pdf`, 'GET', client);
      assert.equal(pdf.status, 200);
      const retries = await Promise.all([expect(path, 'POST', admin), expect(path, 'POST', delegated)]);
      assert.ok(retries.some(({ invoiceEmailSent }) => invoiceEmailSent));
      assert.ok(retries.every(({ invoice }) => invoice.invoiceNumber === first.invoice.invoiceNumber));
      assert.equal(invoices.length, before + 1);
      assert.ok(Buffer.from(await pdf.arrayBuffer()).equals(invoices.at(-1).attachments[0].content));
    });

    await t.test('direct billing rejects closed and out-of-date quotes', async () => {
      for (const status of ['Cancelled', 'Declined', 'Expired', 'Sent']) {
        const { quote } = await expect('/quotes', 'POST', admin, {
          ...primary[0].quoteInput, creationKey: randomUUID(), sendToClient: false, status, validUntil: '2020-01-01',
        }, 201);
        await expect(`/quotes/${quote._id}/invoice`, 'POST', admin, undefined, 409);
        assert.equal(await Invoice.exists({ quoteId: quote._id }), null);
      }
    });

    const { PasswordResetToken } = await import('../src/models/password-reset-token.model.js');
    const createClientInvitationCredentials = async (user) => {
      const token = randomBytes(32).toString('hex');
      const password = 'Legacy42';
      await PasswordResetToken.create({
        userId: user._id, email: user.email, expiresAt: new Date(Date.now() + 60_000),
        tokenHash: createHash('sha256').update(token).digest('hex'),
        temporaryPasswordHash: createHmac('sha256', process.env.JWT_REFRESH_SECRET)
          .update(`beltus-client-invite:${user._id}:${password}`).digest('hex'),
        temporaryPasswordAttempts: 0,
      });
      return { token, password };
    };

    const { client: legacy } = await expect('/clients', 'POST', admin, {
      name: 'Legacy Client', company: 'Example Company', email: 'legacy-client@example.invalid', sendInvitation: true,
    }, 201);
    await User.updateOne({ _id: legacy.id }, {
      $set: { clientInvite: { status: 'Sent', attempt: 1, updatedAt: new Date() } },
      $unset: { clientInvitePasswordPending: '' },
    });
    const { token: legacyToken, password: legacyPassword } = await createClientInvitationCredentials(await User.findById(legacy.id).lean());
    const legacyLogin = { identifier: legacy.clientId, password: legacyPassword, loginType: 'client' };
    await expect('/auth/login', 'POST', null, legacyLogin, 401);
    assert.equal((await expect('/clients', 'GET', admin)).clients.find(({ id }) => id === legacy.id).legacyInvitation, true);
    const reissuePath = `/clients/${legacy.id}/retry-invitation`;
    await expect(reissuePath, 'POST', admin, {}, 409);
    await expect(reissuePath, 'POST', employee, { replaceLegacyPassword: true }, 403);
    await expect(reissuePath, 'POST', admin, { replaceLegacyPassword: true });
    const reissueJob = { data: { template: 'client-invitation', userId: legacy.id, attempt: 2, idempotencyKey: 'legacy-reissue' } };
    assert.deepEqual(await processEmail(reissueJob), { delivered: true });
    assert.deepEqual(await processEmail(reissueJob), { delivered: false });
    const replacementPassword = messages.at(-1).html.match(/Password<\/strong> <code>([A-Za-z0-9]{16})<\/code>/)[1];
    await expect('/auth/reset-password', 'POST', null, { token: legacyToken, password: 'replacement-password' }, 400);
    for (const identifier of [legacy.clientId, legacy.email]) {
      const session = await expect('/auth/login', 'POST', null, { identifier, password: replacementPassword, loginType: 'client' });
      assert.equal(session.user.clientId, legacy.clientId);
      assert.equal(session.passwordSetupToken, undefined);
    }

    const sendPath = `/quotes/${draft._id}/send`;
    const queued = await expect(sendPath, 'POST', admin);
    assert.equal(queued.quote.quoteDelivery.status, 'Pending');
    const rejected = createEmailProcessor({ sendEmail: async () => { throw new Error('Brevo rejected the email (HTTP 401).'); } });
    const draftJob = { data: { template: 'client-quote', quoteId: draft._id, attempt: 1, idempotencyKey: 'draft-1' } };
    assert.deepEqual(await rejected(draftJob), { delivered: false });
    assert.equal((await Quote.findById(draft._id).lean()).quoteDelivery.status, 'Failed');
    assert.equal((await expect(sendPath, 'POST', admin)).quote.quoteDelivery.attempt, 2);
    assert.deepEqual(await processEmail(draftJob), { delivered: false });
    assert.deepEqual(await processEmail({ data: { ...draftJob.data, attempt: 2, idempotencyKey: 'draft-2' } }), { delivered: true });

    await t.test('edits and billing retain the original package, including commas inside features', async () => {
      const { client, quoteInput } = primary[0];
      const features = ['Design, build and launch', 'Mobile layout'];
      const selected = await Package.create({
        category: 'websites', name: 'Web studio', price: '500', priceType: 'One-time', features,
        note: 'Includes deployment', delivery: '10 days', minimumDuration: '1 year', support: '12 months',
        benefits: ['Easy updates'], termsAndConditions: 'Annual renewal',
      });
      const input = {
        ...quoteInput, creationKey: randomUUID(), sendToClient: false,
        items: [{ ...quoteInput.items[0], packageId: selected.id, description: features.join('\n'), packageNote: 'Override' }],
      };
      const { quote } = await expect('/quotes', 'POST', admin, input, 201);
      assert.equal(quote.items[0].packageNote, selected.note);
      assert.deepEqual(quote.items[0].packageDetails.features, features);
      await Package.updateOne({ _id: selected.id }, { $set: { note: 'New note', features: ['Revised offering'] } });
      const path = `/quotes/${quote._id}`;
      const { quote: saved } = await expect(path, 'PATCH', admin, {
        ...input, title: 'Updated title', status: 'Sent', items: quote.items,
      });
      assert.equal(saved.quoteNumber, quote.quoteNumber);
      assert.deepEqual(saved.items[0].packageDetails.features, features);
      const { invoice } = await expect(`${path}/invoice`, 'POST', admin);
      assert.equal(invoice.items[0].packageNote, selected.note);
      assert.equal(invoice.items[0].packageSupport, selected.support);
      assert.equal(invoice.items[0].packageDelivery, selected.delivery);
      assert.equal(invoice.items[0].packageMinimumDuration, selected.minimumDuration);
      assert.deepEqual(invoice.items[0].packageDetails, quote.items[0].packageDetails);
      const pdf = await request(`/quotes/portal/${quote._id}/pdf?document=quotation`, 'GET', client);
      assert.equal(pdf.status, 200);
      assert.ok(pdf.headers.get('content-disposition').includes(quote.quoteNumber));
      assertClientTemplate(Buffer.from(await pdf.arrayBuffer()), 'Quotation');
    });

    await t.test('multi-item quotes share a pricing page in email and the portal and retain long descriptions', async () => {
      const { client, quoteInput } = primary[0];
      const features = Array.from({ length: 39 }, (_, i) => `Feature ${i + 1}`.padEnd(i === 38 ? 31 : 27, '.'));
      const description = features.join(', ');
      assert.equal(description.length, 1133);
      const input = {
        ...quoteInput, creationKey: randomUUID(),
        items: [
          { ...quoteInput.items[0], title: 'Dynamic Website', description },
          { title: 'Hosting', quantity: 1, rate: 250, description: 'Managed backups' },
        ],
      };
      const { quote } = await expect('/quotes', 'POST', admin, input, 201);
      assert.equal(quote.items[0].description, description);
      const portal = await expect('/quotes/portal', 'GET', client);
      assert.equal(portal.quotes.find((item) => item._id === quote._id).items[0].description, description);
      const job = { template: 'client-quote', quoteId: quote._id, attempt: 1, idempotencyKey: 'long-description' };
      assert.deepEqual(await processEmail({ data: job }), { delivered: true });
      assert.equal(messages.at(-1).to, client.email);
      const attachment = messages.at(-1).attachments[0].content;
      const download = await request(`/quotes/portal/${quote._id}/pdf`, 'GET', client);
      assert.equal(download.status, 200);
      for (const pdf of [attachment, Buffer.from(await download.arrayBuffer())]) {
        assertClientTemplate(pdf, 'Quotation');
        assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b/g).length, 3);
      }
      const { invoice } = await expect(`/quotes/${quote._id}/invoice`, 'POST', admin);
      assert.equal(invoice.items[0].description, description);
      assertClientTemplate(invoices.at(-1).attachments[0].content, 'Invoice');

      const longest = Array.from({ length: 40 }, (_, i) => `Feature ${i + 1}`.padEnd(160, '.')).join(', ');
      const draftInput = { ...input, sendToClient: false, creationKey: randomUUID(), items: [{ ...input.items[0], description: longest }] };
      const { quote: draft } = await expect('/quotes', 'POST', admin, draftInput, 201);
      assert.equal(draft.items[0].description, longest);
      const oversized = await request('/quotes', 'POST', admin, {
        ...draftInput, creationKey: randomUUID(), items: [{ ...input.items[0], description: longest + '!' }],
      });
      assert.equal(oversized.status, 422);
      assert.equal((await oversized.json()).error.fields[0].field, 'items.0.description');
    });

    await t.test('failed admin invoice email leaves a downloadable invoice and can be retried once', async () => {
      const { client, quoteInput } = primary[0];
      const before = invoices.length;
      const { quote } = await expect('/quotes', 'POST', admin, {
        ...quoteInput, sendToClient: false, creationKey: randomUUID(),
      }, 201);
      mailer.sendMail.mock.mockImplementationOnce(async () => { throw new Error('Test provider rejected invoice'); });
      const accepted = await expect(`/quotes/${quote._id}`, 'PATCH', admin, { ...quoteInput, status: 'Accepted' });
      assert.equal(accepted.invoiceEmailSent, false);
      assert.equal(accepted.quote.invoiceEmailSentAt, null);
      assert.equal(invoices.length, before);
      const pdf = await request(`/quotes/portal/${quote._id}/pdf`, 'GET', client);
      assert.ok(pdf.headers.get('content-disposition').includes(accepted.invoice.invoiceNumber));
      assert.equal(invoices.length, before);
      const retry = await expect(`/quotes/${quote._id}/send`, 'POST', admin);
      assert.ok(retry.quote.invoiceEmailSentAt);
      assert.equal(invoices.at(-1).to, client.email);
      assert.equal(retry.invoice.invoiceNumber, accepted.invoice.invoiceNumber);
      await expect(`/quotes/portal/${quote._id}/invoice/resend`, 'POST', client);
      assert.equal(invoices.length, before + 1);
      await expect(`/quotes/${quote._id}`, 'PATCH', admin, { ...quoteInput, status: 'Accepted', clientId: primary[1].client.id }, 409);
    });

    await t.test('creating an accepted quote issues and emails one invoice even on replay', async () => {
      const before = invoices.length;
      const input = { ...primary[0].quoteInput, status: 'Accepted', sendToClient: false, creationKey: randomUUID() };
      const created = await expect('/quotes', 'POST', admin, input, 201);
      assert.ok(created.invoiceEmailSent);
      assert.equal((await expect('/quotes', 'POST', admin, input)).invoice.invoiceNumber, created.invoice.invoiceNumber);
      assert.equal(invoices.length, before + 1);
    });

    await t.test('a declined quote never generates an invoice and a late quote job cannot send one', async () => {
      const { client, quoteInput } = primary[0];
      const before = invoices.length;
      const { quote } = await expect('/quotes', 'POST', admin, { ...quoteInput, creationKey: randomUUID() }, 201);
      await expect(`/quotes/portal/${quote._id}/decision`, 'POST', client, { decision: 'Declined' });
      await expect(`/quotes/portal/${quote._id}/invoice/resend`, 'POST', client, undefined, 404);
      assert.equal(await Invoice.exists({ quoteId: quote._id }), null);
      assert.deepEqual(await processEmail({ data: { ...draftJob.data, quoteId: quote._id } }), { delivered: false });
      assert.equal(invoices.length, before);
    });

    await t.test('acceptance before the quote worker runs sends only the invoice to the current registered email', async () => {
      const { client, quoteInput } = primary[0];
      const before = invoices.length;
      const { quote } = await expect('/quotes', 'POST', admin, { ...quoteInput, creationKey: randomUUID() }, 201);
      const email = 'updated-invoice-address@example.invalid';
      await User.updateOne({ _id: client.id }, { $set: { email } });
      const accepted = await expect(`/quotes/${quote._id}/status`, 'PATCH', admin, { status: 'Accepted' });
      assert.equal(accepted.invoiceEmailSent, true);
      assert.equal(accepted.invoice.clientEmail, email);
      assert.equal(invoices.at(-1).to, email);
      assert.deepEqual(await processEmail({ data: { ...draftJob.data, quoteId: quote._id } }), { delivered: false });
      assert.equal(invoices.length, before + 1);
    });

    await t.test('only admins can delete an accepted quote and its invoice', async () => {
      const quotePath = `/quotes/${draft._id}`;
      await expect(quotePath, 'DELETE', employee, undefined, 404);
      await expect(quotePath, 'DELETE', admin);
      assert.equal(await Quote.exists({ _id: draft._id }), null);

      const { client, quoteInput } = primary[1];
      const { quote: billedQuote } = await expect('/quotes', 'POST', employee, {
        ...quoteInput, sendToClient: false, creationKey: randomUUID(),
      }, 201);
      const billedPath = `/quotes/${billedQuote._id}`;
      await expect(`${billedPath}/status`, 'PATCH', admin, { status: 'Accepted' });
      assert.ok(await Invoice.exists({ quoteId: billedQuote._id }));
      await expect(billedPath, 'DELETE', client, undefined, 403);
      await expect(billedPath, 'DELETE', employee, undefined, 403);
      await expect(`${billedPath}/status`, 'PATCH', admin, { status: 'Sent' });
      await expect(billedPath, 'DELETE', employee, undefined, 403);
      await Quote.updateOne({ _id: billedQuote._id }, { $set: { invoiceEmailSendingAt: new Date() } });
      await expect(billedPath, 'DELETE', delegated, undefined, 409);
      assert.ok(await Quote.exists({ _id: billedQuote._id }));
      assert.ok(await Invoice.exists({ quoteId: billedQuote._id }));
      await Quote.updateOne({ _id: billedQuote._id }, { $unset: { invoiceEmailSendingAt: 1 } });
      await expect(billedPath, 'DELETE', delegated);
      assert.equal(await Quote.exists({ _id: billedQuote._id }), null);
      assert.equal(await Invoice.exists({ quoteId: billedQuote._id }), null);
      await expect(`/quotes/portal/${billedQuote._id}/pdf`, 'GET', client, undefined, 404);
    });

    await t.test('sent quotes and invoices are counted once across the entire permitted register', async () => {
      const clientId = new mongoose.Types.ObjectId();
      const route = '/quotes?includeInvoiceSummary=true&clientId=' + clientId;
      const summary = async (staff) => (await expect(route, 'GET', staff)).invoiceSummary;
      assert.deepEqual(await summary(admin), { count: 0, total: 0 });
      const base = {
        clientId, clientName: 'Invoice fixture', clientEmail: 'summary@example.invalid',
        title: 'Invoice summary', createdDate: new Date('2024-01-01'), validUntil: new Date('2099-01-01'),
        items: [{ title: 'Design', quantity: 1, rate: 100, amount: 100 }],
        subtotal: 100, discountTotal: 0, taxTotal: 18, total: 118, createdById: employee._id,
      };
      const [sent, draft] = await Quote.create([
        { ...base, quoteNumber: 'SUMMARY-C', status: 'Sent', total: 35000 },
        { ...base, quoteNumber: 'SUMMARY-DRAFT', status: 'Draft', total: 15000 },
      ]);
      const beforeBilling = await expect(route, 'GET', admin);
      assert.deepEqual(beforeBilling.invoiceSummary, { count: 0, total: 0 });
      assert.deepEqual(beforeBilling.awaitingSummary, { count: 1, total: 35000 });
      await Quote.updateOne({ _id: draft._id }, { $set: { status: 'Declined' } });
      const [accepted, direct] = await Quote.create([
        { ...base, quoteNumber: 'SUMMARY-A', status: 'Accepted', invoiceNumber: 'INV-A' },
        { ...base, quoteNumber: 'SUMMARY-B', status: 'Invoiced', invoiceNumber: 'INV-B', createdById: admin._id },
        { ...base, quoteNumber: 'SUMMARY-D', status: 'Accepted', total: 0.15 },
      ]);
      await Invoice.create([
        { ...base, quoteId: accepted._id, quoteNumber: accepted.quoteNumber, invoiceNumber: 'INV-A', issuedAt: new Date() },
        { ...base, quoteId: direct._id, quoteNumber: direct.quoteNumber, invoiceNumber: 'INV-B', issuedAt: new Date(), total: 240.35 },
      ]);
      assert.deepEqual(await summary(admin), { count: 3, total: 358.50 });
      assert.deepEqual(await summary(employee), { count: 2, total: 118.15 });
      await Quote.updateOne({ _id: accepted._id }, { $set: { status: 'Sent', total: 999 } });
      await Quote.insertMany(Array.from({ length: 500 }, (_, index) => ({
        ...base, quoteNumber: 'SUMMARY-DRAFT-' + index, status: 'Draft', createdDate: new Date('2025-01-01'),
      })));
      const result = await expect(route, 'GET', admin);
      assert.equal(result.quotes.length, 500);
      assert.ok(result.quotes.every((row) => row.status === 'Draft'));
      assert.deepEqual(result.invoiceSummary, { count: 3, total: 358.50 });
      assert.deepEqual(result.awaitingSummary, { count: 1, total: 35000 });
      assert.deepEqual(await summary(employee), { count: 2, total: 118.15 });
      await expect('/quotes/' + accepted.id, 'DELETE', admin);
      assert.deepEqual(await summary(employee), { count: 1, total: 0.15 });
      await Quote.updateOne({ _id: sent._id }, { $set: { status: 'Invoiced', invoiceNumber: 'INV-C' } });
      const afterBilling = await expect(route, 'GET', employee);
      assert.deepEqual(afterBilling.awaitingSummary, { count: 0, total: 0 });
      assert.deepEqual(afterBilling.invoiceSummary, { count: 2, total: 35000.15 });
      await Invoice.deleteMany({ clientId });
      await Quote.deleteMany({ clientId });
    });

    await t.test('the API delivers credentials and the quote once when the email worker is offline', async () => {
      const outgoing = [];
      queue.getWorkersCount.mock.mockImplementationOnce(async () => 0);
      mailer.sendMail.mock.mockImplementationOnce(async (message) => { outgoing.push(message); });
      const { client } = await expect('/clients', 'POST', admin, {
        name: 'New Client', company: 'Example', email: 'offline@example.invalid', sendInvitation: true,
      }, 201);
      assert.equal(client.invitationStatus, 'Sent');
      const invitation = outgoing[0];
      assert.equal(invitation.to, client.email);
      assert.ok(invitation.html.includes(client.clientId));
      assert.ok(invitation.html.includes('https://beltus.in/login?type=client'));
      const password = invitation.html.match(/<code>([A-Za-z0-9]{16})<\/code>/)[1];
      assert.ok(!JSON.stringify(client).includes(password));
      await expect('/auth/login', 'POST', null, { identifier: client.clientId, password, loginType: 'client' });
      queue.getWorkersCount.mock.mockImplementationOnce(async () => 0);
      mailer.sendMail.mock.mockImplementationOnce(async (message) => { outgoing.push(message); });
      const { quote } = await expect('/quotes', 'POST', admin, {
        ...primary[1].quoteInput, clientId: client.id, creationKey: randomUUID(),
      }, 201);
      assert.equal(quote.quoteDelivery.status, 'Sent');
      assert.equal(outgoing[1].to, client.email);
      assertClientTemplate(outgoing[1].attachments[0].content, 'Quotation');
      assert.deepEqual(await processEmail({ data: { template: 'client-invitation', userId: client.id, attempt: 1, idempotencyKey: 'late-invite' } }), { delivered: false });
      assert.deepEqual(await processEmail({ data: { template: 'client-quote', quoteId: quote._id, attempt: 1, idempotencyKey: 'late-quote' } }), { delivered: false });
    });

    await t.test('resending sign-in details rotates a sent password only after provider acceptance', async () => {
      const { RefreshSession } = await import('../src/models/refresh-session.model.js');
      const { client } = primary[0];
      const original = messages.find(({ to, subject }) => to === client.email && subject.includes('sign-in details'));
      const login = { identifier: client.clientId, password: original.html.match(/<code>(\w+)<\/code>/)[1], loginType: 'client' };
      const current = (await expect('/clients', 'GET', admin)).clients.find(({ id }) => id === client.id);
      assert.equal(current.invitationStatus, 'Sent');
      const confirmation = { replacePassword: true, expectedEmail: current.email, expectedAttempt: current.invitationAttempt };
      await expect(retryPath, 'POST', employee, confirmation, 403);
      await expect(retryPath, 'POST', client, confirmation, 403);
      await expect(retryPath, 'POST', admin, { ...confirmation, expectedEmail: 'other@example.invalid' }, 409);
      const queued = await expect(retryPath, 'POST', admin, confirmation);
      assert.equal(queued.invitationStatus, 'Pending');
      assert.equal(queued.invitationAttempt, current.invitationAttempt + 1);
      await expect(retryPath, 'POST', admin, confirmation, 409);
      const job = (await queue.getJobs(['waiting'])).find(({ data }) =>
        data.template === 'client-invitation' && data.userId === client.id && data.attempt === queued.invitationAttempt);
      assert.ok(job);
      assert.equal(job.data.password, undefined);
      assert.deepEqual(await rejectInvitation(job), { delivered: false });
      await expect('/auth/login', 'POST', null, login);
      assert.ok(await RefreshSession.exists({ userId: client.id, revokedAt: null }));

      let outgoing;
      queue.getWorkersCount.mock.mockImplementationOnce(async () => 0);
      mailer.sendMail.mock.mockImplementationOnce(async (message) => { outgoing = message; });
      const sent = await expect(retryPath, 'POST', admin, { ...confirmation, expectedAttempt: queued.invitationAttempt });
      assert.equal(sent.invitationStatus, 'Sent');
      assert.equal(outgoing.to, current.email);
      assertClientFooter(outgoing);
      assert.ok(outgoing.html.includes(client.clientId));
      assert.ok(outgoing.html.includes('https://beltus.in/login?type=client'));
      const password = outgoing.html.match(/<code>([A-Za-z0-9]{16})<\/code>/)[1];
      assert.notEqual(password, login.password);
      assert.ok(!JSON.stringify(sent).includes(password));
      assert.equal(await RefreshSession.exists({ userId: client.id, revokedAt: null }), null);
      await expect('/auth/login', 'POST', null, login, 401);
      await expect('/auth/login', 'POST', null, { ...login, password });
    });

    await t.test('a first resend for a manual account cannot follow a later address change', async () => {
      const password = 'manual-test-password';
      const { client } = await expect('/clients', 'POST', admin, {
        name: 'Manual client', email: 'manual@example.invalid', password,
      }, 201);
      const path = `/clients/${client.id}`;
      const resend = { replacePassword: true, expectedEmail: client.email, expectedAttempt: 0 };
      await expect(path, 'PATCH', admin, { status: 'Inactive' });
      await expect(path + '/retry-invitation', 'POST', admin, resend, 404);
      await expect(path, 'PATCH', admin, { status: 'Active' });
      const queued = await expect(path + '/retry-invitation', 'POST', admin, resend);
      assert.equal(queued.invitationAttempt, 1);
      await expect(path, 'PATCH', admin, { email: 'manual-changed@example.invalid' });
      const count = messages.length;
      assert.deepEqual(await processEmail({ data: {
        template: 'client-invitation', userId: client.id, attempt: 1, idempotencyKey: 'manual-resend',
      } }), { delivered: false });
      assert.equal(messages.length, count);
      await expect('/auth/login', 'POST', null, { identifier: client.clientId, password, loginType: 'client' });
    });

    await t.test('only active clients appear in quote selection and password resets follow the saved address', async () => {
      const { client } = await expect('/clients', 'POST', admin, {
        name: 'Riya', company: 'Example', email: 'original@example.invalid', password: 'original-test-password',
      }, 201);
      const path = `/clients/${client.id}`;
      const requestLink = async (email) => {
        let message;
        mailer.sendMail.mock.mockImplementationOnce(async (outgoing) => { message = outgoing; });
        await expect('/auth/forgot-password', 'POST', null, { email });
        assert.equal(message.to, email);
        assert.equal((await PasswordResetToken.findOne({ userId: client.id })).email, email);
        assertClientFooter(message);
        assert.match(message.html, /15 minutes/);
        return message.text.match(/token=([a-f0-9]{64})/)[1];
      };
      const previous = await requestLink(client.email);
      const email = 'updated@example.invalid';
      const password = 'client-new-test-password';
      await expect(path, 'PATCH', admin, { email });
      await expect('/auth/reset-password', 'POST', null, { token: previous, password }, 400);
      const token = await requestLink(email);
      await expect('/auth/reset-password', 'POST', null, { token, password });
      await expect('/auth/login', 'POST', null, { identifier: email, password, loginType: 'client' });
      for (const status of ['Inactive', 'Active']) {
        await expect(path, 'PATCH', admin, { status });
        for (const staff of [admin, employee]) {
          const { clients } = await expect('/quotes/clients', 'GET', staff);
          assert.equal(clients.some(({ id }) => id === client.id), status === 'Active');
        }
      }
    });

    const { setName } = await mongoose.connection.db.admin().command({ hello: 1 });
    await t.test('delete removes a client and account data from MongoDB', { skip: !setName }, async () => {
      const { ClientDetails } = await import('../src/models/client-details.model.js');
      const { RefreshSession } = await import('../src/models/refresh-session.model.js');
      const { client, quote } = primary[1];
      const { Project } = await import('../src/models/project.model.js');
      const { ActivityLog } = await import('../src/models/activity-log.model.js');
      const project = await Project.create({
        clientId: client.id, clientName: client.name, clientCompany: client.company, clientEmail: client.email,
        title: 'Project to keep', serviceType: 'Other', dueDate: new Date(), createdBy: { userId: admin.id },
      });
      await ActivityLog.create({ entityId: client.id, entityType: 'Client', action: 'updated' });
      const clientPath = `/clients/${client.id}`;
      const related = { userId: client.id };
      const beforeDelete = await User.findById(client.id).lean();
      await createClientInvitationCredentials(beforeDelete);
      assert.ok(await RefreshSession.exists(related));
      assert.ok(await PasswordResetToken.exists(related));
      assert.ok(await ClientDetails.exists(related));
      await expect(clientPath, 'DELETE', employee, undefined, 403);
      await expect(`/clients/${employee.id}`, 'DELETE', admin, undefined, 404);
      await Quote.updateOne({ _id: quote._id }, { $set: { invoiceEmailSendingAt: new Date() } });
      await expect(clientPath, 'DELETE', admin, undefined, 409);
      assert.ok(await ClientDetails.exists(related));
      await Quote.updateOne({ _id: quote._id }, { $unset: { invoiceEmailSendingAt: '' } });
      await expect(clientPath, 'DELETE', admin);
      assert.equal(await User.exists({ _id: client.id }), null);
      assert.equal(await ClientDetails.exists(related), null);
      assert.equal(await RefreshSession.exists(related), null);
      assert.equal(await PasswordResetToken.exists(related), null);
      const { getOrCreateClientDetails } = await import('../src/services/client-details.service.js');
      await assert.rejects(getOrCreateClientDetails(beforeDelete), { code: 'ACCOUNT_REMOVED' });
      assert.equal(await ClientDetails.exists(related), null);
      assert.equal(await ActivityLog.exists({ entityId: client.id }), null);
      const kept = await Project.findById(project._id);
      assert.equal(kept.clientName, 'Former client');
      assert.equal(kept.clientEmail, '');
      assert.equal(kept.clientCompany, '');
      assert.equal(kept.clientId, null);
      assert.equal(String(kept.createdBy.userId), admin.id);
      const archived = await Quote.findById(quote._id);
      const bill = await Invoice.findOne({ quoteId: quote._id });
      for (const record of [archived, bill]) {
        assert.equal(record.total, quote.total);
        assert.equal(record.clientRemoved, true);
        assert.equal(record.clientName, 'Former client');
        assert.equal(record.clientId, null);
        for (const key of ['clientCompany', 'clientEmail', 'clientCode', 'clientPhone', 'clientAddress']) {
          assert.equal(record[key], '');
        }
        await record.validate();
      }
      assert.equal(archived.quoteDelivery, undefined);
      assert.equal(archived.invoiceNumber, bill.invoiceNumber);
      const archivedPath = `/quotes/${quote._id}`;
      await expect(`${archivedPath}/send`, 'POST', admin, undefined, 409);
      await expect(`${archivedPath}/invoice`, 'POST', admin, undefined, 409);
      const download = await request(`${archivedPath}/pdf`, 'GET', admin);
      assert.equal(download.status, 200);
      assertClientTemplate(Buffer.from(await download.arrayBuffer()));
      assert.equal((await Quote.findById(primary[0].quote._id)).clientEmail, primary[0].client.email);
      await expect('/auth/me', 'GET', client, undefined, 401);
      await expect(clientPath, 'DELETE', admin, undefined, 404);
      const replacement = await expect('/clients', 'POST', employee, {
        name: 'Replacement Client', company: 'Example Company', email: client.email, sendInvitation: true,
      }, 201);
      assert.notEqual(replacement.client.clientId, client.clientId);
      assert.equal(replacement.client.email, client.email);
      await expect(`/quotes/portal/${quote._id}/pdf`, 'GET', replacement.client, undefined, 404);
      assert.deepEqual(await processEmail({ data: {
        template: 'client-invitation', userId: client.id, attempt: 1, idempotencyKey: 'deleted-client',
      } }), { delivered: false });
      assert.deepEqual(await processEmail({ data: {
        template: 'client-quote', quoteId: quote._id, attempt: 1, idempotencyKey: 'removed-quote-contact',
      } }), { delivered: false });
    });

    await t.test('registration reclaims a previously soft-deleted client email and recovers a stale ID counter', { skip: !setName }, async () => {
      const { ClientDetails } = await import('../src/models/client-details.model.js');
      const { Counter } = await import('../src/models/counter.model.js');
      const email = 'previously-deleted@example.invalid';
      const payload = { name: 'Returning Client', company: 'Example Company', email, sendInvitation: true };
      const { client: original } = await expect('/clients', 'POST', admin, payload, 201);
      await User.updateOne({ _id: original.id }, { $set: { isActive: false, deletedAt: new Date() } });
      await createClientInvitationCredentials(await User.findById(original.id).lean());
      await Counter.updateOne({ _id: 'client:' + original.clientId.split('-')[0] }, { $set: { value: 0 } });
      const { client: allocated } = await expect('/clients', 'POST', admin, {
        ...payload, email: 'stale-id-counter@example.invalid',
      }, 201);
      const sequence = (value) => Number(value.split('-')[1] || 1);
      assert.ok(sequence(allocated.clientId) > sequence(original.clientId));
      await Counter.updateOne({ _id: 'client:' + original.clientId.split('-')[0] }, { $set: { value: 0 } });

      const attempts = await Promise.all([
        request('/clients', 'POST', admin, { ...payload, email: email.toUpperCase() }),
        request('/clients', 'POST', employee, payload),
      ]);
      assert.deepEqual(attempts.map(({ status }) => status).sort(), [201, 409]);
      const { data: { client: replacement } } = await attempts.find(({ status }) => status === 201).json();
      assert.notEqual(replacement.clientId, original.clientId);
      assert.equal(replacement.email, email);
      assert.equal(replacement.invitationStatus, 'Pending');
      assert.equal(await User.exists({ _id: original.id }), null);
      assert.equal(await ClientDetails.exists({ userId: original.id }), null);
      assert.equal(await PasswordResetToken.exists({ userId: original.id }), null);

      await User.updateOne({ _id: replacement.id }, { $set: { isActive: false } });
      await expect('/clients', 'POST', admin, payload, 409);
      assert.ok(await User.exists({ _id: replacement.id }));
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await closeQueues();
    if (redis && redis.status !== 'wait') await redis.quit();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
