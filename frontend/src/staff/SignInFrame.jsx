import { Link } from 'react-router';
import { LanguageSwitch } from '../components/LanguageSwitch.jsx';
import { Wordmark } from '../components/SiteHeader.jsx';
import { t } from '../lib/i18n.js';

/** The page around signing in and choosing a password: no menu, as nobody is signed in yet. */
export function SignInFrame({ title, children }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="on-navy bg-navy-900 text-white">
        <div className="page flex items-center justify-between gap-4 py-3">
          <Link to="/" className="inline-block rounded-md py-1" aria-label={t('OMSU-GUIDE home')}>
            <Wordmark />
          </Link>
          <LanguageSwitch className="nav-link" />
        </div>
      </header>
      <main className="page flex-1 py-12">
        <div className="max-w-md">
          <h1 className="page-title">{title}</h1>
          {children}
        </div>
      </main>
    </div>
  );
}
