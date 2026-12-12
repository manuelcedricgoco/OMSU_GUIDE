import { msg, t } from './i18n.js';

// SRS 10.4. Shown until the site settings load, and if they are ever empty.
const DEFAULT_DISCLAIMER = msg(
  'The academic information presented on OMSU-GUIDE is intended to help prospective and current students explore academic programs and understand curriculum structures. While information is reviewed and maintained by authorized personnel, users should confirm official admission, enrollment, and academic requirements with Occidental Mindoro State University and the appropriate academic department.',
);

/** The disclaimer, in the visitor's language unless staff wrote their own. */
export const disclaimer = (site) => t(site?.disclaimer || DEFAULT_DISCLAIMER);
