import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/user.model.js';
import { Role } from '../models/role.model.js';
import { employeeAccess, permits } from '../services/page-access.service.js';
import { HttpError } from '../utils/http-error.js';

export async function authenticate(request, _response, next) {
  try {
    const token = request.cookies?.beltuzAccessToken || request.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) throw new HttpError(401, 'AUTH_REQUIRED', 'Please sign in to continue.');
    const claims = jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: 'beltuz-crm-api', audience: 'beltuz-crm', algorithms: ['HS256'] });
    if (typeof claims !== 'object' || typeof claims.sub !== 'string') {
      throw new HttpError(401, 'INVALID_SESSION', 'Your session is invalid. Please sign in again.');
    }
    const user = await User.findOne({ _id: claims.sub, isActive: true, deletedAt: null })
      .select('_id email roles employeeProfile.designation')
      .lean();
    if (!user) throw new HttpError(401, 'INVALID_SESSION', 'Your session is invalid. Please sign in again.');
    request.user = { id: String(user._id), email: user.email, roleIds: user.roles.map(String), designation: user.employeeProfile?.designation };
    next();
  } catch (error) {
    next(error instanceof HttpError ? error : new HttpError(401, 'INVALID_SESSION', 'Your session is invalid. Please sign in again.'));
  }
}

export function requirePermission(permissionCode, { roleName, page } = {}) {
  return async function permissionGuard(request, _response, next) {
    try {
      if (!request.user) throw new HttpError(401, 'AUTH_REQUIRED', 'Please sign in to continue.');
      const match = await Role.exists({
        _id: { $in: request.user.roleIds },
        permissions: permissionCode,
        ...(roleName && { name: roleName }),
      });
      if (!match && page) {
        const { pages } = await employeeAccess(request.user);
        if (permits(pages, page, request.method)) {
          request.delegatedPage = page;
          return next();
        }
      }
      if (!match) throw new HttpError(403, 'FORBIDDEN', 'You do not have permission to perform this action.');
      next();
    } catch (error) {
      next(error);
    }
  };
}
