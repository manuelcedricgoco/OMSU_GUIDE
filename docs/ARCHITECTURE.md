# Architecture

OMSU-GUIDE has three tiers, as the SRS asks: a web client, a REST API, and a database. [BUILD-PLAN.md](BUILD-PLAN.md) gives the reasons for the main decisions.

```mermaid
flowchart LR
  visitor([Visitor]) --> web
  staff([Staff]) --> web
  subgraph Vercel
    web[Web client<br/>React + Vite<br/>service worker]
  end
  subgraph Render
    api[REST API<br/>Express, /api/v1]
  end
  subgraph Supabase
    auth[Auth]
    db[(PostgreSQL<br/>RLS, triggers,<br/>workflow functions)]
    files[(Storage<br/>academic-documents)]
  end
  web -- all data --> api
  web -- staff sign-in only --> auth
  api -- publishable key<br/>public reads --> db
  api -- secret key<br/>after role check --> db
  api --> files
  api --> resend[Resend<br/>password emails]
  api --> gemini[Google Gemini<br/>optional AI]
```

## Web client (`frontend/`)

- React 19 with React Router 8. Each page is its own download (`lazy` routes in `src/router.jsx`), so phones on mobile data load only what they open.
- TanStack Query keeps API answers. `src/lib/api.js` is the one place that calls the API; it turns failures into `ApiError` with the API's own message, and watches for slow answers (`src/lib/wakeUp.js`) to show "The server is waking up".
- Staff sign in with Supabase Auth in the browser (`src/staff/supabase.js`). The access token is then sent to the API. The browser never reads or writes data in Supabase directly.
- English and Tagalog: `src/lib/i18n.js`. The English text is the key; the Tagalog dictionaries (`src/i18n/tagalog.js`, `tagalog-staff.js`) are downloaded only by people who read in Tagalog. Records staff write are shown as written.
- Offline reading: the service worker (`sw/service-worker.js`, built by `sw/plugin.js`) saves the site's files and up to 300 public API answers. Staff pages, documents, search, the assistant, passwords, feedback and interest check results are never saved.
- Pages: `src/pages/` (public), `src/staff/` (portal), shared parts in `src/components/`.

## API (`backend/`)

- `src/app.js` builds the Express app; `src/server.js` starts it. Configuration is checked at start (`src/config/env.js`).
- **Public routes** (`src/routes/public/`) read with the **publishable** key, so Row Level Security decides what is visible: published records only.
- **Staff routes** (`src/routes/admin/`) first check the Supabase access token and the account (`src/middleware/auth.js`): active, with a role, and with the temporary password changed. Only then do they use the **secret** key, and they still pass the staff member's id to the database, which checks the role again.
- Requests are checked with zod (`src/validators/`). Errors share one form (`src/lib/errors.js`).
- Security: helmet headers, CORS limited to `CORS_ORIGINS`, request limits per address (`src/middleware/rateLimits.js`), JSON bodies up to 200 KB, uploads up to 10 MB with the file's real type checked. Logs record what was asked, never who asked.
- Services (`src/services/`): curriculum building and comparison, the interest check, change requests, password reset and email, Gemini, document text, the curriculum reader and the assistant.

### The assistant (optional)

Published information, including the text of public documents (`document_texts`), is split into small passages (`knowledge_chunks`), with a text index and, when a Gemini key is set, vector embeddings (pgvector). A question finds the best passages (`match_knowledge`). Without AI answers, visitors see those passages. With them, and only for a visitor who says they are 18 or older, Gemini writes an answer from those passages only, and the sources are listed under it.

### AI reading of curriculum files

Staff start a reading of a curriculum document filed under a program. The file is sent to Gemini, which lists the subjects term by term (`curriculum_extractions`). Staff check and tick every subject, then `apply_curriculum_extraction` makes a draft curriculum version, reusing subjects that exist and adding the others as draft subjects. Nothing becomes public without the normal review.

## Database (`supabase/migrations/`)

PostgreSQL 17 on Supabase, built by 13 migrations. Every table has Row Level Security; the public roles can read only published, active records and can write nothing directly.

```mermaid
erDiagram
  departments ||--o{ programs : offers
  departments ||--o{ subjects : owns
  departments ||--o{ profiles : "staff belong to"
  departments ||--o{ campus_offices : has
  departments ||--o{ academic_documents : files
  programs ||--o{ curriculum_versions : has
  programs ||--o{ career_pathways : "leads to"
  programs ||--o{ academic_documents : about
  programs ||--o{ program_interest_categories : suits
  academic_documents |o--o{ curriculum_versions : "approves"
  academic_documents ||--o| document_texts : "text of"
  academic_documents ||--o{ curriculum_extractions : "read by AI"
  curriculum_versions ||--o{ curriculum_subjects : contains
  subjects ||--o{ curriculum_subjects : "placed in"
  curriculum_subjects ||--o{ subject_prerequisites : requires
  subjects ||--o{ subject_prerequisites : "is required"
  curriculum_extractions |o--o| curriculum_versions : "made into"
  interest_categories ||--o{ program_interest_categories : ""
  interest_categories ||--o{ assessment_option_weights : ""
  assessment_questions ||--o{ assessment_options : has
  assessment_options ||--o{ assessment_option_weights : "counts toward"
  profiles ||--o{ review_requests : submits
  profiles ||--o{ audit_logs : "acts in"
```

Tables not drawn above: `announcements`, `faqs`, `glossary_terms`, `external_links`, `feedback`, `site_settings` (one row), `knowledge_chunks` (the assistant's passages). `profiles` extends Supabase's `auth.users`. `review_requests` points to the record it reviews by kind and id.

### Rules the database enforces

- **Review workflow.** Programs, subjects, careers and curriculum versions go Draft → Submitted → Under review → Approved → Published, or back with notes. Only the `wf_*` functions move them (`wf_submit`, `wf_start_review`, `wf_approve`, `wf_reject`, `wf_publish`, `wf_withdraw`, `wf_archive`, `wf_restore`), and they check the role: nobody approves their own submission, and system administrators do not approve academic content.
- **Published records are locked.** A trigger (`enforce_reviewed_content`) refuses direct edits to live records. Changes to a published record are kept as a change request and applied when it is published (`apply_*_changes`).
- **Curricula.** A submitted or published curriculum version cannot change; `clone_curriculum_version` copies it into a new draft. Triggers check that a prerequisite is in an earlier term and a corequisite in the same term of the same version, refuse moves that break this, and remove requisites that a removed subject leaves behind.
- **Departments.** A department representative can change only their own department's records (`assert_department_access`).
- **Audit trail.** Every change to a record is written to `audit_logs` by a trigger, with who did it. Audit rows cannot be changed or deleted.
- **Accounts.** New sign-ups get a profile with no role. The last active system administrator cannot be turned off or demoted.
- **Documents.** Verified documents cannot be deleted. Files are in the private Storage bucket `academic-documents`; visitors get a link that works for 5 minutes, only for verified public documents.
- **Sample content.** Seeded examples have `is_sample = true`. `site_has_sample_data` tells the site to show its notice, and `supabase/seed/remove_sample_data.sql` deletes what is left.

## Hosting

| Part | Where | Notes |
|---|---|---|
| Web client | Vercel | `frontend/vercel.json`: single-page rewrite, security headers, caching |
| API | Render | `render.yaml`: free plan, sleeps after 15 idle minutes |
| Database, Auth, Storage | Supabase | Project `omsu_guide` |

See [DEPLOYMENT.md](DEPLOYMENT.md).
