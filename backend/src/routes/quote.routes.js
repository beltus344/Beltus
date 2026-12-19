import { createHash } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { Counter } from '../models/counter.model.js';
import { Quote } from '../models/quote.model.js';
import { Package } from '../models/package.model.js';
import { Invoice } from '../models/invoice.model.js';
import { User } from '../models/user.model.js';
import { Role } from '../models/role.model.js';
import { getOrCreateClientDetails, clientName, registeredClientPhone } from '../services/client-details.service.js';
import { mailer } from '../config/email.js';
import { HttpError } from '../utils/http-error.js';
import { generateClientPdf, pendingQuoteDelivery, quoteDeliveryInProgress } from '../services/client-quote-delivery.service.js';

const router = Router();
const idSchema = z.string().regex(/^[a-f\d]{24}$/i);
const itemSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(1000).default(''),
  packageId: idSchema.nullable().optional().default(null),
  packageName: z.string().trim().max(120).optional().default(''),
  packageNote: z.string().trim().max(500).optional().default(''),
  packageDelivery: z.string().trim().max(80).optional().default(''),
  packageSupport: z.string().trim().max(100).optional().default(''),
  packageMinimumDuration: z.string().trim().max(80).optional().default(''),
  quantity: z.coerce.number().min(0.01).max(1000000),
  adjustmentPercent: z.coerce.number().min(-100).max(1000).default(0),
  rate: z.coerce.number().min(0).max(1000000000),
  taxable: z.boolean().default(true),
});
const quoteInputSchema = z.object({
  title: z.string().trim().min(2).max(180),
  description: z.string().trim().max(10000).default(''),
  clientId: idSchema,
  status: z.enum(['Draft', 'Sent', 'Accepted', 'Cancelled', 'Declined', 'Expired']).default('Draft'),
  items: z.array(itemSchema).min(1).max(100),
  taxRate: z.coerce.number().min(0).max(100).default(18),
  pricesIncludeTax: z.boolean().default(false),
  discountType: z.enum(['none', 'percent', 'fixed']).default('none'),
  discountValue: z.coerce.number().min(0).max(1000000000).default(0),
  createdDate: z.coerce.date().default(() => new Date()),
  validUntil: z.coerce.date(),
  terms: z.string().trim().max(5000).default(''),
});
const statusSchema = z.object({ status: z.enum(['Draft', 'Sent', 'Accepted', 'Cancelled', 'Declined', 'Expired']) });
async function requireQuoteManager(request, _response, next) {
  try {
    const roles = await Role.find({ _id: { $in: request.user.roleIds } }).select('name').lean();
    const names = new Set(roles.map((item) => String(item.name || '').trim().toLowerCase()));
    const isAdmin = names.has('admin') || names.has('super admin');
    const role = isAdmin ? 'admin' : names.has('employee') ? 'employee' : '';
    if (!role) throw new HttpError(403, 'QUOTE_ACCESS_DENIED', 'Only Admin, Super Admin, and Employee accounts can manage quotes.');
    request.quoteRole = role;
    next();
  } catch (error) { next(error); }
}

function quoteOwnerQuery(request, id) {
  return { ...(id ? { _id: id } : {}), ...(request.quoteRole === 'admin' ? {} : { createdById: request.user.id }) };
}

function assertEmployeeQuoteEditable(request, quote) {
  if (request.quoteRole === 'employee' && !['Draft', 'Sent'].includes(quote.status)) {
    throw new HttpError(403, 'QUOTE_STATUS_ADMIN_MANAGED', 'This quote status is managed by Admin. Employees can edit only Draft or Sent quotes.');
  }
}

function assertEmployeeStatusAllowed(request, status) {
  if (request.quoteRole === 'employee' && !['Draft', 'Sent'].includes(status)) {
    throw new HttpError(403, 'QUOTE_STATUS_ADMIN_MANAGED', 'Employees can set a quote status to Draft or Sent only.');
  }
}

async function findAccessibleQuote(request, id) {
  const quote = await Quote.findOne(quoteOwnerQuery(request, id));
  if (!quote) throw new HttpError(404, 'QUOTE_NOT_FOUND', 'Quote was not found or is not assigned to your account.');
  return quote;
}

async function senderDetails(request) {
  const user = await User.findById(request.user.id).select('firstName lastName email').lean();
  if (!user) throw new HttpError(401, 'INVALID_SESSION', 'Your account could not be verified. Sign in again.');
  return {
    name: request.quoteRole === 'admin' ? 'Admin' : [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || user.email,
    email: user.email,
    role: request.quoteRole === 'admin' ? 'Admin' : 'Employee',
  };
}

function calculateTotals(input) {
  const items = input.items.map((item) => {
    const grossAmount = Math.max(0, item.quantity * item.rate * (1 + item.adjustmentPercent / 100));
    const amount = grossAmount;
    return { ...item, amount: Math.round(amount * 100) / 100 };
  });
  const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
  const taxableSubtotal = items.filter((item) => item.taxable).reduce((sum, item) => sum + item.amount, 0);
  const discountTotal = Math.min(subtotal, input.discountType === 'percent'
    ? subtotal * Math.min(input.discountValue, 100) / 100
    : input.discountType === 'fixed' ? input.discountValue : 0);
  const taxableDiscount = subtotal ? discountTotal * taxableSubtotal / subtotal : 0;
  const taxTotal = input.pricesIncludeTax && taxableSubtotal
    ? (taxableSubtotal - taxableDiscount) * input.taxRate / 100 : 0;
  return {
    items,
    subtotal: Math.round(subtotal * 100) / 100,
    discountTotal: Math.round(discountTotal * 100) / 100,
    taxTotal: Math.round(taxTotal * 100) / 100,
    total: Math.round((subtotal - discountTotal + taxTotal) * 100) / 100,
  };
}

async function findClient(clientId) {
  const clientRole = await Role.findOne({ name: 'Client' }).select('_id').lean();
  const client = clientRole && await User.findOne({ _id: clientId, isActive: true, deletedAt: null, roles: clientRole._id }).lean();
  if (!client) throw new HttpError(404, 'QUOTE_CLIENT_NOT_FOUND', 'Choose an active client account for this quote.');
  const details = await getOrCreateClientDetails(client);
  return {
    clientId: client._id,
    clientCode: client.employeeId,
    clientName: details?.name || clientName(client),
    clientCompany: details?.details?.company || client.clientProfile?.company || '',
    clientEmail: client.email,
    clientPhone: details?.details?.phone ?? client.clientProfile?.phone ?? '',
  };
}

async function buildQuote(input) {
  const client = await findClient(input.clientId);
  return { ...input, ...client, ...calculateTotals(input), currency: 'INR' };
}

async function validateEmployeePackageDefaults(request, input, currentQuote = null) {
  if (request.quoteRole !== 'employee') return;
  const packageIds = [...new Set(input.items.map((item) => item.packageId).filter(Boolean))];
  if (!currentQuote && packageIds.length === 0) {
    throw new HttpError(422, 'QUOTE_PACKAGE_REQUIRED', 'Employees must select an Admin package so its saved tax rate and terms are applied.');
  }
  const packages = packageIds.length
    ? await Package.find({ _id: { $in: packageIds } }).select('taxRate termsAndConditions').lean()
    : [];
  const defaultsMatch = packages.some((plan) =>
    Number(plan.taxRate ?? 18) === input.taxRate
    && String(plan.termsAndConditions || '').trim() === input.terms
  );
  const unchangedLegacyValues = currentQuote
    && Number(currentQuote.taxRate) === input.taxRate
    && String(currentQuote.terms || '').trim() === input.terms;
  if (!defaultsMatch && !unchangedLegacyValues) {
    throw new HttpError(403, 'QUOTE_PACKAGE_DEFAULTS_LOCKED', 'Employees must use the selected package tax rate and terms. Only Admin can change these values.');
  }
}

// Commit acceptance and its invoice together. Never send email inside a retriable transaction.
async function withInvoice(writeQuote) {
  return Quote.db.transaction(async (session) => {
    const current = await writeQuote(session);
    if (!current || current.status !== 'Accepted') {
      throw new HttpError(409, 'QUOTE_UPDATED', 'Refresh the quote before generating an invoice.');
    }
    let invoice = await Invoice.findOne({ quoteId: current._id }).session(session);
    if (invoice && !invoice.clientId.equals(current.clientId)) {
      throw new HttpError(409, 'INVOICE_CLIENT_MISMATCH', 'This invoice belongs to another client.');
    }
    if (!invoice) {
      const clientPhone = await registeredClientPhone(current.clientId, session);
      const counter = await Counter.findOneAndUpdate({ _id: 'invoice' }, { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after', session });
      const invoiceNumber = `INV-${new Date().getFullYear()}${String(counter.value).padStart(4, '0')}`;
      [invoice] = await Invoice.create([{
        invoiceNumber,
        quoteId: current._id,
        quoteNumber: current.quoteNumber,
        title: current.title,
        description: current.description,
        clientId: current.clientId,
        clientName: current.clientName,
        clientCompany: current.clientCompany,
        clientEmail: current.clientEmail,
        clientPhone,
        items: current.items.map((item) => item.toObject ? item.toObject() : item),
        currency: current.currency,
        taxRate: current.taxRate,
        pricesIncludeTax: current.pricesIncludeTax,
        discountType: current.discountType,
        discountValue: current.discountValue,
        subtotal: current.subtotal,
        taxTotal: current.taxTotal,
        discountTotal: current.discountTotal,
        total: current.total,
        issuedAt: current.acceptedAt || new Date(),
        acceptedAt: current.acceptedAt || new Date(),
        terms: current.terms,
        sentByName: current.sentByName,
        sentByEmail: current.sentByEmail,
        sentByRole: current.sentByRole,
      }], { session });
    }
    if (current.invoiceNumber !== invoice.invoiceNumber) {
      current.invoiceNumber = invoice.invoiceNumber;
      await current.save({ session });
    }
    return { quote: current, invoice };
  });
}

async function acceptedQuote(quote) {
  return withInvoice((session) => Quote.findOne({
    _id: quote._id, clientId: quote.clientId, status: 'Accepted',
  }).session(session));
}

async function saveQuote(status, writeQuote) {
  if (status !== 'Accepted') return { quote: await writeQuote(null), invoice: null };
  const { quote, invoice } = await withInvoice(writeQuote);
  const delivery = await invoiceEmailStatus(quote, invoice);
  return { quote, invoice, ...delivery };
}

function invoiceDocument(quote, invoice) {
  return {
    ...invoice.toObject(), clientCode: quote.clientCode, createdDate: quote.createdDate,
    validUntil: quote.validUntil, documentType: 'Invoice',
  };
}

async function sendQuotePdf(request, response, record) {
  let quote = record;
  if (record.status === 'Accepted') {
    const accepted = await acceptedQuote(record);
    quote = invoiceDocument(accepted.quote, accepted.invoice);
  }
  const buffer = await generateClientPdf(quote);
  const number = quote.documentType === 'Invoice' ? quote.invoiceNumber : quote.quoteNumber;
  const safeNumber = String(number).replace(/[^a-zA-Z0-9_-]/g, '');
  const mode = request.query.download === 'true' ? 'attachment' : 'inline';
  response.set({
    'Content-Type': 'application/pdf',
    'Content-Length': String(buffer.length),
    'Content-Disposition': `${mode}; filename="Beltus-${safeNumber}.pdf"`,
    'Cache-Control': 'private, no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff',
  });
  response.send(buffer);
}

async function emailPortalInvoice(quote, invoice) {
  if (quote.invoiceEmailSentAt) return quote.invoiceEmailSentAt;
  if (!mailer) throw new HttpError(503, 'EMAIL_NOT_CONFIGURED', 'Invoice email is temporarily unavailable.');

  const startedAt = new Date();
  const claimed = await Quote.updateOne({
    _id: quote._id, clientId: invoice.clientId, status: 'Accepted', invoiceNumber: invoice.invoiceNumber,
    invoiceEmailSentAt: null,
    $or: [
      { invoiceEmailSendingAt: null },
      { invoiceEmailSendingAt: { $lt: new Date(startedAt.getTime() - 120_000) } },
    ],
  }, { $set: { invoiceEmailSendingAt: startedAt } });
  if (!claimed.modifiedCount) {
    const latest = await Quote.findById(quote._id).select('invoiceEmailSentAt').lean();
    if (latest?.invoiceEmailSentAt) return latest.invoiceEmailSentAt;
    throw new HttpError(409, 'INVOICE_EMAIL_IN_PROGRESS', 'Your invoice email is already being prepared.');
  }

  const claim = { _id: quote._id, invoiceEmailSendingAt: startedAt };
  try {
    const pdf = await generateClientPdf(invoiceDocument(quote, invoice));
    const role = await Role.findOne({ name: 'Client' }).select('_id').lean();
    const client = role && await User.findOne({
      _id: invoice.clientId, roles: role._id, isActive: true, deletedAt: null,
    }).select('email').lean();
    if (!client) throw new HttpError(409, 'INVOICE_CLIENT_INACTIVE', 'The invoice requires an active client account.');
    await mailer.sendMail({
      to: client.email,
      subject: `Invoice ${invoice.invoiceNumber}: ${invoice.title}`,
      text: `Dear ${invoice.clientName},\n\nPlease find invoice ${invoice.invoiceNumber} attached.\n\nRegards,\nBeltus`,
      attachments: [{ filename: `Beltus-${invoice.invoiceNumber}.pdf`, content: pdf, contentType: 'application/pdf' }],
    });
  } catch {
    await Quote.updateOne(claim, { $unset: { invoiceEmailSendingAt: 1 } });
    throw new HttpError(502, 'INVOICE_EMAIL_FAILED', 'We could not email the invoice. Please try again shortly.');
  }

  const sentAt = new Date();
  await Quote.updateOne(claim, { $set: { invoiceEmailSentAt: sentAt }, $unset: { invoiceEmailSendingAt: 1 } });
  return sentAt;
}

async function invoiceEmailStatus(quote, invoice) {
  try {
    quote.invoiceEmailSentAt = await emailPortalInvoice(quote, invoice);
    return { invoiceEmailSent: true };
  } catch (error) {
    const message = error.code === 'INVOICE_EMAIL_IN_PROGRESS' ? error.message
      : 'The invoice is available in the client portal. Email delivery was not confirmed. Use Email invoice to retry.';
    return { invoiceEmailSent: false, invoiceEmailMessage: message };
  }
}

async function requireClientPortal(request, _response, next) {
  try {
    const clientRole = await Role.findOne({ name: 'Client' }).select('_id').lean();
    const hasClientRole = clientRole && request.user.roleIds.includes(String(clientRole._id));
    if (!hasClientRole) throw new HttpError(403, 'CLIENT_ACCOUNT_REQUIRED', 'A client account is required to access these quotes.');
    next();
  } catch (error) { next(error); }
}

// Client routes must be registered before the Admin-only router guard below.
router.get('/portal', authenticate, requireClientPortal, async (request, response) => {
  const quotes = await Quote.find({ clientId: request.user.id, status: { $ne: 'Draft' } })
    .select('-quoteDelivery').sort({ createdDate: -1, createdAt: -1 }).limit(200).lean();
  response.json({ ok: true, data: { quotes } });
});

router.get('/portal/:id/pdf', authenticate, requireClientPortal, async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const quote = await Quote.findOne({ _id: id, clientId: request.user.id, status: { $ne: 'Draft' } }).lean();
  if (!quote) throw new HttpError(404, 'QUOTE_NOT_FOUND', 'This quote is not available in your client account.');
  await sendQuotePdf(request, response, quote);
});

router.post('/portal/:id/decision', authenticate, requireClientPortal, async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const decision = z.object({ decision: z.enum(['Accepted', 'Declined']) }).parse(request.body).decision;
  const current = await Quote.findOne({ _id: id, clientId: request.user.id });
  if (!current || current.status === 'Draft') throw new HttpError(404, 'QUOTE_NOT_FOUND', 'This quote is not available in your client account.');
  if (current.status === decision) {
    if (decision === 'Declined') return response.json({ ok: true, data: { quote: current, invoice: null } });
    const { quote, invoice } = await acceptedQuote(current);
    const delivery = await invoiceEmailStatus(quote, invoice);
    return response.json({ ok: true, data: { quote, invoice, ...delivery } });
  }
  if (current.status !== 'Sent') throw new HttpError(409, 'QUOTE_DECISION_CLOSED', 'This quote can no longer be accepted or rejected.');
  if (new Date(current.validUntil).getTime() < Date.now()) {
    current.status = 'Expired';
    await current.save();
    throw new HttpError(409, 'QUOTE_EXPIRED', 'This quote has expired and can no longer be accepted.');
  }
  const decidedAt = new Date();
  const result = await saveQuote(decision, (session) => Quote.findOneAndUpdate(
    { _id: id, clientId: request.user.id, status: 'Sent', updatedAt: current.updatedAt },
    { $set: decision === 'Accepted' ? { status: 'Accepted', acceptedAt: decidedAt, declinedAt: null } : { status: 'Declined', declinedAt: decidedAt } },
    { returnDocument: 'after', runValidators: true, session },
  ));
  if (!result.quote) throw new HttpError(409, 'QUOTE_DECISION_CLOSED', 'This quote was already updated. Refresh the page to see its current status.');
  response.json({ ok: true, data: result });
});

router.post('/portal/:id/invoice/resend', authenticate, requireClientPortal, async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const quote = await Quote.findOne({ _id: id, clientId: request.user.id, status: 'Accepted' });
  if (!quote) throw new HttpError(404, 'INVOICE_NOT_FOUND', 'This invoice is not available in your client account.');
  const accepted = await acceptedQuote(quote);
  const invoiceEmailSentAt = await emailPortalInvoice(accepted.quote, accepted.invoice);
  response.json({ ok: true, data: { invoiceEmailSentAt } });
});

router.use(authenticate, requireQuoteManager);

router.get('/clients', async (_request, response) => {
  const clientRole = await Role.findOne({ name: 'Client' }).select('_id').lean();
  const users = clientRole ? await User.find({ roles: clientRole._id, isActive: true, deletedAt: null }).sort({ firstName: 1, lastName: 1 }).lean() : [];
  const clients = await Promise.all(users.map(async (user) => {
    const details = await getOrCreateClientDetails(user);
    return { id: String(user._id), clientId: user.employeeId, name: details?.name || clientName(user), email: user.email, company: details?.details?.company || user.clientProfile?.company || '' };
  }));
  response.json({ ok: true, data: { clients } });
});

router.get('/', async (request, response) => {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  await Quote.updateMany({ status: 'Sent', validUntil: { $lt: today } }, { $set: { status: 'Expired' } });
  const query = String(request.query.q || '').trim().slice(0, 100);
  const status = ['Draft', 'Sent', 'Accepted', 'Cancelled', 'Declined', 'Expired'].includes(request.query.status) ? request.query.status : '';
  const clientId = request.query.clientId && idSchema.safeParse(request.query.clientId).success ? request.query.clientId : '';
  const filter = { ...(status ? { status } : {}), ...(clientId ? { clientId } : {}) };
  if (query) filter.$or = [
    { title: { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
    { quoteNumber: { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
    { clientName: { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
    { clientEmail: { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
  ];
  Object.assign(filter, quoteOwnerQuery(request));
  const quotes = await Quote.find(filter).sort({ createdDate: -1, createdAt: -1 }).limit(500).lean();
  response.json({ ok: true, data: { quotes } });
});

router.get('/:id/pdf', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const quote = await Quote.findOne(quoteOwnerQuery(request, id)).lean();
  if (!quote) throw new HttpError(404, 'QUOTE_NOT_FOUND', 'Quote was not found or is not assigned to your account.');
  await sendQuotePdf(request, response, quote);
});

const quoteCreateSchema = quoteInputSchema.extend({ sendToClient: z.boolean().default(false), creationKey: z.uuid().optional() })
  .refine(({ sendToClient, creationKey }) => !sendToClient || Boolean(creationKey), {
    path: ['creationKey'], message: 'A submission key is required when creating and emailing a quote.',
  });
function quoteCreateResponse(response, status, { quote, ...rest }) {
  const { creationHash: _creationHash, ...result } = quote.toObject();
  return response.status(status).json({ ok: true, data: { quote: result, ...rest } });
}

router.post('/', async (request, response, next) => {
  const { sendToClient, creationKey, ...input } = quoteCreateSchema.parse(request.body);
  if (sendToClient) input.status = 'Sent';
  assertEmployeeStatusAllowed(request, input.status);
  const key = creationKey && createHash('sha256').update(JSON.stringify([request.user.id, creationKey])).digest('hex').slice(0, 24);
  const hash = key && createHash('sha256').update(JSON.stringify({ ...input, createdDate: Object.hasOwn(request.body, 'createdDate') ? input.createdDate : null, sendToClient })).digest('hex');
  const returnExisting = async (quote) => {
    if (quote.creationHash !== hash) throw new HttpError(409, 'QUOTE_REQUEST_CHANGED', 'This submission already created a quote. Refresh the quote list to open it.');
    const result = quote.status === 'Accepted' ? await acceptedQuote(quote) : { quote, invoice: null };
    return quoteCreateResponse(response, 200, result);
  };
  try {
    const existing = key && await Quote.findOne(quoteOwnerQuery(request, key)).select('+creationHash');
    if (existing) return await returnExisting(existing);
    await validateEmployeePackageDefaults(request, input);
    const data = await buildQuote(input);
    const counter = await Counter.findOneAndUpdate({ _id: 'quote' }, { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after' });
    const quoteNumber = `QUO-${new Date().getFullYear()}${String(counter.value).padStart(4, '0')}`;
    const sender = await senderDetails(request);
    const result = await saveQuote(data.status, (session) => new Quote({
      ...data, quoteNumber, acceptedAt: data.status === 'Accepted' ? new Date() : null,
      createdById: request.user.id, createdByName: sender.name, createdByEmail: sender.email, createdByRole: sender.role,
      ...(key && { _id: key, creationHash: hash }),
      ...(sendToClient && { quoteDelivery: pendingQuoteDelivery(), sentByName: sender.name, sentByEmail: sender.email, sentByRole: sender.role }),
    }).save({ session }));
    return quoteCreateResponse(response, 201, result);
  } catch (error) {
    if (key && error?.code === 11000) {
      const existing = await Quote.findOne(quoteOwnerQuery(request, key)).select('+creationHash');
      if (existing) return returnExisting(existing);
    }
    next(error);
  }
});

router.patch('/:id', async (request, response, next) => {
  try {
    const id = idSchema.parse(request.params.id);
    const input = quoteInputSchema.parse(request.body);
    const current = await findAccessibleQuote(request, id);
    assertEmployeeQuoteEditable(request, current);
    assertEmployeeStatusAllowed(request, input.status);
    if (current.invoiceNumber && !current.clientId.equals(input.clientId)) {
      throw new HttpError(409, 'INVOICE_CLIENT_MISMATCH', 'A billed quote cannot be reassigned to another client.');
    }
    await validateEmployeePackageDefaults(request, input, current);
    const data = await buildQuote(input);
    const acceptedAt = data.status === 'Accepted' ? current.acceptedAt || new Date() : current.acceptedAt;
    if (quoteDeliveryInProgress(current)) throw new HttpError(409, 'QUOTE_EMAIL_IN_PROGRESS', 'Wait for quote email delivery to finish before editing.');
    const result = await saveQuote(data.status, (session) => Quote.findOneAndUpdate({
      ...quoteOwnerQuery(request, id), updatedAt: current.updatedAt, 'quoteDelivery.status': { $nin: ['Pending', 'Sending'] },
    }, {
      $set: {
        ...data, acceptedAt, emailSentAt: null,
        ...(current.quoteDelivery && current.quoteDelivery.status !== 'Needs review' && {
          quoteDelivery: { ...pendingQuoteDelivery(current.quoteDelivery.attempt), status: 'Ready' },
        }),
        ...(data.status !== 'Accepted' && current.status !== 'Accepted' && data.status !== 'Declined' && { declinedAt: null }),
      },
    }, { returnDocument: 'after', runValidators: true, session }));
    if (!result.quote) throw new HttpError(409, 'QUOTE_UPDATED', 'This quote changed. Refresh the page before editing it.');
    response.json({ ok: true, data: result });
  } catch (error) { next(error); }
});

router.patch('/:id/status', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const { status } = statusSchema.parse(request.body);
  const quote = await findAccessibleQuote(request, id);
  assertEmployeeQuoteEditable(request, quote);
  assertEmployeeStatusAllowed(request, status);
  const result = await saveQuote(status, (session) => Quote.findOneAndUpdate({
    ...quoteOwnerQuery(request, id), updatedAt: quote.updatedAt, 'quoteDelivery.status': { $ne: 'Sending' },
  }, { $set: {
    status,
    ...(status === 'Accepted' && { acceptedAt: quote.acceptedAt || new Date() }),
    ...(status === 'Declined' && { declinedAt: quote.declinedAt || new Date() }),
  } }, { returnDocument: 'after', runValidators: true, session }));
  if (!result.quote) throw new HttpError(409, 'QUOTE_UPDATED', 'Wait for delivery to finish, then refresh this quote.');
  response.json({ ok: true, data: result });
});

router.delete('/:id', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const filter = quoteOwnerQuery(request, id);
  await Quote.db.transaction(async (session) => {
    const quote = await Quote.findOne(filter).session(session);
    if (!quote) throw new HttpError(404, 'QUOTE_NOT_FOUND', 'Quote was not found or is not assigned to your account.');
    const invoice = await Invoice.exists({ quoteId: id }).session(session);
    const isBillingRecord = Boolean(invoice || quote.invoiceNumber || quote.acceptedAt || quote.status === 'Accepted');
    if (isBillingRecord && request.quoteRole !== 'admin') {
      throw new HttpError(403, 'QUOTE_BILLING_ADMIN_ONLY', 'Only Admin can delete a billing record.');
    }
    assertEmployeeQuoteEditable(request, quote);
    const invoiceEmailCutoff = new Date(Date.now() - 120_000);
    const removed = await Quote.deleteOne({
      ...filter, status: quote.status, updatedAt: quote.updatedAt,
      'quoteDelivery.status': { $ne: 'Sending' },
      $or: [{ invoiceEmailSendingAt: null }, { invoiceEmailSendingAt: { $lt: invoiceEmailCutoff } }],
    }, { session });
    if (!removed.deletedCount) throw new HttpError(409, 'QUOTE_UPDATED', 'Wait for delivery to finish, then refresh this quote.');
    if (invoice) await Invoice.deleteOne({ _id: invoice._id }, { session });
  });
  response.json({ ok: true, data: { deleted: true } });
});

router.post('/:id/send', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const quote = await findAccessibleQuote(request, id);
  assertEmployeeQuoteEditable(request, quote);
  if (quote.status === 'Accepted') {
    const accepted = await acceptedQuote(quote);
    accepted.quote.invoiceEmailSentAt = await emailPortalInvoice(accepted.quote, accepted.invoice);
    return response.json({ ok: true, data: { ...accepted, invoiceEmailSent: true } });
  }
  if (!['Draft', 'Sent'].includes(quote.status)) {
    throw new HttpError(409, 'QUOTE_SEND_CLOSED', 'Only Draft or Sent quotes can be emailed.');
  }
  const status = quote.quoteDelivery?.status;
  if (status === 'Needs review') throw new HttpError(409, 'QUOTE_EMAIL_REVIEW', 'Check the email provider for this quote before sending again.');
  if (quoteDeliveryInProgress(quote) || status === 'Sent' || quote.emailSentAt) {
    return response.json({ ok: true, data: { quote } });
  }
  const client = await findClient(quote.clientId);
  const sender = await senderDetails(request);
  const queued = await Quote.findOneAndUpdate({
    ...quoteOwnerQuery(request, id), status: quote.status, updatedAt: quote.updatedAt,
    'quoteDelivery.status': status || { $exists: false },
  }, { $set: {
    ...client, status: 'Sent', quoteDelivery: pendingQuoteDelivery((quote.quoteDelivery?.attempt || 0) + 1),
    sentByName: sender.name, sentByEmail: sender.email, sentByRole: sender.role,
  } }, { returnDocument: 'after', runValidators: true });
  response.json({ ok: true, data: { quote: queued || await findAccessibleQuote(request, id) } });
});

export default router;
