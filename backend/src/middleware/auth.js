import { createHash } from 'node:crypto';
import { AppError, forbidden, fromDbError, unauthenticated, unavailable } from '../lib/errors.js';

const TOKEN_CACHE_MS = 60_000;
const TOKEN_CACHE_MAX = 500;

export const ROLES = Object.freeze({
  DEPARTMENT_REP: 'department_rep',
  CONTENT_ADMIN: 'content_admin',
  SYSTEM_ADMIN: 'system_admin',
});

/**
 * Authenticates staff requests: validates the Supabase access token, loads the
 * staff profile and rejects inactive accounts or accounts without a role.
 * Sets req.staff (profile) and req.db (service client that records req.staff
 * as the actor in the audit trail).
 */
export function createRequireStaff(services) {
  const tokenCache = new Map();

  async function userIdForToken(token) {
    const key = createHash('sha256').update(token).digest('hex');
    const cached = tokenCache.get(key);
    if (cached && cached.expires > Date.now()) return cached.userId;

    const user = await services.verifyAccessToken(token);
    if (!user) {
      tokenCache.delete(key);
      return null;
    }
    tokenCache.set(key, { userId: user.id, expires: Date.now() + TOKEN_CACHE_MS });
    if (tokenCache.size > TOKEN_CACHE_MAX) tokenCache.delete(tokenCache.keys().next().value);
    return user.id;
  }

  return async function requireStaff(req, _res, next) {
    const match = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') ?? '');
    if (!match) throw unauthenticated();
    if (!services.hasServiceKey()) {
      throw unavailable('Staff features are not set up on this server yet. Add SUPABASE_SECRET_KEY to the API configuration.');
    }

    const userId = await userIdForToken(match[1]);
    if (!userId) throw unauthenticated('Your session has ended. Please sign in again.');

    const db = services.serviceAs(userId);
    const { data: profile, error } = await db
      .from('profiles')
      .select('id, full_name, email, role, department_id, is_active, must_change_password, department:departments!department_id(id, code, name)')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw fromDbError(error);
    if (!profile || !profile.is_active || !profile.role) {
      throw new AppError(
        403,
        'ACCOUNT_INACTIVE',
        'This account does not have staff access. Ask the system administrator to activate it.',
      );
    }

    req.staff = profile;
    req.db = db;
    next();
  };
}

/** Blocks everything except the password change while a temporary password is in use. */
export function requirePasswordChanged(req, _res, next) {
  if (req.staff?.must_change_password) {
    throw new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Set a new password before continuing.');
  }
  next();
}

/** Allows only the listed roles. */
export function allow(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.staff?.role)) throw forbidden();
    next();
  };
}

export const isRep = (staff) => staff.role === ROLES.DEPARTMENT_REP;
export const isContentAdmin = (staff) => staff.role === ROLES.CONTENT_ADMIN;

/** Department representatives may only manage their own department's records. */
export function assertDepartmentAccess(staff, departmentId) {
  if (isRep(staff) && staff.department_id !== departmentId) {
    throw forbidden('You can only manage records that belong to your department.');
  }
}

/** Academic content is managed by department representatives and content administrators (SRS 7.4). */
export function assertContentEditor(staff) {
  if (staff.role !== ROLES.DEPARTMENT_REP && staff.role !== ROLES.CONTENT_ADMIN) {
    throw forbidden('System administrators manage accounts and settings, not academic content.');
  }
}
