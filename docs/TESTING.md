# Testing

OMSU-GUIDE is tested at four levels: the API with a stand-in database, the web client in a simulated browser, the real database inside transactions that are rolled back, and read-only checks against the real project. Run the first two after every change. Run the database tests after changing a migration.

## Quick reference

| What | Command (at the repository root) | Changes anything? |
|---|---|---|
| All unit and page tests | `npm test` | No |
| Lint | `npm run lint` | No |
| Build | `npm run build` | No (writes `frontend/dist`) |
| Every API read against the real database | `npm run check:database` | No: writes are refused before they leave |
| What the public key can open | `npm run check:access` | No |
| Database rules | the three SQL files in `supabase/tests/` | No: rolled back |
| Email | `npm run check:email -- you@example.com` | Sends one email |
| Gemini | `npm run check:ai` | Uses a little of the free limit |
| Dependencies | `npm audit` in `backend/` and `frontend/` | No |

## API tests (`backend/tests/`)

`npm --prefix backend test` runs vitest with supertest. The database is a stand-in (`tests/helpers/fakeSupabase.js`), so no project or keys are needed. 14 files, 204 tests on 2026-12-12.

- `http/public.test.js`: public endpoints, what visitors can and cannot see, request limits, the documents download.
- `http/admin.test.js`: staff endpoints for each role, the review workflow, department limits, accounts and settings.
- `http/password.test.js`: "Forgot password" links (once, within an hour, no hint of who has an account).
- `http/assistant.test.js`, `unit/assistant.test.js`: finding passages, the 18+ rule, answers with and without AI.
- `http/readings.test.js`, `unit/curriculumReader.test.js`: AI reading of curriculum files, checking every subject, making the draft.
- `unit/`: validators, errors, queries, email, Gemini, Supabase setup and the services.

## Web client tests (`frontend/tests/`)

`npm --prefix frontend test` runs vitest with jsdom and Testing Library. The API is stubbed per test (`tests/helpers/staff.jsx`, `stubApi`), and staff sign-in uses a stand-in Supabase client. 20 files, 201 tests on 2026-12-12.

- Public pages: `guide.test.jsx` (printable program guide), `ask.test.jsx`, `TermStrip.test.jsx`, `links.test.js`, `markdown.test.js`, `format.test.js`, `terms.test.js`.
- Staff portal: `staff-access.test.jsx` (sign-in and what each role can open), `staff-records.test.jsx`, `staff-reviews.test.jsx`, `staff-admin.test.jsx`, `staff-parts.test.js`, `staff-reading.test.jsx` (AI reading), `staff-guide.test.jsx` (staff guide in both languages, print).
- Offline reading: `service-worker.test.js` runs the service worker itself without a browser (what is saved and what never is); `offline.test.jsx` covers the saved-copy notice and the saved pages list.
- `wake-up.test.jsx`: the "server is waking up" notice.
- `api.test.js`, `confirm.test.jsx`.
- `i18n.test.js`: every text on screen has Tagalog, `{blanks}` and `<tags>` match, no unused or doubled entries, and the language choice is remembered. It does not read the staff guide's `.md` files; check those by hand when a button name changes.

## Database tests (`supabase/tests/*.sql`)

Each file runs inside one transaction and ends with `rollback`, so nothing is left behind. Paste a file into the Supabase **SQL Editor** and run it (or use `psql`). The result is one `log` value; every line must start with `ok`.

| File | Checks | Lines |
|---|---|---|
| `workflow_smoke_test.sql` | Review workflow, locks on published records and curricula, requisite rules, audit trail, public access | 37 |
| `staff_changes_test.sql` | Accounts, settings, visitor reports, public information, documents, interest check, sample records, drafts | 56 |
| `extraction_test.sql` | Turning a checked AI reading into a draft curriculum | 19 |

Never run test writes against the hosted database outside such a transaction: audit rows are permanent.

## Checks against the real project

These read `backend/.env`.

- `npm run check:database`: makes every read the API makes, as a made-up member of each role, against the real database. It catches a misspelled column or a join the real database refuses, which the stand-in cannot. About 340 reads.
- `npm run check:access`: uses only the publishable key (the one inside the website) and checks that it opens only published information and can write nothing.
- Supabase dashboard → **Advisors** (Security and Performance).

## In a browser

Start the API and the web client (`npm run dev`) and check the main pages: home, a program, its curriculum, compare, the interest check, search, Tagalog, and the staff portal for each role. For offline reading, use the built site (see SETUP.md), open some pages, then stop both servers and reload.
