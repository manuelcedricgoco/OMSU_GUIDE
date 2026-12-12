import { isIP } from 'node:net';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

const MINUTE = 60_000;

/**
 * The visitor's address as the host reports it, if this host is known to
 * (CLIENT_IP_HEADER). Otherwise null: elsewhere, a visitor could make the
 * header up.
 */
export function reportedAddress(req, header) {
  const address = header ? req.get(header) : undefined;
  return address && isIP(address) ? address : null;
}

function limiter(windowMs, limit, message, clientIpHeader) {
  return rateLimit({
    windowMs,
    limit,
    keyGenerator: (req) => ipKeyGenerator(reportedAddress(req, clientIpHeader) ?? req.ip ?? 'unknown'),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res, _next, options) => {
      res.status(options.statusCode).json({
        error: { code: 'RATE_LIMITED', message },
      });
    },
  });
}

/**
 * Request limits (NFR: protect the free-tier API and the feedback inbox from
 * abuse). They are counted per internet address, and everyone on the campus
 * network or in a computer lab can share one, so they are sized for a few full
 * classes at once, not for one person.
 */
export function createRateLimiters(overrides = {}, clientIpHeader) {
  const limit = (name, windowMs, fallback, message) => limiter(windowMs, overrides[name] ?? fallback, message, clientIpHeader);
  return {
    api: limit('api', 15 * MINUTE, 9000, 'Too many requests. Please wait a few minutes and try again.'),
    search: limit('search', MINUTE, 300, 'Too many searches at once. Please wait a moment.'),
    assessment: limit('assessment', 15 * MINUTE, 600, 'Too many interest checks at once. Please wait a few minutes.'),
    assistant: limit('assistant', 15 * MINUTE, 300, 'Too many questions at once. Please wait a few minutes.'),
    feedback: limit('feedback', 15 * MINUTE, 20, 'Thank you. Many reports were sent from here already. Please try again later.'),
    password: limit('password', 15 * MINUTE, 20, 'Too many tries. Please wait a few minutes and try again.'),
    admin: limit('admin', 15 * MINUTE, 3000, 'Too many requests. Please wait a few minutes and try again.'),
  };
}
