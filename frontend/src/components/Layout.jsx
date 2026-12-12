import { MessageCircleQuestion } from 'lucide-react';
import { useEffect, useRef } from 'react';
import {
  Link,
  Outlet,
  ScrollRestoration,
  isRouteErrorResponse,
  useLocation,
  useMatch,
  useNavigation,
  useRouteError,
} from 'react-router';
import { AskContext } from '../lib/assistant.js';
import { useMenu, useSite } from '../lib/hooks.js';
import { t } from '../lib/i18n.js';
import { useOnline } from '../lib/offline.js';
import { AskPanel } from './Ask.jsx';
import { SiteFooter } from './SiteFooter.jsx';
import { SiteHeader } from './SiteHeader.jsx';

// Pages opened straight from the address bar all share the history key "default";
// keying those by address keeps one page's scroll position from being applied to another.
const scrollKey = (location) => (location.key === 'default' ? `${location.pathname}${location.search}` : location.key);

function SampleBanner() {
  return (
    <div className="no-print bg-caution-bg text-caution">
      <p className="page py-2 text-sm">
        <strong>{t('Sample content.')}</strong>{' '}
        {t('Some programs, subjects and curricula here are examples for demonstration, not official university information.')}{' '}
        <Link to="/about#sample-content" className="font-bold underline">
          {t('What this means')}
        </Link>
      </p>
    </div>
  );
}

function OfflineBanner() {
  return (
    <div className="no-print bg-sky-100 text-navy-900" role="status">
      <p className="page py-2 text-sm">
        <strong>{t('You are offline.')}</strong> {t('Pages you opened before still work, as they were saved on this device.')}{' '}
        <Link to="/saved" className="font-bold underline">
          {t('See saved pages')}
        </Link>
      </p>
    </div>
  );
}

export function Layout() {
  const site = useSite();
  const online = useOnline();
  const navigation = useNavigation();
  const { pathname } = useLocation();
  const program = useMatch('/programs/:code/*')?.params.code ?? null;
  const questions = useMenu();
  const mainRef = useRef(null);
  const visited = useRef(false);

  // After moving to another page, start keyboard and screen reader users at its content.
  useEffect(() => {
    if (!visited.current) {
      visited.current = true;
      return;
    }
    mainRef.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <AskContext value={questions.toggle}>
      <a href="#main" className="skip-link">
        {t('Skip to content')}
      </a>
      {site.data?.has_sample_data && <SampleBanner />}
      <SiteHeader site={site.data} />
      {!online && <OfflineBanner />}
      {navigation.state === 'loading' && <div className="route-progress no-print" aria-hidden="true" />}
      <main id="main" ref={mainRef} tabIndex={-1} className="outline-none">
        <Outlet />
      </main>
      <SiteFooter site={site.data} />
      {pathname !== '/ask' && (
        <button type="button" className="ask-button no-print" aria-haspopup="dialog" onClick={questions.toggle}>
          <MessageCircleQuestion size={22} aria-hidden="true" /> {t('Ask')}
        </button>
      )}
      {questions.open && <AskPanel program={program} onClose={questions.close} />}
      <ScrollRestoration getKey={scrollKey} />
    </AskContext>
  );
}

/** Errors inside a page: the header and footer stay, so visitors can move on. */
export function PageError() {
  const error = useRouteError();
  const online = useOnline();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  if (!online && !notFound) {
    return (
      <div className="page py-16">
        <h1 className="page-title">{t('This page is not saved on this device')}</h1>
        <p className="mt-3 max-w-prose text-lg">
          {t('You are offline, and this page needs the internet the first time it is opened. Connect, then try again, or read a page you opened before.')}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            {t('Try again')}
          </button>
          <Link to="/saved" className="btn btn-quiet">
            {t('See saved pages')}
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div className="page py-16">
      <h1 className="page-title">{notFound ? t('Page not found') : t('This page could not be shown')}</h1>
      <p className="mt-3 max-w-prose text-lg">
        {notFound
          ? t('The page you are looking for does not exist or has moved.')
          : t('Something went wrong while opening this page. Reloading usually fixes it, especially after the site has been updated.')}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        {!notFound && (
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            {t('Reload the page')}
          </button>
        )}
        <Link to="/" className="btn btn-quiet">
          {t('Go to the home page')}
        </Link>
      </div>
    </div>
  );
}

/** Last resort if the layout itself fails. */
export function RootError() {
  return (
    <div className="page py-20">
      <h1 className="page-title">{t('OMSU-GUIDE could not start')}</h1>
      <p className="mt-3 max-w-prose text-lg">{t('Reload the page. If this keeps happening, try again later.')}</p>
      <button type="button" className="btn mt-6" onClick={() => window.location.reload()}>
        {t('Reload the page')}
      </button>
    </div>
  );
}
