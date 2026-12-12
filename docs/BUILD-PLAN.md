# OMSU-GUIDE build plan and decisions

Working record for the first build of OMSU-GUIDE from the SRS (v1.0). The SRS is the source of
truth for *what* the system does; this file records *how* it is built and the calls made where the
SRS left room.

## Stack (as specified in the SRS)

| Layer | Choice |
|---|---|
| Frontend | React 19 + Vite + Tailwind CSS v4, React Router, TanStack Query (JavaScript) |
| Backend | Node.js + Express 5 REST API under `/api/v1` (JavaScript, ES modules) |
| Database | Supabase PostgreSQL, project `omsu_guide` (ref `jdpmtjpzvxeqemzswpyr`) |
| Auth / files | Supabase Auth (staff only), Supabase Storage (private bucket `academic-documents`) |
| Hosting | Vercel (frontend), Render (backend), GitHub (source) |

## Key decisions

1. **Three tiers, as in the SRS.** The browser only talks to Supabase for staff sign-in. All data
   goes through the Express API.
2. **Least privilege in the API.** Public endpoints read with the *publishable* key, so Row Level
   Security decides what is visible (published records only). The *secret* key is used only after a
   staff member is authenticated and their role is checked.
3. **The database protects published information.** RLS blocks every direct write from the
   public roles. Triggers refuse edits to live records and locked curricula unless they come
   through the review workflow functions. Audit logging is a trigger, so it cannot be skipped.
4. **One review workflow for all academic content.** Programs, subjects, career pathways and
   curriculum versions move Draft → Submitted → Under review → Approved → Published (or Rejected
   with notes). Edits to something already published are saved as a change request and only
   applied when published. Nobody can approve their own submission. System administrators manage
   accounts, not academic content (SRS 7.4).
5. **Curricula are versioned, never edited in place once submitted.** To change a published
   curriculum, staff clone it into a new draft version. Archived versions stay visible as
   "historical reference", clearly labelled.
6. **Sample data is flagged.** Every seeded record that is not verified university information has
   `is_sample = true`; the site shows a banner and badges while any sample record is public, and
   `supabase/seed/remove_sample_data.sql` removes it.
7. **Render cold starts.** Render's free plan sleeps after 15 idle minutes, and the next request
   waits about a minute. When an API request is still waiting after 5 seconds, the web app shows
   "The server is waking up" (`frontend/src/lib/wakeUp.js`, shown by `components/Root.jsx`). There
   is no keep-alive ping: the project has no `.github` folder, and the free plan's 750 hours a month
   cover one service running all month anyway.
8. **Staff accounts are created by a system administrator** (temporary password, changed on first
   sign-in). Self sign-ups get a profile with no role and no access.

## Phases (from SRS Part XIII)

- [ ] 1. Foundation: repo, frontend/backend scaffolds, migrations, auth wiring, navigation
- [ ] 2. Core information: programs, departments/directory, curriculum viewer, subjects, search, documents
- [ ] 3. Exploration: comparison, interest assessment, careers, glossary, FAQ/information hub, feedback
- [ ] 4. Admin portal: dashboard, accounts, programs/subjects/curricula, review workflow, documents, audit logs
- [ ] 5. Quality: unit/integration tests, Supabase security advisors, responsive and accessibility checks
- [ ] 6. Deployment config and docs (Vercel, Render, setup, API, staff guide)
