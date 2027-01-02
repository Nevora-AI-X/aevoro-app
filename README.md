# AEVORO AI Skin Intelligence

Customer portal and skin record system for AEVORO. The public website (`public/index.html`, `stage.js`, `lib/`) is served unchanged at `/`. The portal lives under `/signup`, `/login`, `/register` and `/portal`.

Plan and decisions: see the AEVORO AI Skin Intelligence plan document shared in the project.

## How it runs

- **Pages** are plain files (`next build` writes them to `out/`), served by Cloudflare's free plan (`wrangler.jsonc`, `public/_headers`). No code runs there and no client data passes through it.
- **Data** goes straight between the browser and Supabase as the signed-in person. Row-level security and checked database functions decide what they may read and write.
- **Private work** runs in four Supabase Edge Functions (`functions/`, bundled into `supabase/functions/` by `npm run build:functions`): `scan` (photo clean-up, AI analysis, saving), `report` (the sealed PDF), `account` (photo links, clinic administration, deletion) and `daily` (the daily job). Only they hold the full-access key. The app asks for them to run in the United States (`x-region`).
- **The daily job** is started by the database's own clock (`start_daily_job`, 10:00 in Malaysia).
- Supabase's free plan gives each running copy of a function 2 seconds of computing time, shared by all the requests it is handling. So a copy does one scan photo or one report at a time (`src/lib/one-at-a-time.ts`), refuses others with 503, and the pages send those again by themselves (`src/lib/retry.ts`). Longer PDFs (the insights and the therapist sheet) are made in the viewer's browser.

## Phase 1

- Sign-up with email confirmation, then registration with required age (18+) and separate consents.
- Automatic, never-reused Customer ID (`AEVORO-000001`).
- Login with optional two-step sign-in (authenticator app).
- Profile editing saved as new versions; older reports keep the details from the day they were made.
- Consent changes and account deletion requests.
- Full database for later phases: assessments, photos, metrics, reports, recommendation rules, audit log, retention.

## Phase 2

- Guided skin photo: front camera with an oval guide and live checks, or a chosen photo.
- Photo checks in the browser with MediaPipe Face Landmarker: exactly one face, centred, straight, eyes open, sharp, and well lit. A poor photo is refused with a plain reason. These checks judge the photo only; they do not analyse skin.
- Age confirmed at every scan; a changed age is saved as a new profile version first.
- The photo is re-encoded on the server with all metadata (EXIF, GPS) removed and stored privately. Customers see it only through short-lived signed links.
- Skin engines sit behind one adapter (`src/lib/engines`). Two are connected:
  - **Claude Haiku 5.5 (Anthropic)** runs once `ANTHROPIC_API_KEY` is set (`SKIN_ENGINE=demo` or `claude` overrides the choice). It receives a smaller crop of the face only, never the name, age or contact details, and answers in a fixed format: for each sign, few, some or more visible signs, or "unclear". There is no free text, so it can't name conditions, diagnose or suggest treatments. Results are shown as "AI observations", as levels, never as scores, with notes on the light, make-up, filters and focus the model saw.
  - The **DEMO DATA** engine makes test numbers when no key is set, and every screen and record marks them DEMO DATA.
- AI analyses are free for clients within a monthly limit each (`monthly_ai_scan_limit` in `retention_settings`, 5 by default), and all AI analysis stops for the month once the app's spending cap is reached (`monthly_ai_budget_cents`, US$5 by default). Both are checked in the database before any paid call (`ai_allowance`), and every paid call's tokens and cost are recorded in `ai_usage`, which only the server can read. Clinic photos count towards the cap only.
- One scan becomes one complete assessment in a single database transaction (`record_assessment`), or nothing is saved. If the engine is down, the customer sees a calm retry and no record exists.
- Only measurements the engine really supports are stored or shown. Skin age stays off unless `NEXT_PUBLIC_SHOW_SKIN_AGE=true`. No overall score is shown unless the engine provides one.
- Results page with the facial map.

## Phase 3

- Every completed assessment gets exactly one PDF report (`src/lib/report`), made right after the scan from stored data only: cover, A overall, B facial map, C individual concerns, D recommendations, E Meet VYRA, F summary.
- The report keeps the name, age and concerns from the day of the scan. Later profile edits never change it, and the stored PDF is never regenerated or replaced.
- Every page carries the engine name and version, the photo check result and "not a medical diagnosis". DEMO DATA reports are watermarked on every page.
- An engine score is shown only if the engine gives one. Recommendations and care priorities stay empty until a qualified professional approves the rules. Section E only suggests talking to a clinic professional about VYRA; it never recommends a treatment or setting.
- PDFs are stored privately with a SHA-256 fingerprint. Downloads go through the app, which checks the customer's access and the fingerprint first.
- Report history page (`/portal/reports`) and a Download PDF button on each result.
- Fonts (Space Grotesk, Inter, IBM Plex Mono) are embedded from `assets/fonts` under the SIL Open Font Licence.

## Phase 4 (this version): treatment records and comparisons

- A customer links their clinic by entering the clinic's code in their profile, which turns on clinic sharing. They can stop sharing at any time.
- Clinic professionals have their own area at `/clinic`. Two-step sign-in is required for every staff account, and the database itself refuses staff access to customer data without it. Every time a professional opens a client's record, an analysis or a PDF, the audit log records it.
- A professional records each treatment visit: the treatment (VYRA or another treatment), date, areas and notes. The database numbers the visits of each treatment (session 1, 2, ...). Visits are never edited or deleted; a mistake is marked "entered in error" with a reason and stays in the history.
- At a visit the professional takes a photo before and after the treatment. Each photo is a normal skin analysis with its own PDF, which names the visit on its cover. The client confirms their age at every photo.
- Any two analyses can be compared side by side (`/portal/compare`, and from each visit). A change (in score, or between levels) is shown only when both photos were read by the same engine version and taken in similar light and head position, and the AI saw no heavy make-up or filter; otherwise the pair is marked not comparable. Photos chosen from a device or taken straight after a treatment carry a caution. Nothing calls a change an improvement.
- Customers see every visit, its photos and its comparison under Treatments.

## Clinic access

- Nobody can sign up as a professional. AEVORO's administrator (staff role `super_admin`, two-step sign-in required) adds each clinic at `/admin` after it buys.
- Adding a clinic makes its clinic code and a one-time link for its first professional. The link works once, for 7 days, and only its SHA-256 fingerprint is stored. No email is sent: the administrator passes the link on. Opening the link changes nothing until the professional chooses a password, so message previews can't use it up.
- The administrator can invite more professionals, and switch a clinic or one professional off and on. Switching off is checked by the database on every request, so it takes effect at once, even for someone already signed in. No records are deleted. Every change is in the audit log.
- The first administrator is set directly in the database: insert a `clinic_users` row with the role `super_admin` for an existing account.

## Password reset emails

- `/forgot-password` asks Supabase Auth to email a link. The email is `supabase/templates/recovery.html`; the hosted project needs the same HTML pasted into Authentication > Emails, and a custom SMTP service (Supabase's own sends only to its team members).
- The link opens `/reset-password?token_hash=…`. Opening it changes nothing: it is used up only when the new password is sent, so it works on any device and mail scanners can't spend it.
- An account with two-step sign-in must also enter its authenticator code. Saving a new password signs out every other device.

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
| Treatment records are permanent | Insert-only; the only change allowed is marking a visit as entered in error, once |
| Staff need two-step sign-in | Staff rights in row-level security require an aal2 session |

## Run locally

Needs Node 22+ and Docker.

```bash
npm install
npm run db:start          # local Supabase (Postgres, Auth, Storage, Mailpit, Edge Functions)
cp .env.example .env.local # then paste the keys printed by db:start
npm run db:reset          # apply migrations and seed
npm run build:functions   # bundle the server functions; restart Supabase after changing them
npm run dev               # http://localhost:3000
```

Confirmation emails go to Mailpit at http://127.0.0.1:54324.

## Tests

```bash
npm run build:functions && npm test  # rules, validation and the server functions (local Supabase only)
npm run build && npm start &  # serves the built files as Cloudflare does
npm run test:e2e          # sign-up to deletion request in a real browser, phone and desktop sizes
node tests/e2e/scan-flow.cjs  # guided capture, refused photos, DEMO DATA results, PDF reports
node tests/e2e/admin-flow.cjs      # admin adds a clinic, one-time link, switching access off and on
node tests/e2e/password-reset.cjs     # reset email, link on another device, two-step accounts, used links
node tests/e2e/treatment-flow.cjs  # clinic link, staff two-step sign-in, visits, before/after photos, comparisons
# The Claude engine against a local stand-in for the Anthropic API (no network, key or cost):
PORT=8799 node tests/e2e/mock-anthropic.cjs &
# in supabase/functions/.env: SKIN_ENGINE=claude, ANTHROPIC_API_KEY=test-key-not-real,
# ANTHROPIC_BASE_URL=http://host.docker.internal:8799, then restart Supabase
node tests/e2e/ai-scan.cjs    # AI observations as levels, photo notes, PDF, comparison, monthly limit
```

`scan-flow.cjs` needs test photos in `FACES_DIR` (portrait.jpg, dark.jpg, blurry.jpg, noface.jpg, hands.jpg, and camera.y4m and hands.y4m videos). portrait.jpg is a drawn face: `python3 tests/e2e/make-test-face.py portrait.jpg` (no real person's photo). hands.jpg is MediaPipe's public hand sample photo (`woman_hands.jpg`), and hands.y4m is a camera video made from it. `website-scan.cjs` tests the marketing website's simple scan at `/` and also needs far.y4m (the face small in the picture) and side.y4m (the face off to one side). `website-network.cjs` records every request the free scan makes and fails if a photo or anything else leaves the browser. They are not committed. To rehearse an engine outage, set `AEVORO_DEMO_ENGINE=down` in `supabase/functions/.env` and run the script with `ENGINE_DOWN=1`.

## Put it live

1. Run new files in `supabase/migrations` on the Supabase project.
2. Set the functions' secrets there (listed in `.env.example`).
3. Run the "Put the app live" workflow on GitHub (`.github/workflows/deploy.yml`). It needs two repository secrets: `SUPABASE_ACCESS_TOKEN` and `CLOUDFLARE_API_TOKEN`.
4. Once only: store the project's address so the daily job starts: `select vault.create_secret('https://<project>.supabase.co', 'project_url');`

## Website enquiry form

`supabase/functions/enquiry` receives the form on aevoroscience.com and emails it to info@aevoroscience.com. It stores nothing about the sender. Deploy it to Supabase with "Verify JWT" off, and set one Edge Function secret, `ENQUIRY_SMTP_PASSWORD` (the mailbox's password). `claim_enquiry_slot` in the database allows at most 10 enquiries an hour, so they can't use up the mailbox's limit for password resets.

The same function runs the website newsletter. Someone who joins gets one personal code by email, for 6% off VYRA (never cartridges) on a first order, valid for 12 hours after the email. An address never gets a second code or more time. `newsletter_subscribers` keeps the address, the code and what they agreed to. At most 6 of these emails leave an hour, and one a day per address. When an order list arrives with a code, the email says if the code is real, whose it is and if it came with an earlier list. Send newsletters only to the addresses in the `newsletter_recipients` view (confirmed, and not stopped), each with its own stop link: `https://aevoroscience.com/#stop=<stop_token>`.

## Third-party components

- MediaPipe Tasks Vision and the Face Landmarker model (Apache-2.0), served from this site, used only for photo checks in the browser.
- The Anthropic TypeScript SDK (MIT) for the Claude engine.
- React-pdf (MIT) for the PDF reports; Space Grotesk, Inter and IBM Plex Mono (SIL Open Font Licence, licences in `assets/fonts`).

The database tests refuse to run against anything but the local stack.
