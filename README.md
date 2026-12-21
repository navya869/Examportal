# EXAM PORTAL

A responsive examination-practice website with account-backed timed attempts, saved answers, and detailed results.

## Run locally

Install the frontend dependencies and start Vite from the repository root:

```sh
npm install
npm run dev
```

In a second terminal, install and start the Express backend:

```powershell
Set-Location backend
npm install
# Configure backend\.env with MONGODB_URI and JWT_SECRET.
npm run dev
```

The backend reads `MONGODB_URI`, `JWT_SECRET`, and optional `PORT` from `backend\.env` (the default port is 5000). Keep credentials out of source control. The root Vite configuration proxies `/api` requests to `http://localhost:5000`.
The Express server starts even if MongoDB is temporarily unavailable and retries the connection every 10 seconds. While disconnected, database-backed API requests return JSON `503` responses; check `http://localhost:5000/api/health` for database status.

To create or promote an administrator account, run this from `backend\`:

```powershell
npm run admin:create
```

The command prompts for an email. It creates a new admin with a hidden, hashed password, or asks you to confirm promotion of an existing account while preserving its current password.

Password recovery requires SMTP settings in `backend\.env`: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, and `PUBLIC_BASE_URL`. For local development, set `PUBLIC_BASE_URL` to `http://127.0.0.1:5173`; production must use the trusted HTTPS site URL. Without these settings, recovery returns an unavailable response. Reset tokens are stored as hashes, expire after one hour, are single-use, and requests are limited to one email per account per minute.

The admin dashboard screen is available at `/admin` for accounts with the `admin` role. The Express backend implements student performance, activity, paper editing, and metric-detail APIs. Payment reports and checkout are not implemented, so those metrics remain unavailable.

Run frontend checks with `npm test`, `npm run lint`, and `npm run build`; run backend checks from `backend\` with `npm test`.

## Deployment

The checked-in `vercel.json` still points to a legacy FastAPI/Supabase backend and does not match the current Express/MongoDB implementation. Do not use that configuration to deploy this version. A production deployment must run the Vite frontend and Node/Express backend, configure `MONGODB_URI`, `JWT_SECRET`, and any SMTP settings in the backend environment, and route same-origin `/api` requests to Express. The Vite proxy in `vite.config.js` is for local development only.

## Account-backed practice

The student portal includes 50 free practice papers across JEE, quantitative aptitude, logical reasoning, general aptitude, and competitive exams. Student attempts, selected answers, review marks, focus warnings, result summaries, profile preferences, bookmarks, recent papers, and study plans are saved to MongoDB under the authenticated account. Login, logout, portal entry/exit, paper views, question-answer changes, submissions, and paper edits are recorded as activity events. On first sign-in, older local attempts with a matching student account ID and preferences with a matching account email are imported once. Unmatched attempts are left untouched rather than attributed to a different account.

At `/admin`, an authenticated administrator can review paginated student performance, mistakes, and each student's login-to-exit activity timeline. Paper edits, drafts, and scheduled publications are stored in MongoDB; scheduled papers become available to students automatically at the selected time. Payment orders and purchase reporting are not implemented by the current Express backend, so payment metrics are intentionally unavailable.

The timer, answer key, and scoring are client-side and can be inspected or changed by the user. Dashboard scores and mistakes are for practice progress reporting, not tamper-resistant or independently verified assessment. Passwords and JWTs are not included in activity records. Optional camera preview and face-direction analysis stay in the page; camera video or biometric data is not uploaded or stored.

Pro prices are illustrative. Payment checkout and verification are not implemented by the current backend. Password recovery requires the SMTP configuration above. The app has not been load-tested to certify 1,000 simultaneous users: actual capacity depends on hosting limits, database size and connection pooler, and the email provider. Run a production-like load test and configure provider rate limits/monitoring before promising that capacity. Do not use browser-scored practice results for high-stakes assessment.

Fullscreen and tab-visibility checks are best-effort browser features; they cannot prevent or reliably prove cheating. Camera preview and optional face-direction estimates require explicit browser permission and stay in the page. Video is not recorded or uploaded. Face-direction checks do not verify identity or eye gaze and may produce false warnings. Users can take the exam without enabling the camera.

## Project layout

```text
public/images/             Local study photography for the landing page
public/models/             Optional face-direction model
backend/
  config/db.js             MongoDB connection
  controllers/              Authentication and password recovery
  middleware/               Cookie JWT and role authorization
  models/                   Users, attempts, sessions, activity, and papers
  routes/                   Authentication, student persistence, and admin APIs
  scripts/createAdmin.js    Terminal admin provisioning
src/
  data/catalog.js          Public landing page and pricing-preview content
  data/localPapers.js      Free practice paper bank
  portal/LocalPortal.jsx   Exam runner and account persistence
  portal/localExamStore.js Scoring and practice progress calculations
  admin/AdminDashboard.jsx Admin reporting, payments, and paper scheduling
  portal/facePose.js       Optional local face-orientation estimate
  portal/portal.css        Practice portal and exam styles
  App.jsx                  Landing page and portal entry
```
