# AEVORO AI Skin Intelligence

Customer portal and skin record system for AEVORO. The public website (`public/index.html`, `stage.js`, `lib/`) is served unchanged at `/`. The portal lives under `/signup`, `/login`, `/register` and `/portal`.

Plan and decisions: see the AEVORO AI Skin Intelligence plan document shared in the project.

## Phase 1 (this version)

- Sign-up with email confirmation, then registration with required age (18+) and separate consents.
- Automatic, never-reused Customer ID (`AEVORO-000001`).
- Login with optional two-step sign-in (authenticator app).
- Profile editing saved as new versions; older reports keep the details from the day they were made.
- Consent changes and account deletion requests.
- Full database for later phases: assessments, photos, metrics, reports, recommendation rules, audit log, retention.
- No skin analysis yet. When it arrives, development results are labelled DEMO DATA.

## Customer record rules enforced by the database

| Rule | How |
| --- | --- |
| Unique Customer ID | Sequence-backed code, unique, never reused after deletion |
| Age at every assessment | Copied from the profile when the assessment is created and never changed |
| Never overwrite assessments | Insert-only; a completed assessment can't be edited, even by the service role |
| History survives profile edits | Profiles are versioned; assessments keep their own name and age |
| Customers see only their own data | Row-level security on every table; writes go through checked functions |
| Deletion and retention | Requests are recorded; deletion runs only through `execute_deletion`, which leaves an anonymous audit entry |
| No unsupported claims | Metrics such as hydration, collagen and elastin are refused by a database constraint |

## Run locally

Needs Node 22+ and Docker.

```bash
npm install
npm run db:start          # local Supabase (Postgres, Auth, Storage, Mailpit)
cp .env.example .env.local # then paste the keys printed by db:start
npm run db:reset          # apply migrations and seed
npm run dev               # http://localhost:3000
```

Confirmation emails go to Mailpit at http://127.0.0.1:54324.

## Tests

```bash
npm test                  # database rules and validation (local Supabase only)
npm run build && npm start &
npm run test:e2e          # sign-up to deletion request in a real browser, phone and desktop sizes
```

The database tests refuse to run against anything but the local stack.
