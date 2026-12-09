# Supabase setup and release checklist

The migration and Edge Functions are implementation files only; they are not deployed until applied to a Supabase project.

## 1. Create and link a Supabase project

Install the Supabase CLI, create a project, then from the repository root:

```powershell
supabase login
supabase link --project-ref <your-project-ref>
supabase db push
```

Set local browser configuration by copying `.env.example` to `.env.local` and filling in the project URL and **publishable/anon key**. Do not use a secret or service-role key in the browser.

The migration creates the profile trigger, exam tables, strict row-level security, transactional RPCs and the `pg_cron` job that submits expired attempts. Confirm the job exists after migration:

Pro papers use INR, are capped at 9,999 paise (₹99.99), and may be published only within a Monday-to-Monday week. The unique exam/week constraint allows one paper per exam per week; expired and future papers are hidden automatically. A follow-up seed migration adds 10 free papers and 10 weekly Pro papers in each of five categories, with 20 original questions per paper. Pro purchase buttons remain disabled in the frontend until payment setup is complete.

```sql
select jobname, schedule, command
from cron.job
where jobname = 'submit-expired-exam-attempts';
```

## 2. Configure Edge Function secrets and deploy

Use the Supabase project secrets store, not `.env.local`, for server credentials:

```powershell
supabase secrets set APP_ORIGIN=https://your-site.example RAZORPAY_KEY_ID=rzp_test_your_key_id RAZORPAY_KEY_SECRET=your_test_secret RAZORPAY_WEBHOOK_SECRET=your_webhook_secret
supabase functions deploy create-razorpay-order
supabase functions deploy verify-razorpay-payment
supabase functions deploy razorpay-webhook
```

Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Verify this in the project environment before deployment. `APP_ORIGIN` must exactly match the browser origin (for local development, use `http://localhost:5173`). The service-role key is used only server-side.

In Razorpay **Test Mode**, configure a webhook pointing to `https://<project-ref>.supabase.co/functions/v1/razorpay-webhook` with the same webhook secret and the `payment.captured` and `payment.failed` events. Use test API keys first. The server verifies the checkout signature and then checks the captured payment with Razorpay before creating an entitlement. The webhook provides a second server-to-server verification path if a browser closes after payment.

## 3. Create the first administrator

Register through the student portal, confirm the email if required by Supabase Auth, then promote the intended account from the Supabase SQL editor using a trusted project-owner session:

```sql
update public.profiles
set role = 'admin'
where lower(email) = lower('admin@example.com');
```

The browser cannot change profile roles. Admin RPCs check the database role independently of the UI; do not make a public registration path that accepts an `admin` role.

## 4. Phase 7 verification checklist

The linked Supabase project now has the migration and starter paper data applied. The public API was checked for the expected published paper counts, sub-₹100 INR prices, and answer-key access protection. Student registration, real exam attempts and scoring, Razorpay checkout, and mobile/admin workflows still require end-to-end testing before launch.

- [ ] Register a student; confirm email; sign in/out; confirm the profile role is `student`.
- [ ] Verify a student cannot call any `admin_*` RPC, change their role, read another user's attempt, read `question_keys`, or write a result/payment.
- [ ] Publish a 10-question free paper; start it, autosave answers, submit, inspect scoring/accuracy, then start a second attempt.
- [ ] Repeat with a 20-question free paper; reject published free papers with any other question count.
- [ ] Start a paid checkout with Razorpay test credentials; verify pending payment does not unlock the paper.
- [ ] Confirm paid papers reject prices of ₹100 or more, require INR and a Monday-based weekly window, and become unavailable at the end of that week.
- [ ] Verify a captured test payment by checkout callback and webhook; confirm the published paid paper unlocks once.
- [ ] Submit the paid attempt and confirm the server rejects a second attempt, including simultaneous start requests.
- [ ] Reload/resume an attempt; test previous/next, review markers, palette, answer clearing and autosave.
- [ ] Wait for expiry and confirm immediate client submission at zero; separately verify `pg_cron` submits an abandoned expired attempt.
- [ ] Test tab-hide/fullscreen warnings, the configured threshold, camera permission denial, camera preview and camera stop. Confirm no camera/media is stored.
- [ ] Check the detailed report, negative marks, unanswered count, percentage and accuracy against known answer fixtures.
- [ ] Test student and admin layouts on mobile and laptop; check Supabase Auth redirect and email settings for both origins.
- [ ] Before production, switch Razorpay credentials only after account verification and repeat all payment checks in the appropriate controlled environment.

## 5. GitHub and Vercel

This workspace currently has no Git repository or configured remote. Do not commit `.env.local` or server secrets. Once the project owner creates a repository and authorizes its publication, push the source and connect that repository to Vercel. Add only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to Vercel's client build environment; set Edge Function and Razorpay secrets in Supabase. Apply the migration and deploy the functions before inviting students. Add a custom domain only after the Vercel deployment and Auth redirect allowlist are configured.
