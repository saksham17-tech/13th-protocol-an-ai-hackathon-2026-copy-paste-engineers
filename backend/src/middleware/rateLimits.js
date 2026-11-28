/**
 * Named rate limiters for specific endpoints.
 * Does not alter the global /api/ limiter in server.js.
 */
import rateLimit from 'express-rate-limit';

/** 20 image analyses per hour per user (keyed by user id when authenticated). */
export const foodAnalyzeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const uid = req.user?.sub || req.user?.id || req.ip || 'anon';
    return `food-analyze:${uid}`;
  },
  message: { error: 'Food image analysis rate limit reached (20 per hour). Try again later.' }
});
