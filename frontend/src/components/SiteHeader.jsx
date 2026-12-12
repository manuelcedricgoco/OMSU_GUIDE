import { Menu, Search, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, NavLink } from 'react-router';
import campusSeal from '../assets/mamburao-campus-seal.webp';
import universitySeal from '../assets/omsu-seal.webp';
import { useHeaderHeight, useMediaQuery, useMenu } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { LanguageSwitch } from './LanguageSwitch.jsx';

const MAIN_NAV = [
  { to: '/programs', label: msg('Programs') },
  { to: '/subjects', label: msg('Subjects') },
  { to: '/careers', label: msg('Careers') },
  { to: '/compare', label: msg('Compare') },
  { to: '/interest-check', label: msg('Interest check') },
  { to: '/info', label: msg('Info') },
  { to: '/directory', label: msg('Directory') },
];
// On wide screens there is an Ask button on every page instead.
const PHONE_NAV = [...MAIN_NAV, { to: '/ask', label: msg('Ask a question') }];

/** The university and campus seals. The campus one steps aside on the narrowest phones. */
export function Seals({ className = 'size-9 sm:size-11' }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <img src={universitySeal} alt={t('Seal of Occidental Mindoro State University')} width="224" height="224" className={className} />
      <img
        src={campusSeal}
        alt={t('Seal of the OMSU Mamburao Campus')}
        width="152"
        height="152"
        className={`max-[359px]:hidden ${className}`}
      />
    </span>
  );
}

export function Wordmark({ campus }) {
  return (
    <span className="flex items-center gap-3">
      <Seals />
      <span className="leading-tight whitespace-nowrap">
        <span className="block font-extrabold tracking-wide text-white">OMSU-GUIDE</span>
        {campus && <span className="block text-xs text-sky-200">{campus}</span>}
      </span>
    </span>
  );
}

export function SiteHeader({ site }) {
  const { open, toggle, close } = useMenu();
  const toggleRef = useRef(null);
  const drawerRef = useRef(null);
  const closeRef = useRef(null);
  const wasOpen = useRef(false);
  const headerRef = useRef(null);
  const wide = useMediaQuery('(min-width: 80rem)');
  useHeaderHeight(headerRef);

  // The sidebar is only for narrower screens: turning a tablet or widening the window closes it.
  useEffect(() => {
    if (wide) close();
  }, [wide, close]);

  // On phones the menu is a sidebar: the page behind it stays still, focus moves into it, and back to the menu button after.
  useEffect(() => {
    if (open) {
      closeRef.current?.focus();
      const before = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      wasOpen.current = true;
      return () => {
        document.body.style.overflow = before;
      };
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      const focus = document.activeElement;
      if (!focus || focus === document.body || drawerRef.current?.contains(focus)) toggleRef.current?.focus();
    }
  }, [open]);

  return (
    <header ref={headerRef} className={`on-navy no-print sticky top-0 bg-navy-900 text-white ${open ? 'z-50' : 'z-30'}`}>
      <div className="page flex items-center justify-between gap-4 py-2.5">
        <Link to="/" onClick={close} className="rounded-md py-1" aria-label={t('OMSU-GUIDE home')}>
          <Wordmark campus={site?.campus_name} />
        </Link>
        <nav aria-label={t('Main')} className="hidden xl:block">
          <ul className="flex items-center">
            {MAIN_NAV.map((item) => (
              <li key={item.to}>
                <NavLink to={item.to} className={({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`}>
                  {t(item.label)}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-1">
          <LanguageSwitch className="nav-link max-sm:hidden!" />
          <NavLink to="/search" onClick={close} className="icon-btn" aria-label={t('Search')}>
            <Search size={20} aria-hidden="true" />
          </NavLink>
          <button
            ref={toggleRef}
            type="button"
            className="icon-btn xl:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={toggle}
          >
            {open ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
            <span className="sr-only">{open ? t('Close menu') : t('Open menu')}</span>
          </button>
        </div>
      </div>
      {/* Stays in the page while closed, so it can slide in and out. */}
      <div
        className={`fixed inset-0 bg-navy-950/50 duration-300 motion-reduce:transition-none xl:hidden ${
          open ? 'visible opacity-100 transition-opacity' : 'invisible opacity-0 transition-[opacity,visibility]'
        }`}
        aria-hidden="true"
        onClick={close}
      />
      <nav
        ref={drawerRef}
        id="mobile-menu"
        aria-label={t('Main')}
        aria-hidden={open ? undefined : true}
        inert={!open}
        className={`fixed inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto overscroll-contain rounded-l-2xl bg-navy-900 shadow-2xl duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none xl:hidden ${
          // Shown at once when opening (so it can take focus), hidden only after sliding out.
          open ? 'visible translate-x-0 transition-[translate]' : 'invisible translate-x-full transition-[translate,visibility]'
        }`}
        onKeyDown={(event) => {
          if (event.key === 'Escape') close();
        }}
      >
        <div className="flex justify-end border-b border-white/15 px-3 py-2.5">
          <button ref={closeRef} type="button" className="icon-btn" onClick={close}>
            <X size={22} aria-hidden="true" />
            <span className="sr-only">{t('Close menu')}</span>
          </button>
        </div>
        <ul className="grid gap-1 p-3">
          {PHONE_NAV.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                onClick={close}
                className={({ isActive }) => `nav-link text-lg${isActive ? ' bg-white/10 text-white' : ''}`}
              >
                {t(item.label)}
              </NavLink>
            </li>
          ))}
          <li className="mt-2 border-t border-white/15 pt-3 sm:hidden">
            <LanguageSwitch className="nav-link w-full text-left text-lg" />
          </li>
        </ul>
      </nav>
    </header>
  );
}
