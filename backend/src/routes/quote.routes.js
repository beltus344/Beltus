import { createHash } from 'node:crypto';
import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { calculateTotals, MAX_ITEM_DESCRIPTION } from '../config/quote-limits.mjs';
import { employeeAccess } from '../services/page-access.service.js';
import { authenticate } from '../middleware/authenticate.js';
import { lockAccountForWrite } from '../services/account-access.service.js';
import { nextDocumentNumber, previewInvoiceNumber } from '../services/billing-number.service.js';
import { snapshotPackages } from '../services/billing-package.service.js';
import { Quote } from '../models/quote.model.js';
import { Package } from '../models/package.model.js';
import { Invoice } from '../models/invoice.model.js';
import { User } from '../models/user.model.js';
import { Role } from '../models/role.model.js';
import { getOrCreateClientDetails, clientName, registeredBillingDetails } from '../services/client-details.service.js';
import { mailer } from '../config/email.js';
import { HttpError } from '../utils/http-error.js';
import {
  clientLoginUrl, dispatchQuoteEmail, findActiveAccount, generateClientPdf, pendingQuoteDelivery, quoteDeliveryInProgress,
} from '../services/client-quote-delivery.service.js';

const router = Router();
const billedStatuses = ['Accepted', 'Invoiced'];
const idSchema = z.string().regex(/^[a-f\d]{24}$/i);
const itemSchema = z.object({
  _id: idSchema.optional(),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(MAX_ITEM_DESCRIPTION, `Use at most ${MAX_ITEM_DESCRIPTION} characters.`).default(''),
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
    const access = role === 'employee' ? (await employeeAccess(request.user, roles)).pages.quotes : null;
    request.quoteRole = access === 'manage' ? 'admin' : role;
    request.employeeSender = role === 'employee';
    request.readAllQuotes = access === 'view' && ['GET', 'HEAD'].includes(request.method);
    next();
  } catch (error) { next(error); }
}

function quoteOwnerQuery(request, id) {
  return { ...(id ? { _id: id } : {}), ...(request.quoteRole === 'admin' || request.readAllQuotes ? {} : { createdById: request.user.id }) };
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
  if (quote.clientRemoved) throw new HttpError(409, 'QUOTE_CLIENT_REMOVED', 'The client account was deleted. This record is read-only.');
  return quote;
}

async function senderDetails(request) {
  const user = await User.findById(request.user.id).select('firstName lastName email').lean();
  if (!user) throw new HttpError(401, 'INVALID_SESSION', 'Your account could not be verified. Sign in again.');
  return {
    id: user._id,
    name: !request.employeeSender ? 'Admin' : [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || user.email,
    email: user.email,
    role: !request.employeeSender ? 'Admin' : 'Employee',
  };
}

async function findClient(clientId) {
  const clientRole = await Role.findOne({ name: 'Client' }).select('_id').lean();
  const client = clientRole && await User.findOne({ _id: clientId, isActive: true, deletedAt: null, roles: clientRole._id }).lean();
  if (!client) throw new HttpError(404, 'QUOTE_CLIENT_NOT_FOUND', 'Choose an active client account for this quote.');
  const details = await getOrCreateClientDetails(client);
  return {
    clientId: client._id,
    clientCode: client.clientId || client.employeeId,
    clientName: details?.name || clientName(client),
    clientCompany: details?.details?.company ?? client.clientProfile?.company ?? '',
    clientEmail: client.email,
    clientPhone: details?.details?.phone ?? client.clientProfile?.phone ?? '',
    clientAddress: details?.details?.billingAddress ?? details?.details?.address ?? client.clientProfile?.billingAddress ?? client.clientProfile?.address ?? '',
  };
}

async function buildQuote(input, previous) {
  const client = await findClient(input.clientId);
  const items = await snapshotPackages(input.items, previous?.items);
  return { ...input, ...client, ...calculateTotals({ ...input, items }), currency: 'INR' };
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

async function invoiceContact(clientId, session = null) {
  const client = await findActiveAccount(clientId, 'Client', session);
  if (!client) throw new HttpError(409, 'INVOICE_CLIENT_INACTIVE', 'The invoice requires an active client account.');
  const details = await registeredBillingDetails(clientId, session);
  return { clientEmail: client.email, clientCode: client.clientId || client.employeeId, ...details };
}

// Commit the quote transition and invoice together. Email only after commit.
async function withInvoice(writeQuote, issuer = null) {
  return Quote.db.transaction(async (session) => {
    const current = await writeQuote(session);
    if (!current || !billedStatuses.includes(current.status)) {
      throw new HttpError(409, 'QUOTE_UPDATED', 'Refresh the quote before generating an invoice.');
    }
    let invoice = await Invoice.findOne({ quoteId: current._id }).session(session);
    if (current.clientRemoved) throw new HttpError(409, 'QUOTE_CLIENT_REMOVED', 'The client account was deleted.');
    if (invoice && !invoice.clientId?.equals(current.clientId)) {
      throw new HttpError(409, 'INVOICE_CLIENT_MISMATCH', 'This invoice belongs to another client.');
    }
    if (!invoice) {
      const contact = await invoiceContact(current.clientId, session);
      current.clientEmail = contact.clientEmail;
      current.clientCode = contact.clientCode;
      const issuedAt = new Date();
      const invoiceNumber = await nextDocumentNumber('INV', issuedAt, session);
      const items = await snapshotPackages(current.items, [], { legacy: true, session });
      [invoice] = await Invoice.create([{
        invoiceNumber,
        quoteId: current._id,
        quoteNumber: current.quoteNumber,
        quotationDate: current.createdDate,
        title: current.title,
        description: current.description,
        clientId: current.clientId,
        clientName: current.clientName,
        clientCompany: current.clientCompany,
        ...contact,
        items,
        currency: current.currency,
        taxRate: current.taxRate,
        pricesIncludeTax: current.pricesIncludeTax,
        discountType: current.discountType,
        discountValue: current.discountValue,
        subtotal: current.subtotal,
        taxTotal: current.taxTotal,
        discountTotal: current.discountTotal,
        total: current.total,
        issuedAt,
        acceptedAt: current.acceptedAt,
        terms: current.terms,
        sentById: issuer?.id ?? current.sentById,
        sentByName: issuer?.name ?? current.sentByName,
        sentByEmail: issuer?.email ?? current.sentByEmail,
        sentByRole: issuer?.role ?? current.sentByRole,
      }], { session });
    }
    if (current.invoiceNumber !== invoice.invoiceNumber || !current.invoiceIssuedAt) {
      current.invoiceNumber = invoice.invoiceNumber;
      current.invoiceIssuedAt = invoice.issuedAt;
      await current.save({ session });
    }
    return { quote: current, invoice };
  });
}

async function billedQuote(quote) {
  return withInvoice((session) => Quote.findOne({
    _id: quote._id, clientId: quote.clientId, status: { $in: billedStatuses },
  }).session(session));
}

async function saveQuote(status, writeQuote, issuer) {
  if (!billedStatuses.includes(status)) return { quote: await writeQuote(null), invoice: null };
  return deliverInvoice(await withInvoice(writeQuote, issuer));
}

function invoiceDocument(quote, invoice) {
  return {
    ...invoice.toObject(), clientCode: invoice.clientCode ?? quote.clientCode, createdDate: invoice.quotationDate || quote.createdDate,
    validUntil: quote.validUntil, documentType: 'Invoice',
  };
}

async function sendQuotePdf(request, response, record) {
  let quote = record;
  if (record.clientRemoved) {
    // Archived documents must never look up a replacement client or issue a new invoice.
    if (request.query.document === 'invoice-preview') {
      throw new HttpError(409, 'QUOTE_CLIENT_REMOVED', 'The client account was deleted.');
    }
    if (billedStatuses.includes(record.status) && request.query.document !== 'quotation') {
      const invoice = await Invoice.findOne({ quoteId: record._id, clientRemoved: true });
      if (invoice) quote = invoiceDocument(record, invoice);
    }
  } else if (request.query.document === 'invoice-preview') {
    if (!request.quoteRole) throw new HttpError(403, 'QUOTE_ACCESS_DENIED', 'Only staff can review draft invoices.');
    if (record.status !== 'Draft' || record.invoiceNumber) {
      throw new HttpError(409, 'INVOICE_PREVIEW_UNAVAILABLE', 'Only unbilled drafts can be reviewed. Refresh the quote list.');
    }
    const contact = await invoiceContact(record.clientId);
    const issuedAt = new Date();
    quote = {
      ...record, ...contact, documentType: 'Invoice', issuedAt,
      invoiceNumber: await previewInvoiceNumber(issuedAt),
      sentByName: record.sentByName || record.createdByName,
    };
  } else if (billedStatuses.includes(record.status) && request.query.document !== 'quotation') {
    const billed = await billedQuote(record);
    quote = invoiceDocument(billed.quote, billed.invoice);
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
    _id: quote._id, clientId: invoice.clientId, status: { $in: billedStatuses }, invoiceNumber: invoice.invoiceNumber,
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
    const client = await findActiveAccount(invoice.clientId, 'Client');
    if (!client) throw new HttpError(409, 'INVOICE_CLIENT_INACTIVE', 'The invoice requires an active client account.');
    await mailer.sendMail({
      to: client.email,
      subject: `Invoice ${invoice.invoiceNumber}: ${invoice.title}`,
      text: `Dear ${invoice.clientName},\n\nPlease find invoice ${invoice.invoiceNumber} attached. You can also download it from your Client Portal at ${clientLoginUrl}\n\nRegards,\nBeltus`,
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

async function deliverInvoice({ quote, invoice }) {
  try {
    quote.invoiceEmailSentAt = await emailPortalInvoice(quote, invoice);
    return { quote, invoice, invoiceEmailSent: true };
  } catch (error) {
    const message = error.code === 'INVOICE_EMAIL_IN_PROGRESS' ? error.message
      : 'The invoice is available in the client portal. Email delivery was not confirmed. Use Email invoice to retry.';
    return { quote, invoice, invoiceEmailSent: false, invoiceEmailMessage: message };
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
    return response.json({ ok: true, data: await deliverInvoice(await billedQuote(current)) });
  }
  if (current.status !== 'Sent') throw new HttpError(409, 'QUOTE_DECISION_CLOSED', 'This quote can no longer be accepted or rejected.');
  if (current.validUntil < startOfToday()) {
    await Quote.updateOne({ _id: id, status: 'Sent', updatedAt: current.updatedAt }, { $set: { status: 'Expired' } });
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
  const quote = await Quote.findOne({ _id: id, clientId: request.user.id, status: { $in: billedStatuses } });
  if (!quote) throw new HttpError(404, 'INVOICE_NOT_FOUND', 'This invoice is not available in your client account.');
  const billed = await billedQuote(quote);
  const invoiceEmailSentAt = await emailPortalInvoice(billed.quote, billed.invoice);
  response.json({ ok: true, data: { invoiceEmailSentAt } });
});

router.use(authenticate, requireQuoteManager);

router.get('/clients', async (_request, response) => {
  const clientRole = await Role.findOne({ name: 'Client' }).select('_id').lean();
  const users = clientRole ? await User.find({ roles: clientRole._id, isActive: true, deletedAt: null }).sort({ firstName: 1, lastName: 1 }).lean() : [];
  const clients = await Promise.all(users.map(async (user) => {
    const details = await getOrCreateClientDetails(user);
    return { id: String(user._id), clientId: user.clientId || user.employeeId, name: details?.name || clientName(user), email: user.email, company: details?.details?.company ?? user.clientProfile?.company ?? '' };
  }));
  response.json({ ok: true, data: { clients } });
});

function startOfToday() {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  return new Date(today + 'T00:00:00Z');
}

async function billingSummaries(filter) {
  // Aggregation does not cast IDs like find() does. Apply the same client and
  // employee scope before looking up invoices, without the register's row limit.
  const scope = { ...filter };
  if (scope.createdById) scope.createdById = new Types.ObjectId(scope.createdById);
  if (scope.clientId) scope.clientId = new Types.ObjectId(scope.clientId);
  const groups = await Quote.aggregate([
    { $match: scope },
    { $project: { status: 1, invoiceNumber: 1, invoiceIssuedAt: 1, total: 1 } },
    { $lookup: {
      from: Invoice.collection.name, localField: '_id', foreignField: 'quoteId',
      pipeline: [{ $project: { _id: 0, total: 1 } }], as: 'invoice',
    } },
    // A quote can change status or price after issue. Older billed quotes may
    // predate invoice snapshots, so use their stored final total as a fallback.
    { $project: {
      status: 1,
      billed: { $or: [
        { $gt: [{ $size: '$invoice' }, 0] }, { $gt: ['$invoiceNumber', ''] },
        { $eq: [{ $type: '$invoiceIssuedAt' }, 'date'] }, { $in: ['$status', billedStatuses] },
      ] },
      amount: { $ifNull: [{ $first: '$invoice.total' }, '$total'] },
    } },
    // A sent quote with an invoice belongs only to the invoiced group.
    { $match: { $or: [{ billed: true }, { status: 'Sent' }] } },
    { $group: { _id: '$billed', count: { $sum: 1 }, paise: { $sum: { $round: [{ $multiply: ['$amount', 100] }, 0] } } } },
  ]);
  const summaryFor = (billed) => {
    const group = groups.find((entry) => entry._id === billed);
    return { count: group?.count ?? 0, total: (group?.paise ?? 0) / 100 };
  };
  return { invoiceSummary: summaryFor(true), awaitingSummary: summaryFor(false) };
}

router.get('/', async (request, response) => {
  await Quote.updateMany({ status: 'Sent', validUntil: { $lt: startOfToday() } }, { $set: { status: 'Expired' } });
  const query = String(request.query.q || '').trim().slice(0, 100);
  const status = Quote.schema.path('status').enumValues.includes(request.query.status) ? request.query.status : '';
  const clientId = request.query.clientId && idSchema.safeParse(request.query.clientId).success ? request.query.clientId : '';
  const filter = { ...(status ? { status } : {}), ...(clientId ? { clientId } : {}) };
  if (query) filter.$or = [
    { title: { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
    { quoteNumber: { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
    { invoiceNumber: { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
    { clientName: { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
    { clientEmail: { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
  ];
  Object.assign(filter, quoteOwnerQuery(request));
  const [quotes, summaries] = await Promise.all([
    Quote.find(filter).sort({ createdDate: -1, createdAt: -1 }).limit(500).lean(),
    request.query.includeInvoiceSummary === 'true' ? billingSummaries(filter) : undefined,
  ]);
  response.set('Cache-Control', 'private, no-store').json({ ok: true, data: { quotes, ...summaries } });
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
    const result = billedStatuses.includes(quote.status) ? await billedQuote(quote) : { quote, invoice: null };
    return quoteCreateResponse(response, 200, result);
  };
  try {
    const existing = key && await Quote.findOne(quoteOwnerQuery(request, key)).select('+creationHash');
    if (existing) return await returnExisting(existing);
    await validateEmployeePackageDefaults(request, input);
    const data = await buildQuote(input);
    const sender = await senderDetails(request);
    const createQuote = async (session) => {
      await lockAccountForWrite(data.clientId, session);
      if (request.employeeSender) await lockAccountForWrite(request.user.id, session);
      return new Quote({
        ...data, quoteNumber: await nextDocumentNumber('QUO', input.createdDate, session),
        acceptedAt: data.status === 'Accepted' ? new Date() : null,
        createdById: request.user.id, createdByName: sender.name, createdByEmail: sender.email, createdByRole: sender.role,
        ...(key && { _id: key, creationHash: hash }),
        ...(sendToClient && { quoteDelivery: pendingQuoteDelivery(), sentById: sender.id, sentByName: sender.name, sentByEmail: sender.email, sentByRole: sender.role }),
      }).save({ session });
    };
    // Commit the number and quote together, sharing the invoice transaction for accepted quotes.
    const result = await saveQuote(data.status, (session) =>
      session ? createQuote(session) : Quote.db.transaction(createQuote));
    if (sendToClient) result.quote = await dispatchQuoteEmail(result.quote);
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
    if (current.status === 'Invoiced') throw new HttpError(409, 'QUOTE_INVOICED', 'A directly invoiced quote cannot be edited.');
    assertEmployeeStatusAllowed(request, input.status);
    if (current.invoiceNumber && !current.clientId.equals(input.clientId)) {
      throw new HttpError(409, 'INVOICE_CLIENT_MISMATCH', 'A billed quote cannot be reassigned to another client.');
    }
    await validateEmployeePackageDefaults(request, input, current);
    const data = await buildQuote(input, current);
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
  if (quote.status === 'Invoiced') throw new HttpError(409, 'QUOTE_INVOICED', 'A directly invoiced quote cannot change status.');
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

router.post('/:id/invoice', async (request, response) => {
  if (request.quoteRole !== 'admin') throw new HttpError(403, 'INVOICE_ADMIN_ONLY', 'Only an admin can issue an invoice directly.');
  const id = idSchema.parse(request.params.id);
  const current = await findAccessibleQuote(request, id);
  if (billedStatuses.includes(current.status)) {
    return response.json({ ok: true, data: await deliverInvoice(await billedQuote(current)) });
  }
  if (current.status !== 'Sent' || current.validUntil < startOfToday() || current.invoiceNumber) {
    throw new HttpError(409, 'QUOTE_NOT_BILLABLE', 'Choose a sent, unexpired quote without an existing invoice.');
  }
  if (current.quoteDelivery?.status === 'Sending') {
    throw new HttpError(409, 'QUOTE_EMAIL_IN_PROGRESS', 'Wait for the quote email to finish sending, then try again.');
  }
  const issuer = await senderDetails(request);
  const result = await saveQuote('Invoiced', (session) => Quote.findOneAndUpdate({
    _id: id, clientId: current.clientId, status: 'Sent', updatedAt: current.updatedAt,
    'quoteDelivery.status': { $ne: 'Sending' },
  }, { $set: {
    status: 'Invoiced', acceptedAt: null,
    ...(current.quoteDelivery?.status === 'Pending' && { 'quoteDelivery.status': 'Cancelled', 'quoteDelivery.updatedAt': new Date() }),
  } }, { returnDocument: 'after', runValidators: true, session }), issuer);
  response.json({ ok: true, data: result });
});

router.post('/:id/send', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const quote = await findAccessibleQuote(request, id);
  assertEmployeeQuoteEditable(request, quote);
  if (billedStatuses.includes(quote.status)) {
    const billed = await billedQuote(quote);
    billed.quote.invoiceEmailSentAt = await emailPortalInvoice(billed.quote, billed.invoice);
    return response.json({ ok: true, data: { ...billed, invoiceEmailSent: true } });
  }
  if (!['Draft', 'Sent'].includes(quote.status)) {
    throw new HttpError(409, 'QUOTE_SEND_CLOSED', 'Only Draft or Sent quotes can be emailed.');
  }
  const status = quote.quoteDelivery?.status;
  if (status === 'Needs review') throw new HttpError(409, 'QUOTE_EMAIL_REVIEW', 'Check the email provider for this quote before sending again.');
  if (quoteDeliveryInProgress(quote) || status === 'Sent' || quote.emailSentAt) {
    return response.json({ ok: true, data: { quote: status === 'Pending' ? await dispatchQuoteEmail(quote) : quote } });
  }
  const client = await findClient(quote.clientId);
  const sender = await senderDetails(request);
  const queued = await Quote.findOneAndUpdate({
    ...quoteOwnerQuery(request, id), status: quote.status, updatedAt: quote.updatedAt,
    'quoteDelivery.status': status || { $exists: false },
  }, { $set: {
    ...client, status: 'Sent', quoteDelivery: pendingQuoteDelivery((quote.quoteDelivery?.attempt || 0) + 1),
    sentById: sender.id, sentByName: sender.name, sentByEmail: sender.email, sentByRole: sender.role,
  } }, { returnDocument: 'after', runValidators: true });
  response.json({ ok: true, data: { quote: queued ? await dispatchQuoteEmail(queued) : await findAccessibleQuote(request, id) } });
});

export default router;
