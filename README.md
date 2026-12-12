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

Run the available checks with `npm test`, `npm run lint`, and `npm run build`.

## Deploy frontend and backend together on Vercel

The root `vercel.json` groups the Vite frontend and FastAPI backend as Vercel Services in one project and routes `/api/*` to FastAPI. In Vercel, import the repository with the repository root as the project root and select the **Services** application preset. The frontend and backend build as separate services but share one project, deployment, and domain.

Before deploying, add a PostgreSQL database and set `DATABASE_URL` in the Vercel project settings for Production and Preview. Vercel function filesystems are temporary, so the default SQLite database is only for local development and must not be used for deployed accounts. Set `COOKIE_SECURE=true` in Vercel as well; same-origin requests are allowed automatically. If you host the frontend on a separate domain, configure `FRONTEND_ORIGINS` with its exact origin.

After adding these settings, deploy the repository once from Vercel. Subsequent pushes to the connected branch rebuild and deploy both services together.

## Browser-only practice

The student portal includes 50 free practice papers across JEE, quantitative aptitude, logical reasoning, general aptitude, and competitive exams. Student accounts are stored in the configured database. Attempts, warnings, and results are still saved in the current browser's local storage and do not sync between devices.

The timer, answer key, scoring, and warning history are client-side and can be inspected or changed by the user. This is practice software, not a secure assessment system. Local data does not sync to another device and may be cleared by the browser.

Pro prices are illustrative only. There is no checkout, payment verification, paid-paper access, weekly publishing service, or administrator dashboard in this edition. Email verification, password recovery, and login rate limiting are not configured. Do not use this demo for high-stakes exams or expose it publicly with real student data until those safeguards and server-side exam scoring are implemented.

Fullscreen and tab-visibility checks are best-effort browser features; they cannot prevent or reliably prove cheating. Camera preview and optional face-direction estimates require explicit browser permission and stay in the page. Video is not recorded or uploaded. Face-direction checks do not verify identity or eye gaze and may produce false warnings. Users can take the exam without enabling the camera.

## Project layout

```text
public/images/             Local study photography for the landing page
public/models/             Optional face-direction model
backend/
  main.py                  FastAPI app and database-aware health endpoint
  auth.py                  Student registration and cookie-based sign-in
  database.py              Environment-configured SQLAlchemy connection
  requirements.txt         Python backend dependencies
src/
  data/catalog.js          Public landing page and pricing-preview content
  data/localPapers.js      Free practice paper bank
  portal/LocalPortal.jsx   Browser-only exam runner and results
  portal/localExamStore.js Local attempt storage and scoring
  portal/facePose.js       Optional local face-orientation estimate
  portal/portal.css        Practice portal and exam styles
  App.jsx                  Landing page and portal entry
```
