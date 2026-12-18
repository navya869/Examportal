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

Keep database credentials in environment variables; never commit them. Configure `COOKIE_SECURE=true` when serving over HTTPS and `FRONTEND_ORIGINS` as a comma-separated list when hosting the frontend on other origins. The Vite development server proxies `/api` requests to `http://127.0.0.1:8000`. The public landing page only shows sign-in after a student chooses an exam or opens the student portal.

To provision an initial administrator automatically, configure `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the backend environment. Both values are required, and the password must be at least 12 characters. Alternatively, enable registration from the admin sign-in screen by setting a private `ADMIN_REGISTRATION_CODE` of 4 or 5 characters. New admin accounts can use a password of at least 6 characters. The registration endpoint allows five incorrect code attempts per hour before throttling. Keep the code out of source control and share it only with trusted administrators. Successful registration signs in the new administrator. Configure the relevant values in the deployed backend environment as well.

Run the available checks with `npm test`, `npm run lint`, and `npm run build`.

## Deploy frontend and backend together on Vercel

The root `vercel.json` groups the Vite frontend and FastAPI backend as Vercel Services in one project and routes `/api/*` to FastAPI. In Vercel, import the repository with the repository root as the project root and select the **Services** application preset. The frontend and backend build as separate services but share one project, deployment, and domain.

Before deploying, add a PostgreSQL database and set `DATABASE_URL` in the Vercel project settings for Production and Preview. Vercel function filesystems are temporary, so the default SQLite database is only for local development and must not be used for deployed accounts. Set `COOKIE_SECURE=true` in Vercel as well; same-origin requests are allowed automatically. If you host the frontend on a separate domain, configure `FRONTEND_ORIGINS` with its exact origin.

After adding these settings, deploy the repository once from Vercel. Subsequent pushes to the connected branch rebuild and deploy both services together.

## Browser-only practice

The student portal includes 50 free practice papers across JEE, quantitative aptitude, logical reasoning, general aptitude, and competitive exams. Student accounts and submitted result summaries sync to the configured database; in-progress attempts, answers, and warnings remain in the current browser. Attempts created by a signed-in student sync when submitted or the next time that student opens the portal. Older local-only history is not automatically attributed to an account. The Admin Dashboard shows student ranks, pass/fail counts, score history, improvement, and incorrect or skipped questions.

The timer, answer key, and scoring are client-side and can be inspected or changed by the user. Dashboard scores and mistakes are for practice progress reporting, not tamper-resistant or independently verified assessment.

Pro prices are illustrative only. There is no checkout, payment verification, paid-paper access, or weekly publishing service. Email verification, password recovery, and login rate limiting are not configured. Do not use this demo for high-stakes exams or expose it publicly with real student data until those safeguards and server-side exam scoring are implemented.

Fullscreen and tab-visibility checks are best-effort browser features; they cannot prevent or reliably prove cheating. Camera preview and optional face-direction estimates require explicit browser permission and stay in the page. Video is not recorded or uploaded. Face-direction checks do not verify identity or eye gaze and may produce false warnings. Users can take the exam without enabling the camera.

## Project layout

```text
public/images/             Local study photography for the landing page
public/models/             Optional face-direction model
backend/
  main.py                  FastAPI app and database-aware health endpoint
  auth.py                  Student/admin account provisioning and sign-in
  results.py               Submitted results and admin reporting
  database.py              Environment-configured SQLAlchemy connection
  requirements.txt         Python backend dependencies
src/
  data/catalog.js          Public landing page and pricing-preview content
  data/localPapers.js      Free practice paper bank
  portal/LocalPortal.jsx   Browser exam runner and result sync
  portal/localExamStore.js Local attempt storage and scoring
  admin/AdminDashboard.jsx Admin leaderboard and student performance
  portal/facePose.js       Optional local face-orientation estimate
  portal/portal.css        Practice portal and exam styles
  App.jsx                  Landing page and portal entry
```
