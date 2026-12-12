import { Router } from 'express';
import { unavailable } from '../../lib/errors.js';
import { send } from '../../lib/http.js';
import { validate } from '../../middleware/validate.js';
import { createPasswordReset } from '../../services/passwordReset.js';
import { forgotBody, resetBody } from '../../validators/public.js';

/** "Forgot password" for staff. Nobody is signed in here. */
export function passwordRoutes({ services, mailer, config, limits }) {
  const router = Router();
  const passwords = createPasswordReset({ services, mailer, config });

  router.use('/password', limits.password, (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/password/forgot', validate({ body: forgotBody }), (req, res) => {
    if (!passwords.ready()) {
      throw unavailable('Password emails are not set up yet. Ask the system administrator to set a temporary password for you.');
    }
    // Everyone gets this same answer, right away, so that nobody can find out
    // which addresses have staff accounts.
    send(res, { received: true }, undefined, 202);
    passwords.sendLink(req.valid.body).catch((error) => {
      req.log.error({ err: error }, 'A password email could not be sent.');
    });
  });

  router.post('/password/reset', validate({ body: resetBody }), async (req, res) => {
    if (!services.hasServiceKey()) throw unavailable('Passwords cannot be changed right now. Please try again later.');
    await passwords.choosePassword(req.valid.body);
    send(res, { changed: true });
  });

  return router;
}
