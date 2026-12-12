import { createBrowserRouter } from 'react-router';
import * as frame from './components/Layout.jsx';
import { Root } from './components/Root.jsx';
import { PageLoading } from './components/States.jsx';
import { needWords, translated } from './lib/i18n.js';
import Home from './pages/Home.jsx';
import NotFound from './pages/NotFound.jsx';

const Layout = translated(frame.Layout);
const PageError = translated(frame.PageError);
const RootError = translated(frame.RootError);
const NotFoundPage = translated(NotFound);

// Each page is its own download, so visitors on mobile data only load what they open.
const page =
  (load, name = 'default') =>
  async () => ({ Component: translated((await load())[name]) });

/** The staff portal's first page also brings the staff words in Tagalog. */
const staffPage =
  (load, name = 'default') =>
  async () => {
    const [module] = await Promise.all([load(), needWords('staff')]);
    return { Component: translated(module[name]) };
  };

/** A staff page that takes fixed props, such as which kind of record it edits. */
const recordPage = (load, name, kind) => async () => {
  const Page = translated((await load())[name]);
  return { element: <Page key={kind} kind={kind} /> };
};

const recordList = (kind) => recordPage(() => import('./staff/RecordList.jsx'), 'RecordList', kind);
const recordEditor = (kind) => recordPage(() => import('./staff/RecordEditor.jsx'), 'RecordEditor', kind);

const publicRoutes = {
  path: '/',
  Component: Layout,
  ErrorBoundary: RootError,
  HydrateFallback: PageLoading,
  children: [
    {
      ErrorBoundary: PageError,
      children: [
        { index: true, Component: translated(Home) },
        { path: 'programs', lazy: page(() => import('./pages/Programs.jsx')) },
        { path: 'programs/:code', lazy: page(() => import('./pages/Program.jsx')) },
        { path: 'programs/:code/curriculum', lazy: page(() => import('./pages/Curriculum.jsx')) },
        { path: 'subjects', lazy: page(() => import('./pages/Subjects.jsx')) },
        { path: 'subjects/:id', lazy: page(() => import('./pages/Subject.jsx')) },
        { path: 'compare', lazy: page(() => import('./pages/Compare.jsx')) },
        { path: 'interest-check', lazy: page(() => import('./pages/InterestCheck.jsx')) },
        { path: 'careers', lazy: page(() => import('./pages/Careers.jsx')) },
        { path: 'departments/:code', lazy: page(() => import('./pages/Department.jsx')) },
        { path: 'directory', lazy: page(() => import('./pages/Directory.jsx')) },
        { path: 'info', lazy: page(() => import('./pages/Info.jsx')) },
        { path: 'search', lazy: page(() => import('./pages/Search.jsx')) },
        { path: 'ask', lazy: page(() => import('./pages/Ask.jsx')) },
        { path: 'feedback', lazy: page(() => import('./pages/Feedback.jsx')) },
        { path: 'about', lazy: page(() => import('./pages/About.jsx')) },
        { path: 'guide', lazy: page(() => import('./pages/Guide.jsx')) },
        { path: 'saved', lazy: page(() => import('./pages/Saved.jsx')) },
        { path: '*', Component: NotFoundPage },
      ],
    },
  ],
};

const staffPages = [
  { index: true, lazy: page(() => import('./staff/Dashboard.jsx')) },
  ...Object.entries({ programs: 'program', subjects: 'subject', careers: 'career_pathway' }).flatMap(([path, kind]) => [
    { path, lazy: recordList(kind) },
    { path: `${path}/new`, lazy: recordEditor(kind) },
    { path: `${path}/:id`, lazy: recordEditor(kind) },
  ]),
  { path: 'curricula', lazy: page(() => import('./staff/Curricula.jsx')) },
  { path: 'curricula/new', lazy: page(() => import('./staff/Curricula.jsx'), 'NewCurriculum') },
  { path: 'curricula/:id', lazy: page(() => import('./staff/CurriculumEditor.jsx')) },
  { path: 'documents', lazy: page(() => import('./staff/Documents.jsx')) },
  { path: 'documents/reading/:id', lazy: page(() => import('./staff/Reading.jsx')) },
  { path: 'reviews', lazy: page(() => import('./staff/Reviews.jsx')) },
  { path: 'reviews/:id', lazy: page(() => import('./staff/ReviewDetail.jsx')) },
  { path: 'content/:type', lazy: page(() => import('./staff/Content.jsx'), 'ContentList') },
  { path: 'content/:type/new', lazy: page(() => import('./staff/Content.jsx'), 'ContentEditor') },
  { path: 'content/:type/:id', lazy: page(() => import('./staff/Content.jsx'), 'ContentEditor') },
  { path: 'interest-check', lazy: page(() => import('./staff/InterestSetup.jsx')) },
  { path: 'reports', lazy: page(() => import('./staff/Reports.jsx')) },
  { path: 'accounts', lazy: page(() => import('./staff/Accounts.jsx')) },
  { path: 'settings', lazy: page(() => import('./staff/SiteSettings.jsx')) },
  { path: 'sample-data', lazy: page(() => import('./staff/SampleContent.jsx')) },
  { path: 'audit-log', lazy: page(() => import('./staff/AuditLog.jsx')) },
  { path: 'account', lazy: page(() => import('./staff/Account.jsx')) },
  { path: 'guide', lazy: page(() => import('./staff/Guide.jsx')) },
  { path: '*', Component: NotFoundPage },
];

const staffRoutes = {
  path: '/staff',
  lazy: staffPage(() => import('./staff/StaffRoot.jsx')),
  ErrorBoundary: RootError,
  HydrateFallback: PageLoading,
  children: [
    { path: 'sign-in', lazy: page(() => import('./staff/SignIn.jsx')) },
    { path: 'set-password', lazy: page(() => import('./staff/SignIn.jsx'), 'SetPassword') },
    { path: 'forgot-password', lazy: page(() => import('./staff/ForgotPassword.jsx')) },
    { path: 'reset-password', lazy: page(() => import('./staff/ForgotPassword.jsx'), 'ResetPassword') },
    {
      lazy: page(() => import('./staff/Shell.jsx')),
      children: [{ ErrorBoundary: PageError, children: staffPages }],
    },
  ],
};

export const routes = [
  {
    Component: translated(Root),
    ErrorBoundary: RootError,
    HydrateFallback: PageLoading,
    children: [publicRoutes, staffRoutes],
  },
];

export const createRouter = () => createBrowserRouter(routes);
