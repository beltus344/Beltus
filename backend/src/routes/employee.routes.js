import { claimQualifications, cleanFiles, documentIds, hasFile, queueFileCleanup, readFileBytes, withPrivateFiles } from '../services/private-file.service.js';
import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/authenticate.js';
import { designationKey } from '../config/page-access.mjs';
import { PageAccess } from '../models/page-access.model.js';
import { designationPages } from '../services/page-access.service.js';
import { upload, verifyFileSignatures } from '../middleware/upload.js';
import { withDirectoryPhoto, directoryFormBody } from '../services/directory-photo.service.js';
import { employeeSequence, formatEmployeeId } from '../config/employee-id.mjs';
import { chooseEmployeeId, employeeIdTransaction } from '../services/employee-id.service.js';
import { linkLegacySender, removeDeletedEmployeeConflicts, removeEmployeeFiles, removeEmployeeRecords, syncEmployeeId } from '../services/employee-records.service.js';
import {
  EmployeeDesignation, EmployeeDetails, EmployeePreviousSalarySlip, previousSalarySlipIds, rememberDesignation,
} from '../models/employee-details.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { lockAccountForWrite, saveAccountChanges } from '../services/account-access.service.js';
import { HttpError } from '../utils/http-error.js';
import { emailWorkerOnline, enqueueEmail } from '../jobs/queues/email.queue.js';
import { mailer } from '../config/email.js';
import { logger } from '../config/logger.js';
import { latestEmployeeBirthDate } from '../config/employee-birth-date.mjs';
import { aadhaarError, aadhaarPattern } from '../config/employee-aadhaar.mjs';
import { decryptAadhaar, encryptAadhaar } from '../services/employee-aadhaar.service.js';
import { employeeEmailSuggestion, unconfirmedEmployeeEmail } from '../config/employee-email.mjs';
import { dispatchEmployeeInvitation } from '../services/client-quote-delivery.service.js';
import {
  OFFER_LETTER_LAYOUT_VERSION, offerLetterFilename, offerLetterSchema, offerProfile, offerProfileUpdates, prepareOfferLetter,
} from '../services/offer-letter.service.js';
import { deliverOfferLetter, offerLetterTimeoutCutoff, unconfirmedDelivery } from '../services/offer-letter-delivery.service.js';
import { readEmployeeBirthdays } from '../services/employee-birthday.service.js';

const router = Router();
const salarySlipExtensions = new Map([
  ['application/pdf', 'pdf'],
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
]);
const maxPreviousSalarySlips = 3;
const uploadEmployeeFiles = upload.fields([
  { name: 'previousSalarySlip', maxCount: maxPreviousSalarySlips },
  { name: 'profileImage', maxCount: 1 },
]);
const previousJobDate = z.union([z.iso.date(), z.literal('')]).optional();
const experienceSchema = z.object({
  years: z.number().int().min(0).max(20),
  employer: z.string().trim().max(160).optional(),
  designation: z.string().trim().max(100).optional(),
  startDate: previousJobDate,
  endDate: previousJobDate,
}).superRefine(({ years, employer, designation, startDate, endDate }, context) => {
  if (!years) return;
  if (!employer) context.addIssue({ code: 'custom', path: ['employer'], message: 'Enter the previous employer.' });
  if (!designation) context.addIssue({ code: 'custom', path: ['designation'], message: 'Enter the previous job title.' });
  if (startDate && endDate && endDate < startDate) {
    context.addIssue({ code: 'custom', path: ['endDate'], message: 'Previous job end date must be on or after its start date.' });
  }
}).transform((experience) => experience.years ? experience : { years: 0 });

const detailsSchema = z.object({
  employeeId: z.string().trim().toUpperCase().max(32).optional(),
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(254),
  confirmWorkEmail: z.string().trim().toLowerCase().max(254).optional(),
  password: z.string().min(8, 'Use at least 8 characters.').max(128).optional(),
  phone: z.string().trim().max(40).optional().default(''),
  dob: z.string()
    .refine((date) => date === '' || z.iso.date().safeParse(date).success, {
      error: 'Enter a valid date of birth.', abort: true,
    })
    .refine((date) => date <= latestEmployeeBirthDate(), 'The employee must be at least 18 years old.')
    .optional(),
  gender: z.string().max(40).optional().default(''),
  parentOrHusbandName: z.string().trim().max(160).optional(),
  familyRelationship: z.enum(['Father', 'Mother', 'Husband']).optional(),
  aadhaarNumber: z.string().trim().regex(aadhaarPattern, aadhaarError).transform((value) => value.replace(/[ -]/g, '')).optional(),
  department: z.string().trim().max(100).optional(),
  designation: z.string().trim().min(1, 'Select or enter a designation.').max(100).transform((name) => name.replace(/\s+/g, ' ')),
  joiningDate: z.string().max(20).optional().default(''),
  employmentType: z.string().max(40).optional().default('Full-time'),
  experience: experienceSchema.optional(),
  address: z.string().max(500).optional(),
  permanentAddress: z.string().trim().max(500).optional(),
  emergencyName: z.string().max(160).optional().default(''),
  emergencyPhone: z.string().max(40).optional().default(''),
  basicSalary: z.coerce.number().min(0).max(100000000).default(0),
  pfRate: z.coerce.number().min(0).max(100),
  esiRate: z.coerce.number().min(0).max(100),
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
  uan: z.string().regex(/^(?:[0-9]{12})?$/, 'Enter exactly 12 digits for UAN or leave it blank.').optional(),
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
  pfRate: detailsSchema.shape.pfRate.default(0),
  esiRate: detailsSchema.shape.esiRate.default(0),
  joiningDate: joiningDateSchema,
  address: detailsSchema.shape.address.default(''),
  department: detailsSchema.shape.department.unwrap().min(1, 'Select or enter a department.'),
  offerLetter: offerLetterSchema.optional(),
});
const editEmployeeSchema = detailsSchema.partial().extend({
  joiningDate: joiningDateSchema.optional(),
  removeProfileImage: z.boolean().optional(),
});

async function storeLetter(update, store) {
  const { offerLetterPdf, ...fields } = update;
  if (offerLetterPdf) fields.offerLetterPdfFile = await store('offerLetterPdf', offerLetterPdf);
  return fields;
}

function saveWithPhoto(file, transaction, save, slips = [], preparedLetter = {}) {
  return withDirectoryPhoto(file, 'employee', (photo) => withPrivateFiles(async (store) => {
    const letter = await storeLetter(preparedLetter, store);
    const uploads = [];
    for (const slip of slips) {
      if (!salarySlipExtensions.has(slip.mimetype)) {
        throw new HttpError(415, 'INVALID_SALARY_SLIP_TYPE', 'Upload previous salary slips as PDF, JPG, or PNG.');
      }
      uploads.push({ mime: slip.mimetype, contentFile: await store('content', slip.buffer) });
    }
    return transaction((session) => save(session, photo, uploads, letter));
  }));
}

async function appendPreviousSalarySlips(profile, files, session) {
  if (!files?.length) return;
  if (!(profile.details?.experience?.years > 0)) {
    throw new HttpError(422, 'EXPERIENCE_REQUIRED', 'Enter previous employment details before uploading a salary slip.');
  }
  if (previousSalarySlipIds(profile).length + files.length > maxPreviousSalarySlips) {
    throw new HttpError(422, 'TOO_MANY_SALARY_SLIPS', 'You can save up to three previous salary slips per employee.');
  }
  const slips = await EmployeePreviousSalarySlip.insertMany(files.map((file) => ({
    userId: profile.userId, ...file,
  })), { session });
  profile.previousSalarySlipIds.push(...slips.map((slip) => slip._id));
}

function profileFields(input, current = {}) {
  const fields = Object.fromEntries(Object.entries(input).filter(([key]) =>
    !['name', 'email', 'confirmWorkEmail', 'password', 'status', 'employeeId', 'aadhaarNumber'].includes(key)));
  // Keep names recorded before the relationship selector until an admin identifies them.
  if (input.parentOrHusbandName === '') {
    fields.familyRelationship = '';
  } else if (input.familyRelationship && !(input.parentOrHusbandName || current.parentOrHusbandName)) {
    throw new HttpError(422, 'FAMILY_NAME_REQUIRED', 'Enter the name for the selected relationship.');
  } else if (input.parentOrHusbandName && input.parentOrHusbandName !== current.parentOrHusbandName
    && !input.familyRelationship && !current.familyRelationship) {
    throw new HttpError(422, 'RELATIONSHIP_REQUIRED', 'Select Father, Mother or Husband for the name entered.');
  }
  if (input.aadhaarNumber !== undefined) fields.aadhaarLast4 = input.aadhaarNumber.slice(-4);
  return fields;
}

function checkWorkEmail({ email, confirmWorkEmail }) {
  const suggestion = employeeEmailSuggestion(email);
  if (suggestion && confirmWorkEmail !== email.toLowerCase()) {
    throw new HttpError(422, 'EMPLOYEE_EMAIL_CHECK', `Did you mean ${suggestion}? Check the work email before sending sign-in details and the offer letter.`);
  }
  return Boolean(suggestion);
}

function checkRecipient(user) {
  if (unconfirmedEmployeeEmail(user)) {
    throw new HttpError(409, 'EMPLOYEE_EMAIL_CHECK', 'Check the work email in Edit employee before resending.');
  }
}

function formatEmployee(user, detailsRecord) {
  const details = detailsRecord?.details ?? user.employeeProfile;
  const name = detailsRecord?.name || `${user.firstName} ${user.lastName}`.trim();
  const offerLetter = detailsRecord?.offerLetter ?? details?.offerLetter;
  const slipIds = previousSalarySlipIds(detailsRecord);
  const delivery = detailsRecord?.offerLetterEmail;
  const stalled = delivery?.status === 'sending' && delivery.startedAt < offerLetterTimeoutCutoff();
  return {
    ...(details || {}),
    id: String(user._id),
    employeeId: user.employeeId,
    name,
    email: user.email,
    // A personal avatar (including a legacy upload with no owner metadata) is never a directory photo.
    profileImage: detailsRecord?.directoryPhoto?.secureUrl ? { secureUrl: detailsRecord.directoryPhoto.secureUrl } : null,
    hasPreviousSalarySlip: slipIds.length > 0,
    previousSalarySlipIds: slipIds,
    offerLetter,
    offerLetterNeedsRefresh: Boolean(offerLetter && detailsRecord?.offerLetterLayoutVersion !== OFFER_LETTER_LAYOUT_VERSION),
    offerLetterUpdates: offerProfileUpdates(offerLetter, detailsRecord?.offerLetterProfile, offerProfile(name, details)),
    ...(user.employeeInvite?.status && { invitationStatus: user.employeeInvite.status }),
    offerLetterEmail: stalled ? { status: 'failed', attempt: delivery.attempt, lastError: unconfirmedDelivery }
      : delivery || { status: 'not-sent', attempt: 0, sentAt: null, lastError: '' },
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

async function findEmployee(id, { activeOnly = true } = {}) {
  const role = await Role.findOne({ name: 'Employee' }).select('_id').lean();
  const user = role && /^[a-f\d]{24}$/i.test(id) && await User.findOne({
    _id: id, roles: role._id, deletedAt: null, ...(activeOnly && { isActive: true }),
  }).select('+employeeInvite +employeeEmailTypoConfirmed').lean();
  if (!user) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', activeOnly ? 'An active employee account was not found.' : 'Employee account was not found.');
  return user;
}

async function sendOfferLetterPdf(userId, response) {
  const profile = await EmployeeDetails.findOne({ userId }).select('employeeId +offerLetterPdf +offerLetterPdfFile');
  if (!hasFile(profile, 'offerLetterPdf')) {
    throw new HttpError(404, 'OFFER_LETTER_NOT_FOUND', 'No offer letter has been issued.');
  }
  const pdf = await readFileBytes(profile, 'offerLetterPdf');
  response.set('Cache-Control', 'private, no-store')
    .type('application/pdf')
    .set('Content-Disposition', `inline; filename="${offerLetterFilename(profile.employeeId)}"`)
    .send(pdf);
}

async function sendPreviousSalarySlip(userId, requestedId, response) {
  const profile = await EmployeeDetails.findOne({ userId }).select('previousSalarySlipMime previousSalarySlipIds');
  const ids = previousSalarySlipIds(profile);
  const id = requestedId ?? ids[0];
  const index = ids.indexOf(id);
  if (index === -1) {
    throw new HttpError(404, 'SALARY_SLIP_NOT_FOUND', 'No matching previous salary slip is on file.');
  }
  const slip = id === 'legacy'
    ? await EmployeeDetails.findById(profile._id).select('previousSalarySlipMime +previousSalarySlip +previousSalarySlipFile')
    : await EmployeePreviousSalarySlip.findOne({ _id: id, userId }).select('mime +content +contentFile');
  const mime = slip?.mime ?? slip?.previousSalarySlipMime;
  const content = await readFileBytes(slip, id === 'legacy' ? 'previousSalarySlip' : 'content');
  const extension = salarySlipExtensions.get(mime);
  if (!extension || !content?.length) {
    throw new HttpError(404, 'SALARY_SLIP_NOT_FOUND', 'No matching previous salary slip is on file.');
  }
  response.set('Cache-Control', 'private, no-store')
    .type(mime)
    .attachment(`previous-salary-slip-${index + 1}.${extension}`)
    .send(Buffer.from(content));
}

async function dispatchOfferLetter(userId, attempt, { preferWorker = false } = {}) {
  // Explicit sends can use the API's Brevo account even when a previous job is stuck.
  if (!mailer || (preferWorker && await emailWorkerOnline())) {
    try {
      return await enqueueEmail({
        template: 'employee-offer-letter', userId: String(userId), attempt,
        idempotencyKey: `employee-offer-letter:${userId}:${attempt}`,
      });
    } catch (error) {
      logger.warn('Employee offer letter was not queued', { code: error.code || 'UNKNOWN' });
      if (!mailer) {
        await EmployeeDetails.updateOne({ userId, 'offerLetterEmail.attempt': attempt, 'offerLetterEmail.status': 'pending' }, {
          $set: {
            'offerLetterEmail.status': 'failed',
            'offerLetterEmail.lastError': 'Email unavailable. Configure Brevo on the API or restore the email queue and retry.',
          },
        });
        return;
      }
    }
  }
  try {
    await deliverOfferLetter({ userId, attempt }, (message) => mailer.sendMail(message));
  } catch (error) {
    // The employee and PDF have already been saved. Return the stored delivery outcome.
    logger.warn('Employee offer letter delivery failed', { code: error.code || 'UNKNOWN' });
  }
}

function offerLetterWorkerOnline(record) {
  return record?.offerLetterEmail?.status === 'pending' ? emailWorkerOnline() : undefined;
}

router.get('/me/offer-letter', authenticate, requireEmployeeAccount, async (request, response) => {
  const profile = await EmployeeDetails.findOne({
    userId: request.user.id, $or: [
      { 'offerLetterPdfFile.publicId': { $type: 'string' } },
      { offerLetterPdf: { $type: 'binData', $ne: Buffer.alloc(0) } },
    ],
  }).select('offerLetter.issueDate').lean();
  response.set('Cache-Control', 'private, no-store').json({
    ok: true, data: { available: Boolean(profile), issueDate: profile?.offerLetter?.issueDate ?? null },
  });
});

router.get('/me/offer-letter/pdf', authenticate, requireEmployeeAccount, async (request, response) => {
  await sendOfferLetterPdf(request.user.id, response);
});

router.get('/me/previous-salary-slip', authenticate, requireEmployeeAccount, async (request, response) => {
  await sendPreviousSalarySlip(request.user.id, request.query.slip, response);
});

router.use(authenticate, requirePermission('employees.manage', { page: 'employees' }));

async function checkDelegatedTitle(request, title) {
  if (request.delegatedPage && Object.keys(await designationPages(title)).length) {
    throw new HttpError(403, 'PROTECTED_DESIGNATION', 'Only the workspace admin can manage accounts with additional permissions.');
  }
}

// A delegate must not be able to change their own grants or take over a privileged account.
router.use('/:id', async (request, _response, next) => {
  if (!request.delegatedPage || ['GET', 'HEAD'].includes(request.method)) return next();
  const target = await findEmployee(request.params.id, { activeOnly: false });
  const profile = await EmployeeDetails.findOne({ userId: target._id }).select('details.designation').lean();
  if (String(target._id) === request.user.id || target.roles.length !== 1) {
    throw new HttpError(403, 'PROTECTED_EMPLOYEE', 'Only the workspace admin can change this account.');
  }
  await checkDelegatedTitle(request, profile ? profile.details?.designation : target.employeeProfile?.designation);
  next();
});

router.get('/', async (request, response) => {
  const employeeRole = await Role.findOne({ name: 'Employee' }).select('_id').lean();
  if (!employeeRole) return response.json({ ok: true, data: { employees: [], designations: [] } });
  const users = await User.find({ roles: employeeRole._id, deletedAt: null }).select('+employeeInvite').sort({ createdAt: -1 }).lean();
  const userIds = users.map((user) => user._id);
  const [details, designations, protectedTitles] = await Promise.all([
    EmployeeDetails.find({ userId: { $in: userIds } }).lean(),
    EmployeeDesignation.distinct('name'),
    request.delegatedPage ? PageAccess.find({ pages: { $exists: true, $ne: {} } }).distinct('_id') : [],
  ]);
  const detailsByUserId = new Map(details.map((item) => [String(item.userId), item]));
  response.set('Cache-Control', 'private, no-store');
  response.json({ ok: true, data: {
    employees: users.map((user) => {
      const employee = formatEmployee(user, detailsByUserId.get(String(user._id)));
      if (request.delegatedPage && (user.roles.length !== 1 || employee.id === request.user.id
        || protectedTitles.includes(designationKey(employee.designation)))) employee.protectedAccount = true;
      return employee;
    }),
    designations,
  } });
});

router.get('/next-id', async (request, response) => {
  const joiningDate = joiningDateSchema.parse(request.query.joiningDate);
  const role = await Role.findOne({ name: 'Employee' }).select('_id').lean();
  const employeeId = await chooseEmployeeId({ roleId: role?._id, joiningDate });
  response.set('Cache-Control', 'private, no-store').json({ ok: true, data: { employeeId } });
});

// Directory, employee self-service and delegated page access only receive the masked identifier.
router.get('/:id/aadhaar', requirePermission('employees.manage', { roleName: 'Super Admin' }), async (request, response) => {
  const user = await findEmployee(request.params.id, { activeOnly: false });
  const profile = await EmployeeDetails.findOne({ userId: user._id }).select('aadhaarEncrypted').lean();
  if (!profile?.aadhaarEncrypted) throw new HttpError(404, 'AADHAAR_NOT_FOUND', 'No Aadhaar number is saved for this employee.');
  response.set('Cache-Control', 'private, no-store').json({
    ok: true, data: { aadhaarNumber: decryptAadhaar(user._id, profile.aadhaarEncrypted) },
  });
});

router.get('/:id', async (request, response, next) => {
  try {
    const user = await findEmployee(request.params.id, { activeOnly: false });
    const details = await EmployeeDetails.findOne({ userId: user._id }).lean();
    response.set('Cache-Control', 'private, no-store').json({
      ok: true,
      data: { employee: formatEmployee(user, details), emailWorkerOnline: await offerLetterWorkerOnline(details) },
    });
  } catch (error) { next(error); }
});

router.post('/', uploadEmployeeFiles, verifyFileSignatures, async (request, response, next) => {
  try {
    const { offerLetter, ...input } = createEmployeeSchema.parse(directoryFormBody(request));
    await checkDelegatedTitle(request, input.designation);
    const employeeEmailTypoConfirmed = checkWorkEmail(input);
    const automaticPassword = !input.password;
    if (await User.exists({ email: input.email.toLowerCase(), deletedAt: null })) {
      throw new HttpError(409, 'EMPLOYEE_EXISTS', 'An account already exists with that email address.');
    }
    const preparedLetter = offerLetter ? await prepareOfferLetter(offerLetter) : undefined;
    const [firstName, ...lastParts] = input.name.split(/\s+/);
    const passwordHash = await bcrypt.hash(input.password || randomBytes(32).toString('hex'), 12);
    const role = await Role.findOneAndUpdate(
      { name: 'Employee' },
      { $setOnInsert: { description: 'Standard employee account.', permissions: [], isSystem: true } },
      { upsert: true, returnDocument: 'after' },
    ).select('_id').lean();
    const details = profileFields(input);
    const photo = request.files?.profileImage?.[0];
    const { user, profile, files } = await saveWithPhoto(photo, employeeIdTransaction, async (session, directoryPhoto, slips, letter) => {
      await claimQualifications(details.qualifications, [], request.user.id, session);
      const employeeId = await chooseEmployeeId({
        roleId: role._id, joiningDate: input.joiningDate, requestedId: input.employeeId, session,
      });
      const files = await removeDeletedEmployeeConflicts({ roleId: role._id, employeeId, email: input.email.toLowerCase() }, session);
      const [user] = await User.create([{
        employeeId,
        email: input.email,
        employeeEmailTypoConfirmed,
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
        userId: user._id, employeeId, email: user.email, name: input.name, details, directoryPhoto,
        aadhaarEncrypted: encryptAadhaar(user._id, input.aadhaarNumber),
        ...(offerLetter && {
          ...letter, offerLetterProfile: offerProfile(input.name, details),
          offerLetterEmail: { status: 'pending', attempt: 1 },
        }),
      }], { session });
      if (slips.length) {
        await appendPreviousSalarySlips(profile, slips, session);
        await profile.save({ session });
      }
      await rememberDesignation(input.designation, session);
      return { user, profile, files };
    }, request.files?.previousSalarySlip, preparedLetter);
    if (!await removeEmployeeFiles(files)) logger.warn('Some previous employee files could not be removed.');
    let employeeDetails = profile;
    const userId = String(user._id);
    let accountEmailQueued = false;
    let invitationStatus;
    try {
      if (automaticPassword) {
        invitationStatus = await dispatchEmployeeInvitation(userId, 1);
        accountEmailQueued = invitationStatus === 'Pending';
      } else {
        await enqueueEmail({ template: 'employee-account-created', userId, idempotencyKey: `employee-account-created:${userId}` });
        accountEmailQueued = true;
      }
    } catch (error) {
      logger.warn('Employee account email was not queued', { code: error.code || 'UNKNOWN' });
    }
    if (offerLetter) {
      await dispatchOfferLetter(user._id, 1, { preferWorker: true });
      employeeDetails = await EmployeeDetails.findOne({ userId: user._id });
    }
    const employee = formatEmployee(user, employeeDetails);
    if (invitationStatus) employee.invitationStatus = invitationStatus;
    response.status(201).json({ ok: true, data: { employee, accountEmailQueued } });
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
  const user = await findEmployee(request.params.id);
  checkRecipient(user);
  if (user.employeeInvite?.status === 'Pending' && request.body?.retryPending === true) {
    const invitationStatus = await dispatchEmployeeInvitation(user._id, user.employeeInvite.attempt);
    return response.json({ ok: true, data: { invitationStatus } });
  }
  const updated = await User.findOneAndUpdate({
    _id: user._id, email: user.email, isActive: true, deletedAt: null, 'employeeInvite.status': { $nin: ['Pending', 'Sending'] },
  }, {
    $set: {
      employeeInvitePasswordPending: true,
      'employeeInvite.status': 'Pending',
      'employeeInvite.passwordMode': 'direct',
      'employeeInvite.updatedAt': new Date(),
    },
    $inc: { 'employeeInvite.attempt': 1 },
    $unset: { 'employeeInvite.reason': '' },
  }, { returnDocument: 'after' }).select('+employeeInvite').lean();
  if (!updated) throw new HttpError(409, 'INVITATION_NOT_RETRYABLE', 'A sign-in email is already queued or the employee account is no longer active.');
  const invitationStatus = await dispatchEmployeeInvitation(user._id, updated.employeeInvite.attempt);
  response.json({ ok: true, data: { invitationStatus } });
});

router.get('/:id/offer-letter/pdf', async (request, response) => {
  const user = await findEmployee(request.params.id);
  await sendOfferLetterPdf(user._id, response);
});

router.get('/:id/previous-salary-slip', async (request, response) => {
  const user = await findEmployee(request.params.id, { activeOnly: false });
  await sendPreviousSalarySlip(user._id, request.query.slip, response);
});

router.post('/:id/offer-letter', async (request, response) => {
  const user = await findEmployee(request.params.id);
  checkRecipient(user);
  const offerLetter = offerLetterSchema.parse(request.body);
  const preparedLetter = await prepareOfferLetter(offerLetter);
  const profile = await EmployeeDetails.findOne({ userId: user._id }).select('name details').lean()
    || await User.db.transaction(async (session) => {
      await lockAccountForWrite(user._id, session);
      return EmployeeDetails.findOneAndUpdate({ userId: user._id }, {
        $setOnInsert: {
          employeeId: user.employeeId, email: user.email,
          name: `${user.firstName} ${user.lastName}`.trim(), details: user.employeeProfile || {},
        },
      }, { upsert: true, returnDocument: 'after', session }).select('name details').lean();
    });
  await saveAndSendOfferLetter(user, response, {
    ...preparedLetter, offerLetterProfile: offerProfile(profile.name, profile.details),
  });
});

router.post('/:id/offer-letter/resend', async (request, response) => {
  const user = await findEmployee(request.params.id);
  checkRecipient(user);
  const profile = await EmployeeDetails.findOne({ userId: user._id }).lean();
  const { offerLetter, offerLetterUpdates, offerLetterNeedsRefresh } = formatEmployee(user, profile);
  if (!profile || !offerLetter) {
    throw new HttpError(404, 'OFFER_LETTER_NOT_FOUND', 'Generate an offer letter before sending it.');
  }
  if (Object.keys(offerLetterUpdates).length) {
    throw new HttpError(409, 'OFFER_LETTER_OUTDATED', 'Employee details changed. Use Generate and send to update the PDF.');
  }
  let update = {};
  if (offerLetterNeedsRefresh) {
    const saved = offerLetterSchema.safeParse(offerLetter);
    if (!saved.success) {
      throw new HttpError(409, 'OFFER_LETTER_INCOMPLETE', 'Review the saved offer details and use Generate and send to create a complete letter.');
    }
    update = await prepareOfferLetter(saved.data);
  }
  await saveAndSendOfferLetter(user, response, update, profile);
});

async function saveAndSendOfferLetter(user, response, update, previous) {
  const userId = user._id;
  // Retry the same queued job, but never overwrite an edit or a worker claim made while rendering.
  const retry = previous?.offerLetterEmail?.status === 'pending';
  const { profile, oldId } = await withPrivateFiles(async (store) => {
    const fields = await storeLetter(update, store);
    return User.db.transaction(async (session) => {
      const current = await EmployeeDetails.findOneAndUpdate({
        userId,
        ...(previous && { _id: previous._id, updatedAt: previous.updatedAt ?? null }),
        $or: [
          { 'offerLetterEmail.status': { $ne: 'sending' } },
          { 'offerLetterEmail.status': 'sending', 'offerLetterEmail.startedAt': { $lt: offerLetterTimeoutCutoff() } },
        ],
      }, {
        $set: {
          ...fields, 'offerLetterEmail.status': 'pending', 'offerLetterEmail.lastError': '',
          'offerLetterEmail.sentAt': null, 'offerLetterEmail.startedAt': null,
        },
        ...(fields.offerLetterPdfFile && { $unset: { offerLetterPdf: '' } }),
        ...(!retry && { $inc: { 'offerLetterEmail.attempt': 1 } }),
      }, { session, returnDocument: 'before' }).select('offerLetterEmail +offerLetterPdfFile');
      if (!current) {
        throw new HttpError(409, 'OFFER_LETTER_PENDING', 'The employee record changed or the letter is being sent. Reopen the offer letter to check its status.');
      }
      const oldId = fields.offerLetterPdfFile && current.offerLetterPdfFile?.publicId;
      await queueFileCleanup([oldId], session);
      const profile = await EmployeeDetails.findById(current._id).select('offerLetterEmail').session(session);
      return { profile, oldId };
    });
  });
  await cleanFiles([oldId]);
  const { attempt } = profile.offerLetterEmail;
  const job = await dispatchOfferLetter(userId, attempt);
  if (retry) {
    const state = await job?.getState();
    if (state === 'completed' || state === 'failed') {
      await EmployeeDetails.updateOne({ userId, 'offerLetterEmail.attempt': attempt, 'offerLetterEmail.status': 'pending' }, {
        $set: {
          'offerLetterEmail.status': 'failed',
          'offerLetterEmail.lastError': state === 'failed'
            ? 'The previous email attempt failed. Use Resend PDF to try again.'
            : unconfirmedDelivery,
        },
      });
    }
  }
  const updated = await EmployeeDetails.findOne({ userId });
  response.set('Cache-Control', 'private, no-store').json({
    ok: true,
    data: { employee: formatEmployee(user, updated), emailWorkerOnline: await offerLetterWorkerOnline(updated) },
  });
}

router.patch('/:id', uploadEmployeeFiles, verifyFileSignatures, async (request, response, next) => {
  try {
    const body = directoryFormBody(request);
    const { removeProfileImage, ...parsed } = editEmployeeSchema.parse(body);
    const photo = request.files?.profileImage?.[0];
    if (photo && removeProfileImage) throw new HttpError(422, 'PHOTO_CONFLICT', 'Choose either a new photo or remove the current one.');
    // A partial Zod schema can still supply creation defaults for omitted fields.
    const input = Object.fromEntries(Object.entries(parsed).filter(([key]) => Object.hasOwn(body, key)));
    await checkDelegatedTitle(request, input.designation);
    const transaction = input.employeeId !== undefined || input.joiningDate || input.email
      ? employeeIdTransaction : (work) => User.db.transaction(work);
    const { user, details, files, releasedEmployeeNumber } = await saveWithPhoto(photo, transaction, async (session, directoryPhoto, slips) => {
      const employeeRole = await Role.findOne({ name: 'Employee' }).select('_id').session(session).lean();
      const user = employeeRole && await User.findOne({ _id: request.params.id, deletedAt: null, roles: employeeRole._id })
        .select('+passwordHash +employeeInvite').session(session);
      if (!user) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee account was not found.');
      const existing = await EmployeeDetails.findOne({ userId: user._id })
        .select(input.aadhaarNumber === undefined ? '+previousSalarySlipFile' : '+previousSalarySlipFile +aadhaarEncrypted').session(session);
      const previousDate = existing?.details?.joiningDate ?? user.employeeProfile?.joiningDate;
      const joiningDate = input.joiningDate ?? previousDate;
      const sequence = employeeSequence(user.employeeId);
      const dateChanged = joiningDate !== previousDate;
      const requestedId = input.employeeId ?? (dateChanged && Number.isSafeInteger(sequence)
        ? formatEmployeeId(sequence, joiningDate) : user.employeeId);
      const changingId = requestedId !== user.employeeId;
      if (changingId || (dateChanged && Number.isSafeInteger(sequence))) {
        user.employeeId = await chooseEmployeeId({
          roleId: employeeRole._id, joiningDate, requestedId, excludeId: user._id, session,
        });
      }
      const files = await removeDeletedEmployeeConflicts({
        roleId: employeeRole._id, employeeId: changingId ? user.employeeId : undefined, email: input.email?.toLowerCase(),
      }, session);
      if (input.name) {
        const [firstName, ...lastParts] = input.name.split(/\s+/);
        user.firstName = firstName;
        user.lastName = lastParts.join(' ') || firstName;
      }
      if (input.email) {
        user.employeeEmailTypoConfirmed = checkWorkEmail(input);
        if (user.email !== input.email.toLowerCase()) await linkLegacySender(user, session);
        user.email = input.email.toLowerCase();
      }
      if (input.password) {
        user.passwordHash = await bcrypt.hash(input.password, 12);
        user.employeeInvitePasswordPending = false;
        if (user.employeeInvite?.status && user.employeeInvite.status !== 'Sent') user.employeeInvite = { ...user.employeeInvite, status: 'Cancelled', updatedAt: new Date() };
      }
      if (input.status) user.isActive = input.status === 'Active';
      const details = existing || new EmployeeDetails({ userId: user._id, details: user.employeeProfile || {} });
      if (input.aadhaarNumber !== undefined) details.aadhaarEncrypted = encryptAadhaar(user._id, input.aadhaarNumber);
      const removed = [];
      if (directoryPhoto || removeProfileImage) {
        if (details.directoryPhoto?.publicId) removed.push(details.directoryPhoto.publicId);
        details.directoryPhoto = directoryPhoto || null;
      }
      details.employeeId = user.employeeId;
      details.email = user.email;
      details.name = input.name || details.name || `${user.firstName} ${user.lastName}`.trim();
      const profile = { ...(details.details || {}), ...profileFields(input, details.details) };
      if (changingId) {
        // Keep the ID only on the account and profile root. Legacy nested copies can outlive an edit.
        if (user.employeeProfile?.employeeId !== undefined) {
          delete user.employeeProfile.employeeId;
          user.markModified('employeeProfile');
        }
        delete profile.employeeId;
        await syncEmployeeId(user, session);
      }
      if (input.qualifications) {
        const before = documentIds([...(details.details?.qualifications || []), ...(user.employeeProfile?.qualifications || [])]);
        removed.push(...await claimQualifications(input.qualifications, before, request.user.id, session));
        if (user.employeeProfile?.qualifications) {
          delete user.employeeProfile.qualifications;
          user.markModified('employeeProfile');
        }
      }
      details.details = profile;
      await appendPreviousSalarySlips(details, slips, session);
      if (input.experience?.years === 0) {
        const previous = await EmployeePreviousSalarySlip.find({ userId: user._id }).select('_id +contentFile').session(session);
        removed.push(details.previousSalarySlipFile?.publicId, ...previous.map((slip) => slip.contentFile?.publicId));
        await EmployeeDetails.updateOne({ _id: details._id }, {
          $unset: { previousSalarySlip: '', previousSalarySlipMime: '', previousSalarySlipFile: '' },
        }, { session });
        details.previousSalarySlipMime = undefined;
        details.previousSalarySlipIds = [];
        await EmployeePreviousSalarySlip.deleteMany({ userId: user._id }, { session });
      }
      files.push({ documents: removed });
      await queueFileCleanup(removed, session);
      await details.save({ session });
      await saveAccountChanges(user, session);
      if (input.designation) await rememberDesignation(input.designation, session);
      const releasedEmployeeNumber = Number.isSafeInteger(sequence) && sequence !== employeeSequence(user.employeeId)
        ? sequence : undefined;
      return { user, details, files, releasedEmployeeNumber };
    }, request.files?.previousSalarySlip);
    if (!await removeEmployeeFiles(files)) logger.warn('Some previous employee files could not be removed.');
    response.json({ ok: true, data: { employee: formatEmployee(user, details), releasedEmployeeNumber } });
  } catch (error) {
    if (error?.code === 11000 && (error.keyPattern?.employeeId || error.keyValue?.employeeId)) {
      return next(new HttpError(409, 'EMPLOYEE_ID_EXISTS', 'This employee ID is already assigned.'));
    }
    if (error?.code === 11000) return next(new HttpError(409, 'EMPLOYEE_EXISTS', 'An account already exists with that email address.'));
    next(error);
  }
});

router.delete('/:id', async (request, response) => {
  const id = z.string().regex(/^[a-f\d]{24}$/i).parse(request.params.id);
  const employeeRole = await Role.findOne({ name: 'Employee' }).select('_id').lean();
  if (!employeeRole) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee account was not found.');

  const files = await employeeIdTransaction((session) => removeEmployeeRecords({ id, roleId: employeeRole._id }, session));
  const fileCleanupFailed = !await removeEmployeeFiles([files]);
  response.json({ ok: true, data: { deleted: true, fileCleanupFailed } });
});

export default router;
