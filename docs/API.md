# API

The OMSU-GUIDE REST API is in `backend/`, built on Express 5. Every path below starts with `/api/v1`. Requests and answers are JSON, except document uploads, which are `multipart/form-data`.

## Conventions

**Success.** The answer has a `data` field and, for lists and actions, a `meta` field:

```json
{ "data": [ ... ], "meta": { "page": 1, "page_size": 25, "total": 42, "total_pages": 2 } }
```

Actions such as submitting or publishing add `meta.message`, a sentence the client shows as it is (the web client translates it).

**Lists** take `page` (from 1) and `page_size` (1 to 100, default 25) where they are paged, plus their own filters, such as `q` for a search.

**Errors** have an `error` field with a code, a sentence, and sometimes a list of problems per field:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Some details need attention.", "details": [{ "field": "program_code", "message": "Program code is required." }] } }
```

| Status | Codes |
|---|---|
| 400 | `VALIDATION_ERROR`, `BAD_REQUEST`, `BAD_JSON`, `BAD_UPLOAD`, `INVALID`, `INVALID_REFERENCE` |
| 401 | `UNAUTHENTICATED` |
| 403 | `FORBIDDEN`, `ACCOUNT_INACTIVE`, `PASSWORD_CHANGE_REQUIRED` |
| 404 | `NOT_FOUND` |
| 409 | `CONFLICT`, `DUPLICATE`, `IN_USE` |
| 413 | `PAYLOAD_TOO_LARGE`, `FILE_TOO_LARGE` |
| 422 | `WEAK_PASSWORD` |
| 423 | `LOCKED` (a published or submitted record that only the review workflow may change) |
| 429 | `RATE_LIMITED` |
| 500, 502, 503 | `INTERNAL`, `DATABASE_ERROR`, `AUTH_ERROR`, `SERVICE_UNAVAILABLE` |

**Request limits** are counted per internet address, sized for whole computer labs that share one:

| Limit | Requests |
|---|---|
| All public requests | 9,000 per 15 minutes |
| Search | 300 per minute |
| Interest check results | 600 per 15 minutes |
| AI questions | 300 per 15 minutes |
| Feedback | 20 per 15 minutes |
| Password emails and resets | 20 per 15 minutes |
| All staff requests | 3,000 per 15 minutes |

**Caching.** Public answers may be cached by the browser and kept for offline reading by the service worker. Staff answers are sent with `Cache-Control: no-store`.

## Public endpoints (no sign-in)

They read with the publishable key, so the database's Row Level Security shows only published records.

| Method and path | What it returns or does |
|---|---|
| `GET /health` | Status, uptime, whether staff features are set up, and how visitors are told apart |
| `GET /site` | Site name, campus, disclaimer, contact details, `has_sample_data` and `ai_answers` |
| `GET /home` | What the home page shows |
| `GET /departments`, `GET /departments/:code` | Academic departments, and one with its programs |
| `GET /programs`, `GET /programs/:code` | Published programs, and one program in full |
| `GET /programs/:code/curriculum` | A program's curriculum by year and term, with requisites. `?version=<id>` picks another version, such as an archived one |
| `GET /curricula` | Published and archived curriculum versions |
| `GET /compare?programs=` | Two or three programs side by side (codes, comma separated) |
| `GET /subjects`, `GET /subjects/:id` | Subjects, and one with the curricula that use it |
| `GET /careers` | Career pathways |
| `GET /search?q=` | Search across programs, subjects, careers and public information |
| `GET /announcements`, `GET /glossary`, `GET /faqs`, `GET /links`, `GET /directory` | Public information |
| `GET /documents/:id/download` | A short-lived link to a verified, public document. `?download=true` asks to save it |
| `GET /assessment` | The interest check's questions and answers |
| `POST /assessment/results` | Program suggestions for a set of answers. Nothing is saved |
| `POST /feedback` | A visitor's report that something looks wrong |
| `POST /assistant/ask` | An answer from published information; written by Gemini only when AI answers are on and the visitor said they are 18 or older |
| `POST /password/forgot` | Emails a one-time link to an active staff account. Always answers the same way, so it does not tell who has an account |
| `POST /password/reset` | Sets a new password with that link's token |

## Staff endpoints (`/admin/…`)

Each request needs `Authorization: Bearer <Supabase access token>` of an active staff account. The web client gets the token when staff sign in with Supabase Auth. Until a temporary password is changed, only the `/admin/me` routes work. Roles are checked here, and again in the database.

| Path | Methods | Who |
|---|---|---|
| `/admin/me` | `GET`, `PATCH` (name), `POST /admin/me/password` | Every staff member |
| `/admin/dashboard` | `GET` | Every staff member |
| `/admin/programs`, `/admin/subjects`, `/admin/careers` | `GET`, `POST`, `GET/PATCH/DELETE /:id`, `POST /:id/submit`, `POST /:id/archive`, `POST /:id/restore` | Writing: department representatives (own department) and content administrators. Archive and restore: content administrators |
| `/admin/curricula` | `GET`, `POST`, `GET/PATCH/DELETE /:id`, `POST /:id/clone`, `POST /:id/submit`, `POST /:id/archive`, `POST /:id/restore` | As above |
| `/admin/curricula/:id/entries` | `POST`, `PATCH/DELETE /:entryId`, `POST /:entryId/requisites`, `DELETE /:id/requisites/:requisiteId` | As above, while the version is a draft |
| `/admin/reviews` | `GET`, `GET /:id`, `POST /:id/start`, `/approve`, `/reject`, `/publish`, `/withdraw`, `/revise` | Reviewing and publishing: content administrators, never on their own submission. Withdraw and revise: the department |
| `/admin/documents` | `GET`, `POST` (upload), `GET/PATCH/DELETE /:id`, `GET /:id/url`, `POST /:id/verify`, `POST /:id/reject`, `PATCH /:id/visibility` | Upload: academic editors. Verify, return and visibility: content administrators |
| `/admin/readings` | `GET`, `POST` (start an AI reading), `GET/PATCH/DELETE /:id`, `POST /:id/apply` (make the draft curriculum) | Academic editors |
| `/admin/announcements`, `/admin/faqs`, `/admin/glossary`, `/admin/links`, `/admin/directory` | `GET`, `POST`, `GET/PATCH/DELETE /:id` | Content administrators |
| `/admin/departments` | Same | Content and system administrators |
| `/admin/assessment` | `GET`; `/categories`, `/questions` and `/options` each with `GET`, `POST`, `GET/PATCH/DELETE /:id`; `PUT /options/:id/weights`, `PUT /programs/:id/categories` | Read: staff. Change: content administrators |
| `/admin/feedback` | `GET`, `PATCH /:id` | Content and system administrators |
| `/admin/audit-logs` | `GET`, `GET /:id` | Content and system administrators |
| `/admin/users` | `GET`, `POST`, `PATCH /:id`, `POST /:id/reset-password` | System administrators |
| `/admin/settings` | `GET`, `PATCH` | Read: staff. Change: system administrators |
| `/admin/sample-data` | `GET`, `POST /verify` | Read: staff. Mark as official: content administrators |

The routes are in `backend/src/routes/`. The request rules (zod schemas) are in `backend/src/validators/`, and they are the exact reference for the fields each request takes.
