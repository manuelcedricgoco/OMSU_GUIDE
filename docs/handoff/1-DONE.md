# 1. Done (tapos na)

Handoff notes for the next Claude session. Read these three files first:
`1-DONE.md` (this one), `2-ONGOING.md`, then `3-FUTURE.md`.

## About the project

OMSU-GUIDE is an academic program and curriculum information system for Occidental Mindoro State
University, Mamburao Campus. The SRS v1.0 and its architecture blueprint are the spec.

- Frontend: React 19, Vite 8, Tailwind v4, react-router 8, TanStack Query 5, in `frontend/` (to deploy on Vercel)
- Backend: Node and Express 5 (ESM), REST at `/api/v1`, in `backend/` (to deploy on Render)
- Database, auth and storage: Supabase project `omsu_guide` (ref `jdpmtjpzvxeqemzswpyr`, Postgres 17)
- SQL migrations are in `supabase/migrations/`. There are 13, all applied to the hosted project. The latest is `20261212014802_curriculum_extractions`.

## Rules from the user (always follow)

- **Do not deploy.** The user deploys it themself.
- **Do not commit, push or set up GitHub.** The user does Git themself. Only write the commit message.
  (`git init -b main` was run on 2026-12-10. The repo is local only, with no commits and no remote.)
- Never ask for, print or edit secrets. The user puts keys in `backend/.env` themself; never modify that file.
- Never write test data to the hosted database except inside a transaction that is rolled back.
  Audit rows are permanent.
- The free Gemini API is used for AI, and Resend for email.

## Base system (SRS modules MOD-001 to MOD-011): done and tested

- Public site: home, programs, program detail, curriculum viewer (term by term, prerequisites,
  plain-language descriptions), subjects, compare, interest check, careers, departments,
  directory, info (FAQ, glossary, links, announcements), search, feedback, about and privacy
- Staff portal at `/staff`, with 4 roles: department representative, content administrator, system administrator, and visitor
  (no account). It covers programs, curricula (editor, requisites, versions), subjects, careers, documents
  (upload and verify), submissions (Draft → Submitted → Under Review → Approved → Published), public
  content, departments, interest check setup, visitor reports, staff accounts, site settings,
  sample content and the audit log.
- Database triggers enforce reviewed content, curriculum locks, requisites and the audit trail.
  Workflow RPCs: `wf_*`, `clone_curriculum_version`, `apply_curriculum_extraction`.
- Sample data: 3 departments, 5 programs, 5 curriculum versions, 105 subjects, and more.

## Features from the latest request: done

| # | Feature | Where |
|---|---|---|
| Logo | Both university seals replace the old logo | `frontend/src/components/SiteHeader.jsx` (`Seals`, `Wordmark`), `frontend/src/assets/` |
| Modals | A confirm dialog for every action that needs confirmation | `useConfirm()` in `frontend/src/lib/confirm.js`, `components/Confirm.jsx` |
| Forgot password | Uses Resend; the email link works once, within 1 hour | `backend` routes `POST /password/forgot`, `POST /password/reset`; `frontend/src/staff/ForgotPassword.jsx` |
| XV-7 | English and Tagalog switch | `frontend/src/lib/i18n.js`, `src/i18n/tagalog.js` (public), `src/i18n/tagalog-staff.js` (staff) |
| XV-1, XV-2 | AI assistant with RAG over published data (Gemini). Off until turned on in Site settings; only for users who say they are 18+ | `POST /assistant/ask`, `frontend/src/components/Ask.jsx`, `pages/Ask.jsx` |
| XV-3 | AI reads a curriculum file; staff check every subject, then a draft curriculum is made | `frontend/src/staff/Reading.jsx`, `reading.js`, `DocumentParts.jsx`; migration 13 |
| XV-8 | Offline reading of pages opened before (service worker) | `frontend/sw/service-worker.js`, `sw/plugin.js`, `src/lib/offline.js`, `pages/Saved.jsx` |
| XV-10 | Printable personal program guide (choose up to 4 programs; name and notes stay in the tab) | `frontend/src/pages/Guide.jsx`, `lib/guide.js`, `components/Print.jsx`; print CSS at the end of `src/styles.css` |
| Step 9 | Staff user guide in English and Tagalog, by role, printable, at `/staff/guide` (menu item "Staff guide" for every role) | `frontend/src/staff/guide/en.md`, `guide/fil.md`, `staff/Guide.jsx`; `.staff-guide` styles in `src/styles.css` |

Details of the offline viewing and printable guides (finished in the last session):

- The service worker saves the site's files ahead (34 files, no staff code) and saves public API answers
  (up to 300). Staff, admin, documents, search, assistant, password, feedback and assessment results are never saved.
- Pages say when they show a copy saved on the device (`SavedCopy` in `components/Bits.jsx`). An offline
  banner and the `/saved` page let visitors see and remove saved pages, with a confirm.
- Two bugs were found in the browser and fixed:
  1. On a first visit, an answer that was still loading was not saved. Loads in flight are now cancelled, then asked for again.
  2. Module imports missed saved files because the server sends `Vary: Origin`. Lookups now ignore Vary.
- Printouts carry the seals header and the disclaimer, plus a "Sample content" line when the data is sample data.
- The privacy section on About now mentions saved pages and guide notes.
- `frontend/vercel.json` was added: SPA rewrite, `no-cache` for `/sw.js`, immutable `/assets`, and security headers.
- `.claude/launch.json` was added with a `web-built` entry (`vite preview` on port 5173) for testing the service worker.

## Staff guide (step 9, finished 2026-12-12)

- `en.md` and `fil.md` have the same parts: Getting started, Department representative, Content administrator,
  System administrator, Privacy rules. They use the exact on-screen button names of each language.
- The files have no `#` title; the page shows "Staff guide" / "Gabay para sa staff" as its heading. Each paragraph is one line.
- `Guide.jsx` picks the file by `useLanguage()`, so it follows the language switch while open. Print uses `window.print()`.
- If a button name changes on screen, update both guide files too: the i18n test does not read `.md` files.
- `tests/staff-guide.test.jsx` (6 tests): opens from the menu for each role, Tagalog, a language change while open, print.
  `tests/staff-access.test.jsx` now expects "Staff guide" in the rep's menu.
- Not checked in a real browser: there are 0 staff profiles, so nobody can sign in, and another session's
  Vite server held port 5173.

## Setup and deployment guides (step 10, finished 2026-12-12)

| What | Where |
|---|---|
| Project overview, stack, quick start, scripts, links to all docs | `README.md` (root) |
| Local setup, env var names (no values), first system admin, sign-ups off, common problems | `docs/SETUP.md` |
| Supabase, Render, Vercel, Resend, Gemini step by step (for the user to follow; nothing was deployed) | `docs/DEPLOYMENT.md` |
| Three tiers, the API, the assistant, AI reading, an ERD (mermaid), the database rules | `docs/ARCHITECTURE.md` |
| Envelope, error codes, request limits, every public and staff endpoint with who may use it | `docs/API.md` |
| Every test file, the SQL tests, the checks against the real project | `docs/TESTING.md` |
| Short guide to the public site, with its on-screen labels | `docs/VISITOR-GUIDE.md` |
| Render Blueprint: free plan, Singapore, `rootDir: backend`, health check, `TRUST_PROXY=1`, `CLIENT_IP_HEADER=cf-connecting-ip`, `NODE_VERSION=24`; keys are `sync: false` | `render.yaml` |
| "The server is waking up" notice when an API request waits over 5 s (public and staff; hidden offline) | `frontend/src/lib/wakeUp.js`, `WakingUp` in `components/Root.jsx`, used by `lib/api.js`; Tagalog in `i18n/tagalog.js`; `tests/wake-up.test.jsx` (5 tests) |
| BUILD-PLAN decision 7 now describes the real notice and says there is no keep-alive ping; phase 6 no longer says "keep-alive" | `docs/BUILD-PLAN.md` |
| Root scripts `check:database`, `check:access`, `check:email`, `check:ai` | `package.json` (root) |

- No `.github` folder was added.
- `npm run check:email` (no address) was run once to prove the root script reaches the backend script: it printed its usage line and sent nothing.
  `check:database`, `check:access` and `check:ai` were not run in step 10; they belong to step 11.
- The service worker now saves 35 files: the new one is a shared `printer` icon chunk. No staff code is saved.

## Full test (step 11, finished 2026-12-12)

All 11 steps are done. Nothing was deployed or committed. The commit message is in `COMMIT-MESSAGE.txt` (this folder).

| Check | Result |
|---|---|
| `npm run lint` (backend and frontend) | clean, exit 0 |
| Backend tests | 14 files, 204 pass |
| Frontend tests | 20 files, 201 pass |
| `npm run build` | works; `sw.js` saves 35 files |
| `workflow_smoke_test.sql` | 37/37 ok |
| `staff_changes_test.sql` | 56/56 ok (46 steps, 7 sample tables, 3 audit checks) |
| `extraction_test.sql` | 19/19 ok |
| After the SQL tests | 0 smoke users, departments, programs, subjects or extractions left; 0 audit rows in the last 30 minutes; tagline unchanged |
| `npm run check:database` | all 340 reads worked |
| `npm run check:access` | everything closed; one note: public sign-ups are still on |
| Supabase advisors | security: INFO only, "RLS enabled, no policy" on 6 tables that are meant to be private (`audit_logs`, `curriculum_extractions`, `document_texts`, `feedback`, `knowledge_chunks`, `review_requests`); performance: INFO only, 49 unused indexes (no traffic yet) |
| `npm audit` (root, backend, frontend) | 0 vulnerabilities |
| Browser (built site on 5175 with its own API on 4001) | home, programs, BSIT, BSIT curriculum, compare, search, interest check, Tagalog, `/staff/guide` → sign-in: all load, no console errors |
| Files to commit (`git add -n .`) | 242; only `.env.example` files, no keys found |

How the SQL tests were run (keep doing it this way): through the Supabase MCP `execute_sql`, from a copy of each file
in which the last `select …; rollback;` is replaced by `do $$ begin raise exception 'TEST LOG…%', … smoke.log …; end $$;`.
The error carries the log and throws the whole transaction away, so nothing can be committed.

How the browser check was run: the user's other session held ports 4000 and 5173, so a scratchpad launcher started the API
with `PORT=4001`, `CORS_ORIGINS=http://localhost:5175` set in the process (not in `backend/.env`), and the site was built with
`VITE_API_URL=http://localhost:4001/api/v1` into a scratchpad folder and previewed on 5175. Afterwards the test service worker
and caches were removed, both servers stopped, and the two temporary entries removed from `.claude/launch.json`.

## After step 11 (2026-12-12)

- The user put `RESEND_API_KEY` and `GEMINI_API_KEY` in `backend/.env` (commented guide blocks at its end). `check:ai`: all 4 models work.
  `check:email` to `delivered@resend.dev`: accepted.
- The API on port 4000 (`npm run dev`, started outside this session) was restarted by touching `backend/src/server.js`.
- The user created the first system admin (1 profile). Forgot password: the API made a recovery link and sent the email;
  the user confirmed it arrived. As of this note, `profiles.password_changed_at` was still empty, so a password change
  through the link was not recorded yet.
- Public site menu on phones and tablets (below 1280px): the menu button now opens a sidebar from the right side
  (`SiteHeader.jsx`), with a dark backdrop, its own close button, Escape, no page scrolling behind it, and focus moving in
  and back. Test: `tests/site-menu.test.jsx`. Frontend: 21 files, 203 pass. Checked in the browser at 375x812.
  The staff portal menu was left as it was (the user asked to undo a change there).
- The sidebar has a rounded outer edge and slides in and out (300 ms; no motion when the visitor asks for reduced motion).
  While closed it stays in the page but is `inert`, hidden and off-screen.
- Sample program BSOA was replaced by **BSBA-OM** (Business Administration major in Operations Management), at the user's
  request: in the hosted database (one committed transaction: program, 4 subjects `OA 10x` → `OM 101-104`, the 2026
  curriculum version name, one requisite, 3 careers, interest weights, the sample review request, the BMD description)
  and in `supabase/seed/sample_data.sql`, plus the test fixtures. The AI search index updates itself from the database.
- Headers stay at the top (`sticky`) on the public site and the staff portal, so the menu button can always be reached.
  Their height is kept in `--header-height` (`useHeaderHeight` in `lib/hooks.js`); things that also stay in view (compare
  row, curriculum and guide side panels, staff editor side panels, the staff menu) sit below it, and `html` has
  `scroll-padding-top` so links to part of a page land below it.
- Staff portal on screens below 1024px: the menu is now the same sliding sidebar from the right as the public site
  (rounded edge, backdrop, close button, inert while closed). Widening the window closes either sidebar.
  Frontend: 21 files, 205 pass; build works. The staff sidebar was not seen in a browser (needs a staff sign-in).

## Checks that passed (2026-12-12)

- After step 10: `npm run lint` (backend and frontend) is clean. Frontend `npx vitest run`: 20 files, **201 tests pass** (run twice).
  Backend `npx vitest run`: 14 files, **204 tests pass**. `npm run build` works.

- After step 9: `npx vitest run`, 19 files, **196 tests pass** (run twice). `npx eslint .` is clean. `npx vite build` works.

- Frontend: `npx vitest run`, 18 files, **190 tests pass** (run twice). `npx eslint .` is clean.
- Language check: `keys.mjs check` is clean. It was a scratchpad script (see `2-ONGOING.md`); the
  `tests/i18n.test.js` suite covers the same rules.
- Build: `npx vite build` works; `sw.js` saves 34 files.
- Browser: verified `/guide`, a print simulation, Tagalog, and a true offline run with both servers stopped:
  the curriculum opened from the device with the "saved copy" notice, and `/saved` listed the pages.
- Backend (earlier): 14 files, 204 tests pass; eslint is clean.
- SQL (earlier, all rolled back): workflow 37/37, staff_changes 56/56, extraction 19/19. The public access check is closed.

## Things the user must know (put these in the final message)

- Nothing was deployed or committed.
- Gemini's terms say users must be 18+, and not for apps likely used by minors. So AI answers stay off
  until a system admin turns them on. On the free tier, Google may read the inputs.
- Keys go in `backend/.env`: `GEMINI_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, and the Supabase keys.
- Resend sends only to the account owner's own email until they verify a domain they own.
- There are 0 staff profiles. Create the first admin in Supabase Dashboard → Authentication → Users, then run SQL:
  `update public.profiles set role='system_admin', is_active=true where email='...';`
- Turn off public sign-ups in Supabase Auth settings.
- A sign-in bug was found and fixed in an earlier session.
- New database changes: migrations 11, 12 and 13.
