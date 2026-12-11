import rateLimit from 'express-rate-limit';

// Counted per IP address and kept in memory, so counts reset when the server restarts.

/** 10 failed logins per 15 minutes. Successful logins don't count. */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  message: { error: 'Too many failed logins. Try again in 15 minutes.' },
});

/** 20 signup attempts per hour, enough for a team sharing one connection. */
export const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  message: { error: 'Too many signups from this connection. Try again in an hour.' },
});
