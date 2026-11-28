import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { db } from '../db.js';

const PLACEHOLDER_SECRETS = new Set([
  'replace-with-a-long-random-secret-before-deployment',
  'local-dev-secret-change-me-32chars-min!!',
  'local-development-secret-not-for-production-0123456789',
  'change-me',
  'secret',
  'your-secret-here'
]);

const isDev =
  process.env.NODE_ENV === 'development' ||
  process.env.NODE_ENV === 'test' ||
  !process.env.NODE_ENV;

function resolveJwtSecret() {
  const raw = (process.env.JWT_SECRET || '').trim();
  if (isDev) {
    if (raw && raw.length >= 32 && !PLACEHOLDER_SECRETS.has(raw)) {
      return raw;
    }
    const generated = crypto.randomBytes(48).toString('hex');
    console.warn(
      '[auth] JWT_SECRET missing, too short, or placeholder in development — using a random per-process secret. Sessions will not survive restarts.'
    );
    return generated;
  }
  if (!raw || raw.length < 32 || PLACEHOLDER_SECRETS.has(raw)) {
    throw new Error(
      'JWT_SECRET must be set to a unique value of at least 32 characters in non-development environments (not a placeholder from .env.example).'
    );
  }
  return raw;
}

export const secret = resolveJwtSecret();

export function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) {
    return res.status(401).json({ error: 'Session expired. Refresh the page to start a new guest session.' });
  }
  try {
    const payload = jwt.verify(token, secret);
    if (payload.jti) {
      const revoked = db.prepare('SELECT 1 FROM revoked_tokens WHERE jti = ?').get(payload.jti);
      if (revoked) return res.status(401).json({ error: 'Session has been revoked.' });
    }
    req.user = payload;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session.' });
  }
}

export const authOnly = auth;

/**
 * Require one of the given roles. Role is read from the database by user id (req.user.sub),
 * never from the JWT payload.
 */
export function requireRole(...roles) {
  const allowed = roles.map((r) => String(r).toLowerCase());
  return function requireRoleMiddleware(req, res, next) {
    if (!req.user?.sub) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    let row;
    try {
      row = db.prepare('SELECT role FROM users WHERE id = ?').get(req.user.sub);
    } catch {
      return res.status(403).json({ error: 'Insufficient permissions.' });
    }
    const role = String(row?.role || 'user').toLowerCase();
    if (!allowed.includes(role)) {
      return res.status(403).json({ error: 'Insufficient permissions.' });
    }
    req.userRole = role;
    next();
  };
}

/** Attach req.user when a valid token is present; otherwise continue as guest. */
export function optionalAuth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) {
    req.user = null;
    return next();
  }
  try {
    const payload = jwt.verify(token, secret);
    if (payload.jti) {
      const revoked = db.prepare('SELECT 1 FROM revoked_tokens WHERE jti = ?').get(payload.jti);
      if (revoked) {
        req.user = null;
        return next();
      }
    }
    req.user = payload;
    next();
  } catch {
    req.user = null;
    next();
  }
}
