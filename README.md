# EXAM PORTAL

A responsive examination-practice website with local free papers, timed attempts, saved answers, and detailed results.

## Run locally

Install the frontend dependencies and start the React app:

```sh
npm install
npm run dev
```

In a second terminal, install and start the FastAPI backend from the project root:

```powershell
py -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
backend\.venv\Scripts\python.exe -m uvicorn main:app --app-dir backend --reload --port 8000
```

The backend uses a local SQLite database at `backend\examportal.db` by default. Student registration and sign-in use salted password hashes and an HTTP-only session cookie. To use PostgreSQL, set `DATABASE_URL` in the backend terminal before starting it:

```powershell
$env:DATABASE_URL = "postgresql+psycopg://USER:PASSWORD@localhost:54321/examportal"
```

Keep database credentials in environment variables; never commit them. Configure `COOKIE_SECURE=true` when serving over HTTPS and `FRONTEND_ORIGINS` as a comma-separated list when hosting the frontend on other origins. The Vite development server proxies `/api` requests to `http://127.0.0.1:8000`. The admin sign-in and dashboard are available only at `/admin`; there is no public dashboard link or admin registration form.

Provision the administrator by configuring `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the backend environment. Both values are required, and the initial password must be at least 12 characters. `ADMIN_PASSWORD` is used when the admin account is first created; later password recovery updates the database password without resetting it on each app startup.

Password recovery requires outbound SMTP. Configure `SMTP_HOST`, `SMTP_PORT` (default `587`), `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, and `PUBLIC_BASE_URL` on the backend. `PUBLIC_BASE_URL` must be the trusted HTTPS website URL (for example, `https://your-domain.vercel.app`). Reset links expire after one hour, are stored as hashes, can only be used once, and revoke existing sessions. Recovery requests are limited to one email per account per minute. Configure the same variables locally and on the deployed backend.

Run the available checks with `npm test`, `npm run lint`, and `npm run build`.

## Deploy frontend and backend together on Vercel

The root `vercel.json` groups the Vite frontend and FastAPI backend as Vercel Services in one project and routes `/api/*` to FastAPI. In Vercel, import the repository with the repository root as the project root and select the **Services** application preset. The frontend and backend build as separate services but share one project, deployment, and domain.

Before deploying, add a managed PostgreSQL database and set `DATABASE_URL` in the Vercel project settings for Production and Preview. Use the provider's connection pooler when available. Vercel function filesystems are temporary, so SQLite is only for local development and must not be used for deployed accounts. Set `COOKIE_SECURE=true`, the admin credentials, SMTP settings, and `PUBLIC_BASE_URL` in Vercel as well; same-origin requests are allowed automatically. If you host the frontend on a separate domain, configure `FRONTEND_ORIGINS` with its exact origin.

After adding these settings, deploy the repository once from Vercel. Subsequent pushes to the connected branch rebuild and deploy both services together.

## Browser-only practice

The student portal includes 50 free practice papers across JEE, quantitative aptitude, logical reasoning, general aptitude, and competitive exams. Student accounts and submitted result summaries sync to the configured database; in-progress attempts, answers, and warnings remain in the current browser. Attempts created by a signed-in student sync when submitted or the next time that student opens the portal. Older local-only history is not automatically attributed to an account.

At `/admin`, an authenticated administrator can review paginated student performance and recent attempts, verified Razorpay purchases and revenue totals, free/paid attempt totals, and anonymous visitor/visit counts. Visitor analytics use a random first-party cookie; IP addresses and visitor identities are not stored. Paper edits, drafts, and scheduled publications are stored in the database; scheduled papers become available to students automatically at the selected time. A student only receives paid-paper overrides for formats they purchased.

The timer, answer key, and scoring are client-side and can be inspected or changed by the user. Dashboard scores and mistakes are for practice progress reporting, not tamper-resistant or independently verified assessment.

Pro prices are illustrative. Payment verification is server-checked through Razorpay. Password recovery requires the SMTP configuration above. The app has not been load-tested to certify 1,000 simultaneous users: actual capacity depends on Vercel function limits, database size and connection pooler, and the email/payment providers. Run a production-like load test and configure provider rate limits/monitoring before promising that capacity. Do not use browser-scored practice results for high-stakes assessment.

Fullscreen and tab-visibility checks are best-effort browser features; they cannot prevent or reliably prove cheating. Camera preview and optional face-direction estimates require explicit browser permission and stay in the page. Video is not recorded or uploaded. Face-direction checks do not verify identity or eye gaze and may produce false warnings. Users can take the exam without enabling the camera.

## Project layout

```text
public/images/             Local study photography for the landing page
public/models/             Optional face-direction model
backend/
  main.py                  FastAPI app and database-aware health endpoint
  auth.py                  Student/admin account provisioning and sign-in
  results.py               Submitted results, paginated admin reports, and payment reporting
  papers.py                Database-backed paper editing and scheduled publishing
  analytics.py             Anonymous visitor counts
  database.py              Environment-configured SQLAlchemy connection
  requirements.txt         Python backend dependencies
src/
  data/catalog.js          Public landing page and pricing-preview content
  data/localPapers.js      Free practice paper bank
  portal/LocalPortal.jsx   Browser exam runner and result sync
  portal/localExamStore.js Local attempt storage and scoring
  admin/AdminDashboard.jsx Admin reporting, payments, and paper scheduling
  portal/facePose.js       Optional local face-orientation estimate
  portal/portal.css        Practice portal and exam styles
  App.jsx                  Landing page and portal entry
```
