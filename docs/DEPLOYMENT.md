# Deployment

How to put OMSU-GUIDE online, in order. Each service has a free plan that is enough for one campus. Keep the keys in each service's own settings: never in Git, and never in a file in this repository.

| Part | Service | Address it gets |
|---|---|---|
| Database, staff sign-in, files | Supabase | `https://<ref>.supabase.co` |
| API (`backend/`) | Render | `https://omsu-guide-api.onrender.com` (or similar) |
| Web client (`frontend/`) | Vercel | `https://omsu-guide.vercel.app` (or similar) |
| Password emails | Resend | |
| AI (optional) | Google Gemini API | |

Before you start, the code must be on GitHub (or GitLab or Bitbucket), since Render and Vercel deploy from a repository.

## 1. Supabase

The project `omsu_guide` (ref `jdpmtjpzvxeqemzswpyr`) already has all 13 migrations. For a new project, follow "A new Supabase project" in [SETUP.md](SETUP.md).

1. **Keys.** Project Settings → API Keys. You need the Project URL, the publishable key and the secret key. The secret key goes only to Render.
2. **Sign-ups off.** Authentication → turn off **Allow new users to sign up** (see SETUP.md, step 6).
3. **URLs.** Authentication → URL Configuration: set **Site URL** to the Vercel address (step 3 below), and add it under **Redirect URLs**. The API builds the "Forgot password" links itself from `WEB_URL`, so these only matter for Supabase's own emails.
4. **First administrator.** SETUP.md, step 5.
5. **Advisors.** Advisors → Security and Performance should show no errors.

The free plan pauses a project after a week with no activity. A paused project can be restored from the dashboard.

## 2. Render (the API)

The repository has a Blueprint, `render.yaml`, for the API.

1. On Render, choose **New → Blueprint** and pick the repository. Render reads `render.yaml` and creates the web service `omsu-guide-api` (free plan, Singapore, root directory `backend`, health check `/api/v1/health`).
2. Render asks for the values marked `sync: false`:

| Name | Value |
|---|---|
| `SUPABASE_URL` | The Supabase Project URL |
| `SUPABASE_PUBLISHABLE_KEY` | The publishable key |
| `SUPABASE_SECRET_KEY` | The secret key |
| `CORS_ORIGINS` | The Vercel address, for example `https://omsu-guide.vercel.app`. Add `https://omsu-guide-*.vercel.app` for Vercel preview deployments if you want them to work. If you do not have the Vercel address yet, put a placeholder and change it after step 3 |
| `WEB_URL` | The Vercel address again |
| `RESEND_API_KEY`, `EMAIL_FROM` | See step 4. Leave empty for now if needed |
| `GEMINI_API_KEY` | See step 5. Leave empty to keep AI off |

The Blueprint already sets `NODE_ENV=production`, `NODE_VERSION=24`, `TRUST_PROXY=1` and `CLIENT_IP_HEADER=cf-connecting-ip`. The last two let the request limits tell visitors apart: Render puts one proxy in front of the API, and that proxy names the visitor's address in the `cf-connecting-ip` header.

3. After the first deploy, open `https://<your-service>.onrender.com/api/v1/health`. It should show `"status": "ok"`, `"staff_features": true` and `"visitor_address": "cf-connecting-ip"`. If it shows `"connection"`, check the two proxy settings.

**About the free plan:** the service sleeps after 15 minutes without requests, and the next request waits about a minute while it starts again. The site tells visitors "The server is waking up" while they wait. The free plan gives 750 hours a month, enough for this one service to run all month. No keep-alive ping is set up.

To change a setting later: the service → Environment. Render restarts the service after a change.

## 3. Vercel (the web client)

1. On Vercel, choose **Add New → Project** and import the repository.
2. Set **Root Directory** to `frontend`. The framework (Vite), build command and output folder come from `frontend/vercel.json`.
3. Add these Environment Variables (for Production, and for Preview if you use it):

| Name | Value |
|---|---|
| `VITE_API_URL` | The Render address plus `/api/v1`, for example `https://omsu-guide-api.onrender.com/api/v1` |
| `VITE_SUPABASE_URL` | The Supabase Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The publishable key (never the secret key) |

4. Deploy. `vercel.json` already sends every address to the single-page app, keeps `/sw.js` from being cached, caches `/assets` for a year, and adds security headers.
5. Put the final Vercel address into Render's `CORS_ORIGINS` and `WEB_URL`, and into Supabase's Site URL.

`VITE_` values are built into the site. After changing one, deploy again (Deployments → Redeploy).

## 4. Resend (password emails)

1. Make an API key at https://resend.com/api-keys and put it in Render's `RESEND_API_KEY`.
2. Until you verify a domain, Resend sends only to the email address of the Resend account owner, from `onboarding@resend.dev`. That is enough to test, not to use.
3. To email every staff member: Resend → Domains → add a domain the university owns (for example a subdomain), add the DNS records Resend shows, and wait until it says Verified. Then set `EMAIL_FROM` to an address on it, such as `OMSU-GUIDE <no-reply@guide.example.edu.ph>`.
4. Test from your computer with the same settings in `backend/.env`: `npm run check:email -- you@example.com`.

The link in a password email works once, within 1 hour. A system administrator can always set a temporary password instead.

## 5. Gemini (optional AI)

1. Make a key at https://aistudio.google.com/apikey and put it in Render's `GEMINI_API_KEY`. See your free limits at https://aistudio.google.com/rate-limit.
2. Test from your computer: `npm run check:ai`.
3. AI answers for visitors stay **off** until a system administrator turns them on in **Site settings**. Google's terms allow Gemini only for people 18 or older, and not in apps likely used by minors. Many visitors are senior high school students, so ask the university first. On the free plan, Google may read what is sent.
4. AI reading of curriculum files works for staff as soon as the key is set.

**Models:** `GEMINI_MODEL` lists models tried from left to right. `gemini-3.1-flash-lite` shuts down on **2027-05-07**; remove it from `GEMINI_MODEL` before then, or replace it with a newer model from https://ai.google.dev/gemini-api/docs/models and run `npm run check:ai`.

## 6. After going live

- Open the site and a curriculum, switch to Tagalog, try the search and the interest check.
- Sign in at `/staff/sign-in` as the first system administrator, and create the staff accounts.
- Replace or verify the sample content (**Sample content** in the portal), then run `supabase/seed/remove_sample_data.sql` in the Supabase SQL Editor for anything left.
- From your computer, with `backend/.env` pointing to the same project: `npm run check:database` and `npm run check:access`.

## Updating

Push to the branch Render and Vercel watch, and both deploy again. For a database change, add a new file to `supabase/migrations/` and apply it to the project before deploying the code that needs it. Then run `npm run check:database`.
