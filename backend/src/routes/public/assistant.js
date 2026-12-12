import { Router } from 'express';
import { unavailable } from '../../lib/errors.js';
import { send } from '../../lib/http.js';
import { validate } from '../../middleware/validate.js';
import { askBody } from '../../validators/public.js';

/** Questions about the university's programs (SRS Part XV, items 1 and 2). */
export function assistantRoutes({ services, assistant, limits }) {
  const router = Router();

  // POST, so that questions stay out of addresses, which end up in logs.
  router.post('/assistant/ask', limits.assistant, validate({ body: askBody }), async (req, res) => {
    if (!services.hasServiceKey()) throw unavailable('Questions cannot be answered right now. Please try again later.');
    const answer = await assistant.ask(req.valid.body);
    res.set('Cache-Control', 'no-store');
    send(res, answer);
  });

  return router;
}
