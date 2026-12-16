import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/authenticate.js';
import { Counter } from '../models/counter.model.js';
import { EmployeeDetails } from '../models/employee-details.model.js';
import { PasswordResetToken } from '../models/password-reset-token.model.js';
import { PayrollEmailVerification } from '../models/payroll.model.js';
import { RefreshSession } from '../models/refresh-session.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';
import { enqueueEmail } from '../jobs/queues/email.queue.js';
import { logger } from '../config/logger.js';
import { generateOfferLetterPdf, offerLetterFilename, offerLetterSchema } from '../services/offer-letter.service.js';
import { readEmployeeBirthdays } from '../services/employee-birthday.service.js';

const router = Router();
const detailsSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(254),
  password: z.string().min(8, 'Use at least 8 characters.').max(128).optional(),
  phone: z.string().trim().max(40).optional().default(''),
  dob: z.string().max(20).optional().default(''),
  gender: z.string().max(40).optional().default(''),
  department: z.string().trim().max(100).optional(),
  designation: z.string().trim().min(1).max(100),
  joiningDate: z.string().max(20).optional().default(''),
  employmentType: z.string().max(40).optional().default('Full-time'),
  address: z.string().max(500).optional().default(''),
  emergencyName: z.string().max(160).optional().default(''),
  emergencyPhone: z.string().max(40).optional().default(''),
  basicSalary: z.coerce.number().min(0).max(100000000).default(0),
  pfRate: z.coerce.number().min(0).max(100).default(12),
  esiRate: z.coerce.number().min(0).max(100).default(0.75),
  allowances: z.array(z.object({ label: z.string().max(100), amount: z.coerce.number().min(0) })).max(30).default([]),
  deductions: z.array(z.object({ label: z.string().max(100), amount: z.coerce.number().min(0) })).max(30).default([]),
  nationality: z.string().max(60).optional().default('INDIAN'),
  religion: z.string().max(60).optional().default(''),
  category: z.string().max(60).optional().default(''),
  maritalStatus: z.string().max(60).optional().default(''),
  bankAccountHolder: z.string().max(160).optional().default(''),
  bankName: z.string().max(160).optional().default(''),
  ifscCode: z.string().max(20).optional().default(''),
  bankAccountNumber: z.string().max(34).optional().default(''),
  panNumber: z.string().max(20).optional().default(''),
  pfAccountNumber: z.string().max(30).optional().default(''),
  uan: z.string().max(12).optional().default(''),
  qualifications: z.array(z.object({
    qualification: z.string().max(160).default(''),
    institution: z.string().max(200).default(''),
    passingYear: z.string().max(4).default(''),
    documentName: z.string().max(255).default(''),
    documentPublicId: z.string().max(255).default(''),
    documentFormat: z.string().max(20).default(''),
    documentResourceType: z.string().max(20).default(''),
  })).max(20).default([]),
  status: z.enum(['Active', 'Inactive']).optional(),
});
const joiningDateSchema = z.iso.date();
const createEmployeeSchema = detailsSchema.extend({
  joiningDate: joiningDateSchema,
  offerLetter: offerLetterSchema.optional(),
});
const employeeIdLock = 'employee-id-allocation';
const firstEmployeeSequence = 1001;
const employeeIdPattern = /^BL-(\d+)\d{2}[A-Z]{3}\d{2}$/;
const monthCodes = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function formatEmployeeId(sequence, joiningDate) {
  const [year, month, day] = joiningDate.split('-');
  return `BL-${sequence}${day}${monthCodes[Number(month) - 1]}${year.slice(-2)}`;
}

async function nextEmployeeSequence(session) {
  const ids = await User.distinct('employeeId', { employeeId: employeeIdPattern }).session(session ?? null);
  const used = new Set(ids.map((id) => Number(id.match(employeeIdPattern)?.[1])));
  let sequence = firstEmployeeSequence;
  while (used.has(sequence)) sequence += 1;
  return sequence;
}

function formatEmployee(user, detailsRecord = user.employeeProfile) {
  const details = detailsRecord?.details || detailsRecord;
  return {
    id: String(user._id),
    employeeId: user.employeeId,
    name: `${user.firstName} ${user.lastName}`.trim(),
    email: user.email,
    ...(details || {}),
    offerLetter: detailsRecord?.offerLetter,
    ...(user.employeeInvite?.status && { invitationStatus: user.employeeInvite.status }),
    offerLetterEmail: detailsRecord?.offerLetterEmail || { status: 'not-sent', attempt: 0, sentAt: null, lastError: '' },
    status: user.isActive ? 'Active' : 'Inactive',
  };
}

router.get('/birthdays', authenticate, async (request, response) => {
  const data = await readEmployeeBirthdays(request.user);
  response.set('Cache-Control', 'private, no-store').json({ ok: true, data });
});

async function requireEmployeeAccount(request, _response, next) {
  if (!(await Role.exists({ _id: { $in: request.user.roleIds }, name: 'Employee' }))) {
    throw new HttpError(403, 'FORBIDDEN', 'This document is available to employee accounts.');
  }
  next();
}

async function findActiveEmployee(id) {
  const role = await Role.findOne({ name: 'Employee' }).select('_id').lean();
  const user = role && /^[a-f\d]{24}$/i.test(id) && await User.findOne({
    _id: id, roles: role._id, deletedAt: null, isActive: true,
  }).lean();
  if (!user) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'An active employee account was not found.');
  return user;
}

async function sendOfferLetterPdf(userId, response) {
  const profile = await EmployeeDetails.findOne({ userId }).select('employeeId +offerLetterPdf');
  if (!profile?.offerLetterPdf?.length) {
    throw new HttpError(404, 'OFFER_LETTER_NOT_FOUND', 'No offer letter has been issued.');
  }
  response.set('Cache-Control', 'private, no-store')
    .type('application/pdf')
    .set('Content-Disposition', `inline; filename="${offerLetterFilename(profile.employeeId)}"`)
    .send(Buffer.from(profile.offerLetterPdf));
}

async function queueOfferLetter(userId, attempt) {
  try {
    await enqueueEmail({
      template: 'employee-offer-letter', userId: String(userId), attempt,
      idempotencyKey: `employee-offer-letter:${userId}:${attempt}`,
    });
  } catch (error) {
    await EmployeeDetails.updateOne({ userId, 'offerLetterEmail.attempt': attempt, 'offerLetterEmail.status': 'pending' }, {
      $set: {
        'offerLetterEmail.status': 'failed',
        'offerLetterEmail.lastError': 'Could not queue the offer letter email. Retry from the employee profile.',
      },
    });
    logger.warn('Employee offer letter was not queued', { code: error.code || 'UNKNOWN' });
  }
}

router.get('/me/offer-letter', authenticate, requireEmployeeAccount, async (request, response) => {
  const profile = await EmployeeDetails.exists({ userId: request.user.id, offerLetterPdf: { $exists: true } });
  response.set('Cache-Control', 'private, no-store').json({ ok: true, data: { available: Boolean(profile) } });
});

router.get('/me/offer-letter/pdf', authenticate, requireEmployeeAccount, async (request, response) => {
  await sendOfferLetterPdf(request.user.id, response);
});

router.use(authenticate, requirePermission('employees.manage'));

router.get('/', async (_request, response) => {
  const employeeRole = await Role.findOne({ name: 'Employee' }).select('_id').lean();
  const users = await User.find({ deletedAt: null, ...(employeeRole ? { roles: employeeRole._id } : { roles: { $size: 0 } }) }).select('+employeeInvite').sort({ createdAt: -1 }).lean();
  if (!users.length) return response.json({ ok: true, data: { employees: [] } });
  const userIds = users.map((user) => user._id);
  const details = await EmployeeDetails.find({ userId: { $in: userIds } }).lean();
  const detailsByUserId = new Map(details.map((item) => [String(item.userId), item]));
  const legacyUsers = users.filter((user) => !detailsByUserId.has(String(user._id)) && user.employeeProfile);
  if (legacyUsers.length) {
    await EmployeeDetails.bulkWrite(legacyUsers.map((user) => ({
      updateOne: {
        filter: { userId: user._id },
        update: {
          $setOnInsert: {
            employeeId: user.employeeId,
            email: user.email,
            name: `${user.firstName} ${user.lastName}`.trim(),
            details: user.employeeProfile,
          }
        },
        upsert: true,
      },
    })));
    for (const user of legacyUsers) detailsByUserId.set(String(user._id), { details: user.employeeProfile });
  }
  response.json({ ok: true, data: { employees: users.map((user) => formatEmployee(user, detailsByUserId.get(String(user._id)))) } });
});

router.get('/next-id', async (request, response) => {
  const joiningDate = joiningDateSchema.parse(request.query.joiningDate);
  const sequence = await nextEmployeeSequence();
  response.set('Cache-Control', 'private, no-store').json({
    ok: true, data: { employeeId: formatEmployeeId(sequence, joiningDate) },
  });
});

router.get('/:id', async (request, response, next) => {
  try {
    const employeeRole = await Role.findOne({ name: 'Employee' }).select('_id').lean();
    const user = await User.findOne({ _id: request.params.id, deletedAt: null, ...(employeeRole ? { roles: employeeRole._id } : {}) }).lean();
    if (!user) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee account was not found.');
    const details = await EmployeeDetails.findOne({ userId: user._id }).lean();
    response.json({ ok: true, data: { employee: formatEmployee(user, details) } });
  } catch (error) { next(error); }
});

router.post('/', async (request, response, next) => {
  try {
    const { offerLetter, ...input } = createEmployeeSchema.parse(request.body);
    const automaticPassword = !input.password;
    if (await User.exists({ email: input.email.toLowerCase() })) {
      throw new HttpError(409, 'EMPLOYEE_EXISTS', 'An account already exists with that email address.');
    }
    const offerLetterPdf = offerLetter ? await generateOfferLetterPdf(offerLetter) : undefined;
    const [firstName, ...lastParts] = input.name.split(/\s+/);
    const passwordHash = await bcrypt.hash(input.password || randomBytes(32).toString('hex'), 12);
    const role = await Role.findOneAndUpdate(
      { name: 'Employee' },
      { $setOnInsert: { description: 'Standard employee account.', permissions: [], isSystem: true } },
      { upsert: true, new: true },
    ).select('_id').lean();
    const details = Object.fromEntries(Object.entries(input).filter(([key]) => !['name', 'email', 'password', 'status'].includes(key)));
    await Counter.updateOne({ _id: employeeIdLock }, { $setOnInsert: { value: 0 } }, { upsert: true });
    const { user, profile } = await User.db.transaction(async (session) => {
      // Serialize allocation even when concurrent requests use different joining dates.
      await Counter.updateOne({ _id: employeeIdLock }, { $inc: { value: 1 } }, { session });
      const employeeId = formatEmployeeId(await nextEmployeeSequence(session), input.joiningDate);
      const [user] = await User.create([{
        employeeId,
        email: input.email,
        passwordHash,
        ...(automaticPassword && {
          employeeInvite: { status: 'Pending', attempt: 1, passwordMode: 'direct', updatedAt: new Date() },
          employeeInvitePasswordPending: true,
        }),
        firstName,
        lastName: lastParts.join(' ') || firstName,
        roles: [role._id],
      }], { session });
      const [profile] = await EmployeeDetails.create([{
        userId: user._id, employeeId, email: user.email, name: input.name, details,
        ...(offerLetter && { offerLetter, offerLetterPdf, offerLetterEmail: { status: 'pending', attempt: 1 } }),
      }], { session });
      return { user, profile };
    });
    let employeeDetails = profile;
    const userId = String(user._id);
    let accountEmailQueued = false;
    try {
      await enqueueEmail(automaticPassword
        ? { template: 'employee-invitation', userId, attempt: 1, idempotencyKey: `employee-invitation-${userId}-1` }
        : { template: 'employee-account-created', userId, idempotencyKey: `employee-account-created:${userId}` });
      accountEmailQueued = true;
    } catch (error) {
      logger.warn('Employee account email was not queued', { code: error.code || 'UNKNOWN' });
    }
    if (offerLetter) {
      await queueOfferLetter(user._id, 1);
      employeeDetails = await EmployeeDetails.findOne({ userId: user._id });
    }
    response.status(201).json({ ok: true, data: { employee: formatEmployee(user, employeeDetails), accountEmailQueued } });
  } catch (error) {
    if (error?.code === 11000 && (error.keyPattern?.employeeId || error.keyValue?.employeeId)) {
      return next(new HttpError(409, 'EMPLOYEE_ID_EXISTS', 'That employee ID was already assigned. Try creating the employee again.'));
    }
    if (error?.code === 11000 && (error.keyPattern?.email || error.keyValue?.email)) {
      return next(new HttpError(409, 'EMPLOYEE_EXISTS', 'An account already exists with that email address. Try signing in as an employee with that email and password, or use a different email address.'));
    }
    next(error);
  }
});


router.post('/:id/retry-invitation', async (request, response) => {
  const user = await findActiveEmployee(request.params.id);
  const result = await User.updateOne({
    _id: user._id, isActive: true, deletedAt: null, employeeInvitePasswordPending: true, 'employeeInvite.status': 'Failed',
  }, {
    $set: { 'employeeInvite.status': 'Pending', 'employeeInvite.updatedAt': new Date() },
    $inc: { 'employeeInvite.attempt': 1 },
    $unset: { 'employeeInvite.reason': '' },
  });
  if (!result.modifiedCount) throw new HttpError(409, 'INVITATION_NOT_RETRYABLE', 'This sign-in email is not available to retry.');
  response.json({ ok: true, data: { invitationStatus: 'Pending' } });
});

router.get('/:id/offer-letter/pdf', async (request, response) => {
  const user = await findActiveEmployee(request.params.id);
  await sendOfferLetterPdf(user._id, response);
});

router.post('/:id/offer-letter', async (request, response) => {
  const user = await findActiveEmployee(request.params.id);
  const offerLetter = offerLetterSchema.parse(request.body);
  const offerLetterPdf = await generateOfferLetterPdf(offerLetter);
  await EmployeeDetails.updateOne({ userId: user._id }, {
    $setOnInsert: {
      employeeId: user.employeeId, email: user.email,
      name: `${user.firstName} ${user.lastName}`.trim(), details: user.employeeProfile || {},
    },
  }, { upsert: true });
  await saveAndQueueOfferLetter(user, response, { offerLetter, offerLetterPdf });
});

router.post('/:id/offer-letter/resend', async (request, response) => {
  const user = await findActiveEmployee(request.params.id);
  await saveAndQueueOfferLetter(user, response, {});
});

async function saveAndQueueOfferLetter(user, response, update) {
  const userId = user._id;
  const filter = update.offerLetter
    ? { $or: [{ 'offerLetterEmail.status': { $ne: 'pending' } }, { offerLetterPdf: { $exists: false } }] }
    : { offerLetterPdf: { $exists: true }, 'offerLetterEmail.status': { $ne: 'pending' } };
  const profile = await EmployeeDetails.findOneAndUpdate({ userId, ...filter }, {
    $set: {
      ...update, 'offerLetterEmail.status': 'pending', 'offerLetterEmail.lastError': '', 'offerLetterEmail.sentAt': null,
    },
    $inc: { 'offerLetterEmail.attempt': 1 },
  }, { returnDocument: 'after' });
  if (!profile) {
    const exists = await EmployeeDetails.exists({ userId, offerLetterPdf: { $exists: true } });
    if (!exists) throw new HttpError(404, 'OFFER_LETTER_NOT_FOUND', 'Generate an offer letter before sending it.');
    throw new HttpError(409, 'OFFER_LETTER_PENDING', 'The current offer letter email is still queued. Try again after it finishes.');
  }
  await queueOfferLetter(userId, profile.offerLetterEmail.attempt);
  const updated = await EmployeeDetails.findOne({ userId });
  response.set('Cache-Control', 'private, no-store').json({ ok: true, data: { employee: formatEmployee(user, updated) } });
}

router.patch('/:id', async (request, response, next) => {
  try {
    const input = detailsSchema.partial().parse(request.body);
    const employeeRole = await Role.findOne({ name: 'Employee' }).select('_id').lean();
    const user = await User.findOne({ _id: request.params.id, deletedAt: null, ...(employeeRole ? { roles: employeeRole._id } : {}) }).select('+passwordHash +employeeInvite');
    if (!user) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee account was not found.');
    if (input.name) {
      const [firstName, ...lastParts] = input.name.split(/\s+/);
      user.firstName = firstName;
      user.lastName = lastParts.join(' ') || firstName;
    }
    if (input.email) user.email = input.email;
    if (input.password) {
      user.passwordHash = await bcrypt.hash(input.password, 12);
      user.employeeInvitePasswordPending = false;
      if (user.employeeInvite?.status && user.employeeInvite.status !== 'Sent') user.employeeInvite = { ...user.employeeInvite, status: 'Cancelled', updatedAt: new Date() };
    }
    if (input.status) user.isActive = input.status === 'Active';
    const profile = Object.fromEntries(Object.entries(input).filter(([key]) => !['name', 'email', 'password', 'status'].includes(key)));
    const details = await EmployeeDetails.findOneAndUpdate(
      { userId: user._id },
      { $set: { employeeId: user.employeeId, email: input.email || user.email, name: input.name || `${user.firstName} ${user.lastName}`.trim() }, $setOnInsert: { details: user.employeeProfile || {} } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    details.details = { ...(details.details || {}), ...profile };
    await details.save();
    await user.save();
    response.json({ ok: true, data: { employee: formatEmployee(user, details) } });
  } catch (error) {
    if (error?.code === 11000) return next(new HttpError(409, 'EMPLOYEE_EXISTS', 'An account already exists with that email address.'));
    next(error);
  }
});

router.delete('/:id', async (request, response) => {
  const id = z.string().regex(/^[a-f\d]{24}$/i).parse(request.params.id);
  const employeeRole = await Role.findOne({ name: 'Employee' }).select('_id').lean();
  if (!employeeRole) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee account was not found.');

  await User.db.transaction(async (session) => {
    const removed = await User.deleteOne({ _id: id, roles: [employeeRole._id] }, { session });
    if (!removed.deletedCount) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee account was not found.');

    const account = { userId: id };
    await EmployeeDetails.deleteMany(account, { session });
    await PasswordResetToken.deleteMany(account, { session });
    await RefreshSession.deleteMany(account, { session });
    await PayrollEmailVerification.deleteOne({ _id: id }, { session });
  });
  response.json({ ok: true, data: { deleted: true } });
});

export default router;
