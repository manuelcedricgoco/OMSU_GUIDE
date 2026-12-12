import {
  BookOpen,
  Briefcase,
  Building2,
  CircleHelp,
  ClipboardCheck,
  ExternalLink,
  FileText,
  FlaskConical,
  GraduationCap,
  History,
  Inbox,
  Landmark,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  LogOut,
  Megaphone,
  Menu,
  ScrollText,
  Settings,
  Sparkles,
  Users,
  WholeWord,
  X,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, NavLink, Navigate, Outlet, ScrollRestoration, useLocation, useNavigation } from 'react-router';
import { Notice } from '../components/Bits.jsx';
import { LanguageSwitch } from '../components/LanguageSwitch.jsx';
import { Wordmark } from '../components/SiteHeader.jsx';
import { EmptyState, ErrorState, Loading } from '../components/States.jsx';
import { useConfirm } from '../lib/confirm.js';
import { useHeaderHeight, useMediaQuery, useMenu, useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { ROLE_LABELS } from './labels.js';
import { useMe, useSession, useStaff } from './session.js';
import { supabase } from './supabase.js';

/** Signs out in this browser only; the sign-in page follows by itself. */
export function SignOutButton({ className = 'btn btn-quiet btn-sm', children = t('Sign out') }) {
  const confirm = useConfirm();

  async function signOut() {
    const sure = await confirm({
      title: t('Sign out?'),
      message: t('Anything you typed and did not save is lost.'),
      confirmLabel: t('Sign out'),
    });
    if (sure) await supabase().auth.signOut({ scope: 'local' });
  }

  return (
    <button type="button" className={className} onClick={signOut}>
      {children}
    </button>
  );
}

const NAV = [
  {
    items: [
      { to: '/staff', end: true, label: msg('Overview'), icon: LayoutDashboard },
      { to: '/staff/guide', label: msg('Staff guide'), icon: LifeBuoy },
    ],
  },
  {
    heading: msg('Academic content'),
    items: [
      { to: '/staff/programs', label: msg('Programs'), icon: GraduationCap, needs: 'edit_academic_content' },
      { to: '/staff/curricula', label: msg('Curricula'), icon: ScrollText, needs: 'edit_academic_content' },
      { to: '/staff/subjects', label: msg('Subjects'), icon: BookOpen, needs: 'edit_academic_content' },
      { to: '/staff/careers', label: msg('Careers'), icon: Briefcase, needs: 'edit_academic_content' },
      { to: '/staff/documents', label: msg('Documents'), icon: FileText, needs: 'edit_academic_content', count: 'pending_documents', countFor: 'verify_documents' },
      { to: '/staff/reviews', label: msg('Submissions'), icon: ClipboardCheck, needs: 'edit_academic_content', count: 'pending_submissions', countFor: 'review_submissions' },
    ],
  },
  {
    heading: msg('Public information'),
    items: [
      { to: '/staff/content/announcements', label: msg('Announcements'), icon: Megaphone, needs: 'manage_site_content' },
      { to: '/staff/content/questions', label: msg('Common questions'), icon: CircleHelp, needs: 'manage_site_content' },
      { to: '/staff/content/glossary', label: msg('Glossary'), icon: WholeWord, needs: 'manage_site_content' },
      { to: '/staff/content/offices', label: msg('Campus directory'), icon: Building2, needs: 'manage_site_content' },
      { to: '/staff/content/links', label: msg('Links'), icon: Link2, needs: 'manage_site_content' },
      { to: '/staff/content/departments', label: msg('Departments'), icon: Landmark, needs: 'manage_departments' },
      { to: '/staff/interest-check', label: msg('Interest check'), icon: Sparkles, needs: 'manage_site_content' },
      { to: '/staff/reports', label: msg('Visitor reports'), icon: Inbox, needs: 'triage_feedback', count: 'pending_feedback', countFor: 'triage_feedback' },
    ],
  },
  {
    heading: msg('Administration'),
    items: [
      { to: '/staff/accounts', label: msg('Staff accounts'), icon: Users, needs: 'manage_users' },
      { to: '/staff/settings', label: msg('Site settings'), icon: Settings, needs: 'manage_settings' },
      { to: '/staff/sample-data', label: msg('Sample content'), icon: FlaskConical, needs: 'review_submissions' },
      { to: '/staff/audit-log', label: msg('Audit log'), icon: History, needs: 'view_audit_log' },
    ],
  },
];

function NavList({ me, counts, onNavigate }) {
  return NAV.map((group, position) => {
    const items = group.items.filter((item) => !item.needs || me.permissions[item.needs]);
    if (items.length === 0) return null;
    return (
      <div key={group.heading ?? position} className="mb-5">
        {group.heading && <p className="px-3 pb-1.5 text-sm font-bold text-muted">{t(group.heading)}</p>}
        <ul className="space-y-0.5">
          {items.map((item) => {
            const count = item.count && me.permissions[item.countFor] ? counts?.[item.count] : 0;
            return (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end} onClick={onNavigate} className={({ isActive }) => `staff-nav-link${isActive ? ' staff-nav-link-active' : ''}`}>
                  <item.icon size={18} aria-hidden="true" className="shrink-0" />
                  <span className="min-w-0 flex-1">{t(item.label)}</span>{' '}
                  {count > 0 && (
                    <span className="count">
                      {count} <span className="sr-only">{t('waiting')}</span>
                    </span>
                  )}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </div>
    );
  });
}

/** Confirms what happened on the page someone just came from, such as "Draft deleted." */
function Flash() {
  const { state } = useLocation();
  if (!state?.message) return null;
  return (
    <Notice tone="ok" className="mb-6">
      <p role="status">{state.message}</p>
    </Notice>
  );
}

const GUARDED = NAV.flatMap((group) => group.items).filter((item) => item.needs);

/** The menu hides pages a role cannot use; this covers opening their address directly. */
function canOpen(me, pathname) {
  const page = GUARDED.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`));
  return !page || Boolean(me.permissions[page.needs]);
}

function NotAllowed() {
  useTitle(t('Page not available'));
  return (
    <EmptyState
      title={t('Your account cannot open this page')}
      action={
        <Link to="/staff" className="btn btn-quiet">
          {t('Go to the overview')}
        </Link>
      }
    >
      <p>{t('It belongs to another role. Ask the system administrator if you need access.')}</p>
    </EmptyState>
  );
}

function Frame({ me }) {
  const menu = useMenu();
  const navigation = useNavigation();
  const { pathname } = useLocation();
  const dashboard = useStaff('/dashboard');
  const mainRef = useRef(null);
  const visited = useRef(false);
  const headerRef = useRef(null);
  const toggleRef = useRef(null);
  const menuRef = useRef(null);
  const closeRef = useRef(null);
  const wasOpen = useRef(false);
  const wide = useMediaQuery('(min-width: 64rem)');
  const drawer = !wide; // On narrower screens the menu is a sidebar that slides in.
  useHeaderHeight(headerRef);

  const closeMenu = menu.close;
  useEffect(() => {
    if (wide) closeMenu();
  }, [wide, closeMenu]);

  // While the sidebar is open the page behind it stays still; focus moves into it, and back to the menu button after.
  useEffect(() => {
    if (menu.open) {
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
      if (!focus || focus === document.body || menuRef.current?.contains(focus)) toggleRef.current?.focus();
    }
    return undefined;
  }, [menu.open]);

  useEffect(() => {
    if (!visited.current) {
      visited.current = true;
      return;
    }
    mainRef.current?.focus({ preventScroll: true });
  }, [pathname]);

  const nav = <NavList me={me} counts={dashboard.data?.counts} onNavigate={menu.close} />;

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="skip-link">
        {t('Skip to content')}
      </a>
      <header ref={headerRef} className="on-navy no-print sticky top-0 z-30 bg-navy-900 text-white">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-2.5 sm:px-8">
          <Link to="/staff" className="flex items-center gap-3 rounded-md py-1">
            <Wordmark />
            <span className="border-l border-white/25 pl-3 font-semibold text-sky-100">{t('Staff portal')}</span>
          </Link>
          <div className="flex items-center gap-1 text-sm">
            <LanguageSwitch className="nav-link max-sm:hidden!" />
            <a href="/" target="_blank" rel="noopener" className="nav-link hidden items-center gap-1.5 sm:inline-flex">
              {t('View site')} <ExternalLink size={15} aria-hidden="true" />
              <span className="sr-only">{t('(opens in a new tab)')}</span>
            </a>
            <Link to="/staff/account" className="nav-link hidden sm:block">
              {me.full_name || me.email}
            </Link>
            <SignOutButton className="nav-link hidden cursor-pointer items-center gap-1.5 sm:inline-flex">
              <LogOut size={16} aria-hidden="true" /> {t('Sign out')}
            </SignOutButton>
            <button
              ref={toggleRef}
              type="button"
              className="icon-btn lg:hidden"
              aria-expanded={menu.open}
              aria-controls="staff-menu"
              onClick={menu.toggle}
            >
              {menu.open ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
              <span className="sr-only">{menu.open ? t('Close menu') : t('Open menu')}</span>
            </button>
          </div>
        </div>
      </header>
      {navigation.state === 'loading' && <div className="route-progress no-print" aria-hidden="true" />}
      <div className="flex flex-1 flex-col lg:flex-row">
        <div
          className={`no-print fixed inset-0 z-40 bg-navy-950/50 duration-300 motion-reduce:transition-none lg:hidden ${
            menu.open ? 'visible opacity-100 transition-opacity' : 'invisible opacity-0 transition-[opacity,visibility]'
          }`}
          aria-hidden="true"
          onClick={menu.close}
        />
        <nav
          ref={menuRef}
          id="staff-menu"
          aria-label={t('Staff')}
          aria-hidden={drawer && !menu.open ? true : undefined}
          inert={drawer && !menu.open}
          className={`no-print fixed inset-y-0 right-0 z-50 w-72 max-w-[85vw] shrink-0 overflow-y-auto overscroll-contain rounded-l-2xl bg-white shadow-2xl duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none lg:visible lg:static lg:z-auto lg:w-64 lg:max-w-none lg:translate-x-0 lg:overflow-visible lg:rounded-none lg:border-r lg:border-rule lg:shadow-none lg:transition-none ${
            // Shown at once when opening (so it can take focus), hidden only after sliding out.
            menu.open ? 'visible translate-x-0 transition-[translate]' : 'invisible translate-x-full transition-[translate,visibility]'
          }`}
          onKeyDown={(event) => {
            if (event.key === 'Escape') menu.close();
          }}
        >
          {/* Long pages, such as a curriculum, keep the menu in view. */}
          <div className="px-3 py-4 [scrollbar-width:thin] lg:sticky lg:top-[var(--header-height,0px)] lg:max-h-[calc(100dvh-var(--header-height,0px))] lg:overflow-y-auto">
            <div className="mb-3 flex justify-end lg:hidden">
              <button ref={closeRef} type="button" className="icon-btn text-navy-900 hover:bg-sky-50!" onClick={menu.close}>
                <X size={22} aria-hidden="true" />
                <span className="sr-only">{t('Close menu')}</span>
              </button>
            </div>
            {nav}
            <div className="border-t border-rule px-3 pt-4 text-sm">
              <p className="font-bold text-navy-900">{me.full_name || me.email}</p>
              <p className="text-muted">
                {t(ROLE_LABELS[me.role])}
                {me.department ? `, ${me.department.code}` : ''}
              </p>
              <div className="mt-3 flex flex-wrap gap-2 lg:hidden">
                <Link to="/staff/account" className="btn btn-quiet btn-sm" onClick={menu.close}>
                  {t('Your account')}
                </Link>
                <a href="/" target="_blank" rel="noopener" className="btn btn-quiet btn-sm sm:hidden">
                  {t('View site')} <span className="sr-only">{t('(opens in a new tab)')}</span>
                </a>
                <SignOutButton />
                <LanguageSwitch className="btn btn-quiet btn-sm sm:hidden" />
              </div>
            </div>
          </div>
        </nav>
        <main id="main" ref={mainRef} tabIndex={-1} className="min-w-0 flex-1 px-5 pb-16 pt-8 outline-none sm:px-8">
          <div className="max-w-6xl">
            <Flash />
            {canOpen(me, pathname) ? <Outlet /> : <NotAllowed />}
          </div>
        </main>
      </div>
      <ScrollRestoration getKey={(location) => (location.key === 'default' ? location.pathname + location.search : location.key)} />
    </div>
  );
}

function NoAccess({ error, onRetry }) {
  const inactive = error.code === 'ACCOUNT_INACTIVE';
  return (
    <div className="page py-12">
      <ErrorState error={error} onRetry={onRetry} title={inactive ? t('This account has no staff access') : undefined}>
        <div className="mt-4">
          <SignOutButton />
        </div>
      </ErrorState>
    </div>
  );
}

/** The staff portal: only shown to signed-in staff with an active account. */
export default function Shell() {
  const session = useSession();
  const { pathname, search } = useLocation();
  const me = useMe();

  if (session === undefined) return <Loading label={t('Checking your sign-in')} className="page" />;
  if (!session) {
    const next = pathname === '/staff' ? '' : `?next=${encodeURIComponent(pathname + search)}`;
    return <Navigate to={`/staff/sign-in${next}`} replace />;
  }
  if (me.isPending) return <Loading label={t('Opening the staff portal')} className="page" />;
  // A refresh that fails keeps the page open so nothing typed into it is lost, unless access itself was taken away.
  if (me.isError && (!me.data || me.error.status === 403)) return <NoAccess error={me.error} onRetry={me.refetch} />;
  if (me.data.must_change_password) return <Navigate to="/staff/set-password" replace />;
  return <Frame me={me.data} />;
}
