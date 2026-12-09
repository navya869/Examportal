# EXAM PORTAL

A responsive examination-practice website with local free papers, timed attempts, saved answers, and detailed results.

## Run locally

```sh
npm install
npm run dev
```

Run the available checks with `npm test`, `npm run lint`, and `npm run build`.

## Browser-only practice

The student portal runs without Supabase or another backend. It includes 50 free practice papers across JEE, quantitative aptitude, logical reasoning, general aptitude, and competitive exams. Attempts, warnings, and results are saved in the current browser's local storage. Students can repeat free papers.

The timer, answer key, scoring, and warning history are client-side and can be inspected or changed by the user. This is practice software, not a secure assessment system. Local data does not sync to another device and may be cleared by the browser.

Pro prices are illustrative only. There is no checkout, payment verification, paid-paper access, weekly publishing service, account system, or administrator dashboard in this standalone edition. Do not send payment based on the displayed prices.

Fullscreen and tab-visibility checks are best-effort browser features; they cannot prevent or reliably prove cheating. Camera preview and optional face-direction estimates require explicit browser permission and stay in the page. Video is not recorded or uploaded. Face-direction checks do not verify identity or eye gaze and may produce false warnings. Users can take the exam without enabling the camera.

## Project layout

```text
public/images/             Local study photography for the landing page
public/models/             Optional face-direction model
src/
  data/catalog.js          Public landing page and pricing-preview content
  data/localPapers.js      Free practice paper bank
  portal/LocalPortal.jsx   Browser-only exam runner and results
  portal/localExamStore.js Local attempt storage and scoring
  portal/facePose.js       Optional local face-orientation estimate
  portal/portal.css        Practice portal and exam styles
  App.jsx                  Landing page and portal entry
```
