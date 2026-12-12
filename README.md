# OMSU-GUIDE

An academic program and curriculum information system for **Occidental Mindoro State University, Mamburao Campus**. It helps Grade 12 students, new college students and their families see what each program teaches, how its subjects are arranged term by term, and where it can lead. Department staff keep the information up to date through a review workflow, so only approved, published records reach the public site.

The specification is the SRS v1.0 and its architecture blueprint. [docs/BUILD-PLAN.md](docs/BUILD-PLAN.md) records how it was built and the decisions made where the SRS left room.

## What it does

- **Public site:** programs, curricula by term with prerequisites and plain-language descriptions, subjects, program comparison, an interest check, careers, departments, a campus directory, FAQ, glossary, announcements, search, feedback, a printable program guide, and offline reading of pages opened before. English and Tagalog.
- **Staff portal** at `/staff`: department representatives write programs, subjects, curricula and careers; content administrators review, publish and keep public information current; system administrators manage accounts and site settings. Every change is in the audit log. The [staff guide](frontend/src/staff/guide/en.md) is also inside the portal at `/staff/guide`.
- **Optional AI** (Google Gemini, off until a system administrator turns it on): answers to visitors' questions from published information, and reading a curriculum file into a draft that staff check subject by subject.

## Stack

| Part | Technology | Hosting |
|---|---|---|
| Web client (`frontend/`) | React 19, Vite 8, Tailwind CSS 4, React Router 8, TanStack Query 5 | Vercel |
| API (`backend/`) | Node.js 24, Express 5 (ES modules), REST at `/api/v1` | Render |
| Database, sign-in, files | Supabase: PostgreSQL 17 with Row Level Security, Auth, Storage | Supabase |
| Email | Resend ("Forgot password" links) | Resend |
| AI | Google Gemini API (free tier) | Google |

## Quick start

You need Node.js 24 (see `.nvmrc`) and a Supabase project with the migrations applied. [docs/SETUP.md](docs/SETUP.md) explains every step.

```powershell
npm install
npm run install:all
```

Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`, and fill them in. Then:

```powershell
npm run dev
```

The site opens at http://localhost:5173 and the API at http://localhost:4000/api/v1.

## Scripts (run at the repository root)

| Script | What it does |
|---|---|
| `npm run dev` | Starts the API and the web client together |
| `npm test` | Backend and frontend tests |
| `npm run lint` | ESLint for both |
| `npm run build` | Builds the web client into `frontend/dist` |
| `npm run check:database` | Runs every read the API makes against the real database (changes nothing) |
| `npm run check:access` | Checks that the public key opens only published information |
| `npm run check:email -- someone@example.com` | Sends one test email through Resend |
| `npm run check:ai` | Tries the Gemini key and models (counts toward the free limit) |

## Documentation

- [docs/SETUP.md](docs/SETUP.md): local setup, settings, the first administrator
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): Supabase, Render, Vercel, Resend and Gemini, step by step
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the parts fit, the database and its rules
- [docs/API.md](docs/API.md): the REST API
- [docs/TESTING.md](docs/TESTING.md): every test and check, and how to run them
- [docs/VISITOR-GUIDE.md](docs/VISITOR-GUIDE.md): a short guide to the public site
- Staff guide: [English](frontend/src/staff/guide/en.md), [Tagalog](frontend/src/staff/guide/fil.md), also at `/staff/guide`

## Sample content

The database comes with sample programs, subjects and curricula so the site can be tried before the official records are encoded. They are **not** official university information. The site shows a notice while any of them is public. Staff replace them or mark them as official in the portal (**Sample content**), and `supabase/seed/remove_sample_data.sql` deletes what is left.

## Privacy

OMSU-GUIDE follows the Data Privacy Act of 2012 (RA 10173). Visitors need no account, the interest check saves no answers, the API logs no addresses, and nothing is sent to Google unless a visitor who says they are 18 or older chooses AI answers. See the About page of the site.
