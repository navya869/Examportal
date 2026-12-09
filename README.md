# EXAM PORTAL

A responsive examination platform interface with a Supabase-backed student portal, exam runner and administrator workspace.
The public landing page uses a light theme, a five-slide photo-and-quote carousel, and locally stored study photography.

## Run locally

1. Copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the public project URL and publishable/anon key.
3. Apply the migration and deploy the Edge Functions described in [supabase/README.md](./supabase/README.md).
4. Run `npm install` and `npm run dev`.

Use `npm test` for focused behavior tests, `npm run build` for a production bundle, and `npm run lint` for Oxlint.

## Project layout

```text
public/images/             Local study photography for the landing page
src/
  data/catalog.js          Public marketing presentation content
  lib/supabase.js          Browser client (public key only)
  portal/Portal.jsx        Auth, student exam runner and admin workspace
  portal/facePose.js       Local head-orientation estimate for optional warnings
  portal/portal.css        Portal, exam and dashboard styles
  App.jsx                  Landing page and portal entry
  App.css                  Marketing site styles
  index.css                Global styles and accessibility defaults
supabase/
  migrations/              RLS-protected schema and transactional RPCs
  functions/               Razorpay order, verification and webhook handlers
```

Free attempts can be repeated after submission; paid paper attempts are one-time. The database enforces attempt entitlements, answer ownership, timers and server-calculated scores. Student clients cannot read answer keys or write scores. Exam monitoring is disclosed and consent-gated: tab and fullscreen events are recorded, and optional face-direction checks estimate head orientation locally after separate opt-in. Camera footage and audio are not recorded or uploaded. Browser monitoring is best-effort, can produce false warnings, and cannot guarantee against cheating or verify identity.

The Supabase starter content includes free and weekly Pro papers across JEE, quantitative aptitude, logical reasoning, general aptitude and competitive exams. Each seeded paper contains 20 practice questions. Pro papers are scheduled weekly, priced from ₹49 to ₹99, and automatically remain hidden until their week begins. A daily `pg_cron` job creates a randomized 20-question paper from each paid exam's existing question bank when a new week has no scheduled paper; it does not invent new question content. The student portal refreshes at the published paper's weekly expiry, including when a mobile browser returns from the background. Checkout is intentionally disabled in this workspace; the portal shows prices but keeps papers locked until payment setup is complete.

Set `VITE_PAYMENTS_ENABLED=true` only after deploying the payment Edge Functions and configuring server-side Razorpay secrets. Otherwise leave it `false`; the interface displays paid papers as coming soon without attempting checkout.

Seed migrations contain answer keys for database initialization. Keep the source repository private; publishing these migrations publicly would reveal the seeded answers even though the Supabase API protects them.

The Supabase project is configured locally and contains the seeded papers. `.env.local` is ignored and must not be committed. Razorpay credentials, Edge Function secrets, email confirmation settings and production deployment settings remain unconfigured. Never expose a Supabase service-role key or Razorpay secret in `VITE_*` variables.

Optional face-direction monitoring uses the MediaPipe Face Landmarker model from `public/models/face_landmarker.task`; its WASM runtime is downloaded from jsDelivr when a student opts in. The MediaPipe package is Apache-2.0 licensed; see its [upstream license](https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE). Face analysis runs in the browser; camera frames are not sent to Supabase or retained. The check estimates head orientation only, can produce false warnings, and does not verify identity or eye gaze. Apply the attention-monitoring migration before enabling this in production; repeated focus/camera warnings are counted and submitted by the server.
