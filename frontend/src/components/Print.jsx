import { disclaimer } from '../lib/disclaimer.js';
import { formatDate } from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { Seals } from './SiteHeader.jsx';

/** The top of a printout: both seals, the university, and what the pages are. */
export function PrintHeader({ site, title, lines = [], className = '' }) {
  const university = site?.university_name || t('Occidental Mindoro State University');
  return (
    <header className={`print-header ${className}`}>
      <div className="flex items-center gap-4">
        <Seals className="size-14" />
        <div className="leading-snug">
          <p className="font-extrabold tracking-wide text-navy-900">OMSU-GUIDE</p>
          <p className="text-sm">{site?.campus_name ? `${university}, ${site.campus_name}` : university}</p>
        </div>
      </div>
      {title && <p className="print-title">{title}</p>}
      {lines.filter(Boolean).map((line) => (
        <p key={line} className="text-sm">
          {line}
        </p>
      ))}
    </header>
  );
}

/** The end of a printout: the disclaimer of SRS 10.4, and where to find the newest information. */
export function PrintDisclaimer({ site, address, className = '' }) {
  return (
    <footer className={`print-disclaimer ${className}`}>
      <p className="font-bold text-navy-900">{t('Please confirm official requirements')}</p>
      <p className="mt-1 text-sm">{disclaimer(site)}</p>
      {/* On screen a banner says this; it is not printed, so the paper says it here. */}
      {site?.has_sample_data && (
        <p className="mt-1 text-sm">
          <strong>{t('Sample content.')}</strong>{' '}
          {t('Some programs, subjects and curricula here are examples for demonstration, not official university information.')}
        </p>
      )}
      <p className="mt-2 text-sm text-muted">
        {t('Printed from OMSU-GUIDE on {date}. Information can change; see {address} for the newest.', {
          date: formatDate(new Date()),
          address,
        })}
      </p>
    </footer>
  );
}
