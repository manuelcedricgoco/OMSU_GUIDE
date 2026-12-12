import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { send } from './lib/http.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createRateLimiters } from './middleware/rateLimits.js';
import { adminRouter } from './routes/admin/index.js';
import { publicRouter } from './routes/public/index.js';
import { createAssistant } from './services/assistant/index.js';

const NO_AI = { ready: false };

/**
 * Turns the CORS_ORIGINS list into a matcher. Entries are exact origins; a
 * `*` matches one host label, e.g. https://omsu-guide-*.vercel.app for
 * Vercel preview deployments.
 */
export function originMatcher(origins) {
  const patterns = origins.map((origin) =>
    origin.includes('*')
      ? new RegExp(`^${origin.split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[a-z0-9-]+')}$`, 'i')
      : origin.toLowerCase(),
  );
  return (origin) =>
    patterns.some((pattern) => (typeof pattern === 'string' ? pattern === origin.toLowerCase() : pattern.test(origin)));
}

/**
 * Builds the Express application. Configuration, Supabase, the email service
 * and the AI are passed in so tests can supply fakes.
 */
export function createApp({ config, services, mailer, ai = NO_AI, logger, rateLimits }) {
  const app = express();
  const limits = createRateLimiters(rateLimits, config.clientIpHeader);
  const allowedOrigin = originMatcher(config.corsOrigins);
  const assistant = createAssistant({ services, ai, config, logger });

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use(
    pinoHttp({
      logger,
      // Log what was asked for, not who asked: addresses and browsers are
      // personal data (RA 10173), and headers carry access tokens.
      serializers: {
        req: ({ id, method, url }) => ({ id, method, url }),
        res: ({ statusCode }) => ({ statusCode }),
      },
      autoLogging: { ignore: (req) => req.url.startsWith('/api/v1/health') },
      customLogLevel: (_req, res, err) => {
        if (res.statusCode === 503) return 'warn';
        if (err || res.statusCode >= 500) return 'error';
        return res.statusCode >= 400 ? 'warn' : 'info';
      },
    }),
  );
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    }),
  );
  app.use(
    cors({
      origin: (origin, callback) => callback(null, !origin || allowedOrigin(origin)),
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '200kb' }));

  app.get('/', (_req, res) => {
    send(res, { name: 'OMSU-GUIDE API', version: 'v1', health: '/api/v1/health' });
  });
  app.use('/api/v1/admin', adminRouter({ services, assistant, ai, config, limits }));
  app.use('/api/v1', publicRouter({ services, mailer, assistant, config, limits }));

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
