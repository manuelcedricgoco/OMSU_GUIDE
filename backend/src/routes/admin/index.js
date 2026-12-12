import { Router } from 'express';
import { ROLES, allow, createRequireStaff, requirePasswordChanged } from '../../middleware/auth.js';
import { careerRoutes, programRoutes, subjectRoutes } from './academic.js';
import { assessmentRoutes } from './assessment.js';
import { contentRouters } from './content.js';
import { curriculumRoutes } from './curricula.js';
import { documentRoutes } from './documents.js';
import { readingRoutes } from './readings.js';
import { reviewRoutes } from './reviews.js';
import {
  auditRoutes,
  dashboardRoutes,
  feedbackRoutes,
  meRoutes,
  sampleDataRoutes,
  settingsRoutes,
  userRoutes,
} from './staff.js';

/**
 * Staff API (MOD-010). Every route needs a Supabase access token of an active
 * staff account. Role checks happen here and again in the database.
 */
export function adminRouter({ services, assistant, ai, config, limits }) {
  const router = Router();

  router.use(limits.admin);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(createRequireStaff(services));
  // The assistant learns about changes right away.
  router.use((req, res, next) => {
    if (req.method !== 'GET') {
      res.on('finish', () => {
        if (res.statusCode < 400) assistant.refresh();
      });
    }
    next();
  });

  // Allowed while a temporary password is still in use.
  router.use(meRoutes({ ai }));
  router.use(requirePasswordChanged);

  router.use(dashboardRoutes());
  router.use('/programs', programRoutes());
  router.use('/subjects', subjectRoutes());
  router.use('/careers', careerRoutes());
  router.use('/curricula', curriculumRoutes());
  router.use('/reviews', reviewRoutes());
  for (const [path, makeRouter] of Object.entries(contentRouters)) router.use(`/${path}`, makeRouter());
  router.use('/documents', documentRoutes(config));
  router.use('/readings', readingRoutes({ ai, config }));
  router.use('/assessment', assessmentRoutes());
  router.use('/feedback', allow(ROLES.CONTENT_ADMIN, ROLES.SYSTEM_ADMIN), feedbackRoutes());
  router.use('/users', userRoutes());
  router.use('/audit-logs', allow(ROLES.CONTENT_ADMIN, ROLES.SYSTEM_ADMIN), auditRoutes());
  router.use('/settings', settingsRoutes());
  router.use('/sample-data', sampleDataRoutes());

  return router;
}
