# Local setup

How to run OMSU-GUIDE on your own computer. For putting it online, see [DEPLOYMENT.md](DEPLOYMENT.md).

## 1. What you need

- **Node.js 24** (the version in `.nvmrc`; at least 20.19 works). Check with `node --version`.
- **A Supabase project.** The project in use is `omsu_guide` (ref `jdpmtjpzvxeqemzswpyr`), with all 13 migrations applied. For a new project, see "A new Supabase project" below.
- Optional: a **Resend** key for "Forgot password" emails, and a **Gemini** key for AI. Without them the site works; those features are off.

## 2. Install

At the repository root:

```powershell
npm install
npm run install:all
```

## 3. Settings

Copy each example file and fill it in. The `.env` files are in `.gitignore`: never commit them, and never put the secret key in the frontend file.

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

### Backend (`backend/.env`)

| Name | Needed | What it is |
|---|---|---|
| `SUPABASE_URL` | yes | Supabase: Project Settings → API → Project URL |
| `SUPABASE_PUBLISHABLE_KEY` | yes | The publishable key (`sb_publishable_…`). Limited by Row Level Security |
| `SUPABASE_SECRET_KEY` | for staff | The secret key (`sb_secret_…`). Server only. Without it only the public site works |
| `CORS_ORIGINS` | yes | Web addresses allowed to call the API, comma separated. Locally `http://localhost:5173` |
| `WEB_URL` | no | The site's address, for links in emails. Defaults to the first `CORS_ORIGINS` entry |
| `PORT` | no | Default `4000` |
| `NODE_ENV` | no | `development` locally, `production` online |
| `TRUST_PROXY`, `CLIENT_IP_HEADER` | no | Leave `0` and empty locally. See DEPLOYMENT.md for Render |
| `RESEND_API_KEY`, `EMAIL_FROM` | no | "Forgot password" emails |
| `GEMINI_API_KEY` | no | AI answers and AI reading of curriculum files |
| `GEMINI_MODEL`, `GEMINI_DOCUMENT_MODEL`, `GEMINI_EMBEDDING_MODEL` | no | Gemini models, tried left to right. The defaults are in the example file |
| `LOG_LEVEL`, `DOCUMENT_URL_TTL_SECONDS` | no | Defaults `info` and `300` |

The API checks these when it starts and stops with a list of what is wrong.

### Frontend (`frontend/.env`)

Everything here is sent to visitors' browsers.

| Name | What it is |
|---|---|
| `VITE_API_URL` | The API, ending in `/api/v1`. Locally `http://localhost:4000/api/v1` |
| `VITE_SUPABASE_URL` | Same as `SUPABASE_URL` (used only for staff sign-in) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Same as `SUPABASE_PUBLISHABLE_KEY` |

## 4. Run

```powershell
npm run dev
```

- Site: http://localhost:5173
- Staff portal: http://localhost:5173/staff
- API: http://localhost:4000/api/v1/health (shows `staff_features: true` when the secret key is set)

To try the offline reading (service worker), build and preview instead, because the service worker is not used in development:

```powershell
npm run build
npm --prefix frontend run preview -- --port 5173 --strictPort
```

Port 5173 keeps the address that `CORS_ORIGINS` allows, so stop `npm run dev` first. Keep the API running on its own with `npm --prefix backend run dev`.

## 5. The first system administrator

Staff accounts are created by a system administrator, so the first one is made by hand:

1. Supabase dashboard → **Authentication → Users → Add user → Create new user**. Enter the email and a strong password, and tick **Auto Confirm User**.
2. A profile with no role is made for the new user automatically. Give it the system administrator role in **SQL Editor**:

```sql
update public.profiles
set role = 'system_admin', is_active = true
where email = 'their.email@example.edu';
```

3. Sign in at `/staff/sign-in`. Create every other account in the portal (**Staff accounts**), which gives each person a temporary password to change at their first sign-in.

The database keeps at least one active system administrator: the last one cannot be turned off or given another role.

## 6. Turn off public sign-ups

Only a system administrator should create accounts. In Supabase: **Authentication → Sign In / Providers → Email** (or **Authentication → Settings**), turn off **Allow new users to sign up**. Even if someone signs up, they get a profile with no role and no access, but turning it off keeps the user list clean.

## A new Supabase project

1. Create the project (region: Southeast Asia, Singapore).
2. Run the files in `supabase/migrations/` in order of their names, in **SQL Editor** or with the Supabase CLI (`supabase db push`).
3. Optional: load the sample content with `supabase/seed/sample_data.sql`.
4. Run the database checks in [TESTING.md](TESTING.md).

## Common problems

- **"Invalid server configuration"** when the API starts: a setting in `backend/.env` is missing or has the wrong form. The message names it.
- **The site says it cannot reach OMSU-GUIDE:** the API is not running, or `VITE_API_URL` is wrong, or the site's address is not in `CORS_ORIGINS`.
- **Staff sign-in is not set up:** `VITE_SUPABASE_URL` or `VITE_SUPABASE_PUBLISHABLE_KEY` is empty. Restart `npm run dev` after changing `.env` files.
- **Forgot password emails never come:** see the Resend notes in DEPLOYMENT.md. `npm run check:email -- you@example.com` sends a test.
