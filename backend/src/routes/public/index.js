import { Router } from 'express';
import { send } from '../../lib/http.js';
import { reportedAddress } from '../../middleware/rateLimits.js';
import { assistantRoutes } from './assistant.js';
import { catalogRoutes } from './catalog.js';
import { passwordRoutes } from './password.js';
import { siteRoutes } from './site.js';

/**
 * Public API (no sign-in). Reads use the publishable key, so the database's
 * Row Level Security decides what is visible: only published records.
 */
export function publicRouter({ services, mailer, assistant, config, limits }) {
  const router = Router();
  const db = services.publicDb;

  router.get('/health', (req, res) => {
    res.set('Cache-Control', 'no-store');
    send(res, {
      status: 'ok',
      time: new Date().toISOString(),
      uptime_seconds: Math.round(process.uptime()),
      staff_features: services.hasServiceKey(),
      // How request limits tell visitors apart. On Render this should name the
      // header; "connection" would mean everyone shares one limit.
      visitor_address: reportedAddress(req, config.clientIpHeader) ? config.clientIpHeader : 'connection',
    });
  });

  router.use(limits.api);

  // Published information changes rarely; a short cache keeps the free tier responsive.
  router.use((req, res, next) => {
    if (req.method === 'GET') res.set('Cache-Control', 'public, max-age=30');
    next();
  });

  router.use(catalogRoutes(db));
  router.use(siteRoutes({ db, services, assistant, config, limits }));
  router.use(assistantRoutes({ services, assistant, limits }));
  router.use(passwordRoutes({ services, mailer, config, limits }));
  return router;
}
