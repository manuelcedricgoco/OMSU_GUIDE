import { Link } from 'react-router';
import { disclaimer } from '../lib/disclaimer.js';
import { t } from '../lib/i18n.js';
import { Wordmark } from './SiteHeader.jsx';

export function SiteFooter({ site }) {
  const contacts = [
    site?.address && { label: t('Address'), value: site.address },
    site?.contact_email && {
      label: t('Email'),
      value: (
        <a className="link" href={`mailto:${site.contact_email}`}>
          {site.contact_email}
        </a>
      ),
    },
    site?.contact_number && {
      label: t('Phone'),
      value: (
        <a className="link" href={`tel:${site.contact_number.replace(/[^\d+]/g, '')}`}>
          {site.contact_number}
        </a>
      ),
    },
    site?.website_url && {
      label: t('University website'),
      value: (
        <a className="link" href={site.website_url} rel="noopener noreferrer" target="_blank">
          {site.website_url.replace(/^https?:\/\//, '').replace(/\/$/, '')}
        </a>
      ),
    },
    site?.facebook_url && {
      label: 'Facebook',
      value: (
        <a className="link" href={site.facebook_url} rel="noopener noreferrer" target="_blank">
          {t('Official page')}
        </a>
      ),
    },
  ].filter(Boolean);

  return (
    <footer className="on-navy no-print mt-24 bg-navy-950 text-sky-100">
      {/* Room at the bottom for the Ask button. */}
      <div className="page grid gap-12 pt-12 pb-24 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div>
          <Wordmark campus={site?.campus_name} />
          <p className="mt-3 text-sm">{site?.university_name || t('Occidental Mindoro State University')}</p>
          <h2 className="mt-8 font-sans text-base font-bold text-white">{t('Please confirm official requirements')}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed">{disclaimer(site)}</p>
        </div>
        <div className="grid gap-10 sm:grid-cols-2">
          <nav aria-label={t('Footer')}>
            <h2 className="font-sans text-base font-bold text-white">{t('About this guide')}</h2>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link className="link" to="/ask">
                  {t('Ask a question')}
                </Link>
              </li>
              <li>
                <Link className="link" to="/guide">
                  {t('Make a program guide')}
                </Link>
              </li>
              <li>
                <Link className="link" to="/saved">
                  {t('Saved on this device')}
                </Link>
              </li>
              <li>
                <Link className="link" to="/about">
                  {t('How information is checked')}
                </Link>
              </li>
              <li>
                <Link className="link" to="/about#privacy">
                  {t('Privacy')}
                </Link>
              </li>
              <li>
                <Link className="link" to="/feedback">
                  {t('Report a mistake')}
                </Link>
              </li>
              <li>
                <Link className="link" to="/info#glossary">
                  {t('Glossary of terms')}
                </Link>
              </li>
              <li>
                <Link className="link" to="/staff">
                  {t('Staff sign-in')}
                </Link>
              </li>
            </ul>
          </nav>
          {contacts.length > 0 && (
            <div>
              <h2 className="font-sans text-base font-bold text-white">{t('Contact the campus')}</h2>
              <dl className="mt-3 space-y-3 text-sm">
                {contacts.map((item) => (
                  <div key={item.label}>
                    <dt className="text-sky-200">{item.label}</dt>
                    <dd className="text-white">{item.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      </div>
    </footer>
  );
}
