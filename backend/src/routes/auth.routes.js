import { Router } from 'express';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { clientPasswordReset } from '../services/client-email.js';
import { mailer } from '../config/email.js';
import { employeeOnly, designationPages } from '../services/page-access.service.js';
import { authenticate } from '../middleware/authenticate.js';
import { User } from '../models/user.model.js';
import { EmployeeDetails, previousSalarySlipIds } from '../models/employee-details.model.js';
import { RefreshSession } from '../models/refresh-session.model.js';
import { PasswordResetToken } from '../models/password-reset-token.model.js';
import { revokePreviousAccess } from '../services/account-access.service.js';
import { getOrCreateClientDetails } from '../services/client-details.service.js';
import { HttpError } from '../utils/http-error.js';

const router = Router();
const accessCookie = 'beltuzAccessToken';
const refreshCookie = 'beltuzRefreshToken';
const cookieOptions = {
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: env.COOKIE_SAME_SITE,
  path: '/',
};

function makeAccessToken(user) {
  return jwt.sign({ sub: String(user._id) }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL,
    issuer: 'beltuz-crm-api',
    audience: 'beltuz-crm',
    algorithm: 'HS256',
  });
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

async function issueSession(user, response) {
  const accessToken = makeAccessToken(user);
  const refreshToken = jwt.sign({ sub: String(user._id), tokenUse: 'refresh' }, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_TTL,
    jwtid: randomUUID(),
    issuer: 'beltuz-crm-api',
    audience: 'beltuz-crm',
    algorithm: 'HS256',
  });
  const { exp } = jwt.decode(refreshToken);
  const { exp: accessExp } = jwt.decode(accessToken);
  await RefreshSession.create({ userId: user._id, tokenHash: hashToken(refreshToken), expiresAt: new Date(exp * 1000) });
  response.cookie(accessCookie, accessToken, { ...cookieOptions, maxAge: Math.max(0, accessExp * 1000 - Date.now()) });
  response.cookie(refreshCookie, refreshToken, {
    ...cookieOptions,
    path: '/api/v1/auth',
    maxAge: Math.max(0, exp * 1000 - Date.now()),
  });
}

async function safeUser(user) {
  const superAdmin = user.roles?.some((item) => item.name === 'Super Admin');
  const client = user.roles?.some((item) => item.name === 'Client');
  const quoteClientAdmin = !superAdmin && !client && user.roles?.some((item) => item.name === 'Admin' && item.permissions?.includes('clients.manage'));
  const role = superAdmin || quoteClientAdmin ? 'admin' : client ? 'client' : 'employee';
  const clientDetails = role === 'client' ? await getOrCreateClientDetails(user) : null;
  return {
    id: String(user._id),
    employeeId: user.clientId || user.employeeId,
    email: user.email,
    profileImage: user.profileImage || null,
    name: clientDetails?.name || `${user.firstName} ${user.lastName}`.trim(),
    role,
    ...(quoteClientAdmin && { quoteClientAdmin: true }),
    ...(role === 'client' ? {
      clientId: user.clientId || user.employeeId,
      company: clientDetails?.details?.company ?? user.clientProfile?.company ?? '',
      clientProfile: clientDetails?.details || user.clientProfile || {},
    } : {}),
  };
}

router.post('/login', async (request, response, next) => {
  try {
    const identifier = String(request.body?.identifier || request.body?.employeeId || '').trim();
    const password = String(request.body?.password || '');
    const loginType = String(request.body?.loginType || 'admin').toLowerCase();
    if (!['admin', 'employee', 'client'].includes(loginType)) throw new HttpError(400, 'INVALID_LOGIN_TYPE', 'Choose a valid account type.');
    if (!identifier || !password || identifier.length > 254 || password.length > 128) {
      throw new HttpError(400, 'INVALID_CREDENTIALS', 'Enter your employee ID or admin email and password.');
    }
    const normalized = identifier.toUpperCase();
    const user = await User.findOne({
      $or: [{ employeeId: normalized }, { email: identifier.toLowerCase() },
        ...(loginType === 'client' ? [{ clientId: normalized }] : [])],
      isActive: true,
      deletedAt: null,
    })
      .select('+passwordHash')
      .populate('roles', 'name permissions')
      .exec();
    const passwordMatches = user ? await bcrypt.compare(password, user.passwordHash) : false;
    if (!user || !passwordMatches) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', loginType === 'client'
        ? 'Client ID, email, or password is incorrect. If you received an older setup email, ask your admin to send new sign-in details.'
        : 'Employee ID or password is incorrect.');
    }
    const profile = await safeUser(user);
    if (profile.role !== loginType) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Those credentials do not match the selected account type.');

    await issueSession(user, response);
    response.json({ ok: true, data: { user: profile } });
  } catch (error) { next(error); }
});

router.post('/forgot-password', async (request, response, next) => {
  try {
    const email = String(request.body?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw new HttpError(400, 'INVALID_EMAIL', 'Enter a valid account email address.');
    }
    if (!mailer) {
      throw new HttpError(503, 'RESET_EMAIL_UNAVAILABLE', 'Password reset email is temporarily unavailable.');
    }
    const user = await User.findOne({ email, isActive: true, deletedAt: null })
      .select('_id email firstName roles').populate('roles', 'name').lean();
    if (user) {
      const token = randomBytes(32).toString('hex');
      const resetUrl = new URL('/reset-password', env.FRONTEND_ORIGIN);
      resetUrl.searchParams.set('token', token);
      await PasswordResetToken.deleteMany({ userId: user._id });
      await PasswordResetToken.create({
        userId: user._id,
        email: user.email,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      });
      try {
        const client = user.roles.some((role) => role.name === 'Client');
        await mailer.sendMail(client ? clientPasswordReset(user, resetUrl) : {
          to: user.email,
          subject: 'Reset your Beltuz password',
          text: `Hello ${user.firstName},\n\nUse this secure link to reset your Beltuz password within 15 minutes:\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
        });
      } catch {
        await PasswordResetToken.deleteMany({ userId: user._id });
        throw new HttpError(503, 'RESET_EMAIL_UNAVAILABLE', 'We could not send the password reset email. Please try again shortly.');
      }
    }
    response.json({ ok: true, data: { message: 'If an active account uses that email, a reset link has been sent.' } });
  } catch (error) { next(error); }
});

router.post('/reset-password', async (request, response, next) => {
  try {
    const token = String(request.body?.token || '').trim();
    const password = String(request.body?.password || '');
    if (!/^[a-f\d]{64}$/i.test(token) || password.length < 12 || password.length > 128) {
      throw new HttpError(400, 'INVALID_RESET_TOKEN', 'This reset link is invalid or expired. Request a new password reset link.');
    }
    const now = new Date();
    const reset = await PasswordResetToken.findOneAndDelete({
      tokenHash: hashToken(token),
      expiresAt: { $gt: now },
    });
    if (!reset) throw new HttpError(400, 'INVALID_RESET_TOKEN', 'This reset link is invalid or expired. Request a new password reset link.');
    const updated = await User.updateOne(
      { _id: reset.userId, isActive: true, deletedAt: null, ...(reset.email && { email: reset.email }) },
      { $set: { passwordHash: await bcrypt.hash(password, 12) }, $unset: { clientInvitePasswordPending: '', employeeInvitePasswordPending: '' } },
    );
    if (!updated.matchedCount) throw new HttpError(400, 'INVALID_RESET_TOKEN', 'This reset link is invalid or expired. Request a new password reset link.');
    await revokePreviousAccess(reset.userId);
    response.json({ ok: true, data: { passwordChanged: true } });
  } catch (error) { next(error); }
});

router.post('/refresh', async (request, response, next) => {
  try {
    const token = request.cookies?.[refreshCookie];
    if (!token) throw new HttpError(401, 'INVALID_SESSION', 'Please sign in again.');
    const claims = jwt.verify(token, env.JWT_REFRESH_SECRET, { issuer: 'beltuz-crm-api', audience: 'beltuz-crm', algorithms: ['HS256'] });
    if (claims.tokenUse !== 'refresh' || typeof claims.sub !== 'string') throw new HttpError(401, 'INVALID_SESSION', 'Please sign in again.');
    const session = await RefreshSession.findOneAndUpdate(
      { userId: claims.sub, tokenHash: hashToken(token), revokedAt: null, expiresAt: { $gt: new Date() } },
      { $set: { revokedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!session) throw new HttpError(401, 'INVALID_SESSION', 'Please sign in again.');
    const user = await User.findOne({ _id: claims.sub, isActive: true, deletedAt: null }).populate('roles', 'name permissions').exec();
    if (!user) throw new HttpError(401, 'INVALID_SESSION', 'Please sign in again.');
    await issueSession(user, response);
    response.json({ ok: true, data: { user: await safeUser(user) } });
  } catch (error) { next(error instanceof HttpError ? error : new HttpError(401, 'INVALID_SESSION', 'Please sign in again.')); }
});

router.get('/me', authenticate, async (request, response, next) => {
  try {
    const user = await User.findById(request.user.id).populate('roles', 'name permissions').exec();
    if (!user) throw new HttpError(401, 'INVALID_SESSION', 'Please sign in again.');
    const profile = await safeUser(user);
    if (profile.role === 'employee') {
      const employeeDetails = await EmployeeDetails.findOne({ userId: user._id }).lean();
      const slipIds = previousSalarySlipIds(employeeDetails);
      if (employeeOnly(user.roles)) {
        profile.pageAccess = await designationPages(employeeDetails ? employeeDetails.details?.designation : user.employeeProfile?.designation);
      }
      profile.name = employeeDetails?.name || profile.name;
      profile.employeeProfile = {
        ...(employeeDetails?.details || user.employeeProfile || {}),
        name: profile.name,
        hasPreviousSalarySlip: slipIds.length > 0,
        previousSalarySlipIds: slipIds,
      };
      response.set('Cache-Control', 'private, no-store');
    }
    response.json({ ok: true, data: { user: profile } });
  } catch (error) { next(error); }
});

router.post('/logout', async (request, response) => {
  const token = request.cookies?.[refreshCookie];
  if (token) await RefreshSession.updateOne({ tokenHash: hashToken(token), revokedAt: null }, { $set: { revokedAt: new Date() } });
  response.clearCookie(accessCookie, cookieOptions);
  response.clearCookie(refreshCookie, { ...cookieOptions, path: '/api/v1/auth' });
  response.json({ ok: true, data: { loggedOut: true } });
});

export default router;
