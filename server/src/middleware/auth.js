import { SESSION_COOKIE } from '../config.js';
import { userForToken } from '../services/authService.js';
import { unauthorized, forbidden } from '../core/errors.js';
import { hasPermission } from '../core/permissions.js';
import { warmSettings } from '../core/settings.js';

export async function loadUser(req, res, next) {
  try {
    await warmSettings();
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) {
      const user = await userForToken(token);
      if (user) req.user = user;
      else res.clearCookie(SESSION_COOKIE, { path: '/' });
    }
  } catch (error) {
    next(error);
    return;
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    next(unauthorized());
    return;
  }
  next();
}

export function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.user) return next(unauthorized());
    if (!hasPermission(req.user, permission)) {
      return next(forbidden(`You do not have permission to perform this action (${permission}).`));
    }
    next();
  };
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(forbidden('Your role does not allow this action.'));
    }
    next();
  };
}

/**
 * Same-site cookies plus an explicit request header provide CSRF protection for
 * state-changing requests without requiring a network service.
 */
export function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') !== 'ledger-book') {
    return next(forbidden('Missing request verification header.'));
  }
  next();
}
