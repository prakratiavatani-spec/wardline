# PRD: DischargeFlow (v3, prototype)

**Version:** 3.0 · **Date:** 6 December 2026 · **Status:** Ready to build (prototype)
**Type:** Self-initiated portfolio prototype. Synthetic data only. No hospital partner.
**Owner:** Prakrati Avatani (designer and builder)

> **Note to Claude Code:** Build exactly what is in scope, in the order of the milestones (Section 14). Ask before adding anything out of scope. Keep code simple and readable: the owner is a designer learning to build and must be able to explain every part. After each milestone, summarise in plain words what you built and how it works.
>
> **Design references:** the owner will place reference images in `/references`. Treat them as the mood board for look and feel (colour, spacing, type, card style, dashboard layout). Follow the structure and behaviour in this PRD; borrow the visual language from the references. If a reference conflicts with the accessibility rules in Section 9, the accessibility rules win.

---

## 1. Problem

In Indian hospitals, a patient is often "ready to go" hours before they actually leave. After the doctor advises discharge, a chain of people must each finish a step: the nurse executes discharge orders, a summary executive prepares the discharge summary, billing prepares the final bill, the TPA desk gets insurance approval, pharmacy issues medicines and returns, and security issues the gate pass.

Nobody sees the whole chain at once. Each team works in its own queue, and staff chase each other by phone, WhatsApp or walking over. A discharge advised at 10 am can leave at 4 pm while the family waits and a new patient waits for the bed.

**Core insight:** discharge delay on the day is a **coordination problem between people**, not a medical one. The steps are known; what's missing is a shared view of who is holding what, for how long.

**Evidence base (cite in the case study):**
- Accredited Indian hospitals publish multi-step discharge processes (e.g. Rajiv Gandhi Cancer Institute, Delhi: nurse → summary executive → billing → bill handover → gate pass).
- Indian hospitals run quality projects specifically to reduce discharge turnaround time (e.g. Sterling Hospital, Gujarat, using DMAIC).
- US hospitals invest heavily in discharge and flow tools (Qventus, LeanTaaS iQueue, Johns Hopkins Capacity Command Center), which shows the problem is real and valuable, but these assume a full EHR like Epic, dedicated case managers and large budgets.
- Nurse interviews (to be added after research; see Section 4).

## 2. Vision

A shared, live **discharge tracker** for an Indian hospital ward that:

1. Shows every discharge in progress as **one card with all its steps**, each with an **owner**, a **status** and a **timer**.
2. Makes the current **bottleneck** obvious at a glance (e.g. "Billing: waiting 1h 15m").
3. Uses AI to **warn early** which discharges today are likely to run late, and at which step.
4. Gives the quality team **turnaround-time data** they currently count by hand.

**One-line pitch:** "See every discharge, every step, and who's holding it up, so patients go home hours sooner."

**Positioning:** US hospitals solve discharge delays with multi-million-dollar command centers and AI inside Epic. DischargeFlow explores a lightweight, nurse-led version for Indian hospitals with partial EMRs, TPA approvals and families making decisions at the bedside.

## 3. Users

| User | Role in discharge | What they need from the tool |
| --- | --- | --- |
| **Primary: Ward charge nurse** | Starts and oversees each discharge | One view of every discharge on the ward, what's stuck, who to chase |
| **Step owners:** staff nurse, summary executive, billing desk, TPA desk, pharmacy, security | Each completes one step | Their own queue, one tap to mark done |
| **Secondary: Quality / operations manager** | Tracks discharge turnaround time as a quality indicator | Average and worst times, which step causes most delay, trends |
| **Family / attendant** (out of scope for v1; future) | Waits for discharge | Knowing what's happening and how long it'll take |
| **Portfolio audience** | Admissions committees, hiring managers | Understand problem, research, design and build in under 90 seconds |

## 4. User research (feeds the final design)

Interview at least **1–2 nurses** (and if possible someone from billing or TPA). Key questions:

1. Walk me through the last discharge from "doctor says go" to "family walks out."
2. Who does each step? In what order? Which steps happen in parallel?
3. Which step usually makes people wait the longest? Why?
4. How do you find out a step is stuck? How do you chase it?
5. How long does a typical discharge take? The worst one you remember?
6. Is discharge time measured by the quality team? How?
7. Which hospital software (HIS) do you use, and what does it already show?

**Use findings to confirm or change** the step list (Section 6), the step owners, and the alert thresholds. Record no patient identifiers. Quote staff anonymously.

## 5. Scope

### In scope (prototype v1)
- Front-end web app with 4 main screens + a settings panel (Section 8).
- Synthetic data for one ward and a 60-day history (Section 10).
- Role switcher to view the app as Charge nurse / Billing / TPA / Pharmacy / Quality (no real login).
- Step tracking with owner, status, timestamps and timers; actions persist locally.
- AI late-discharge prediction from a model trained offline in Python (Section 11).
- Quality insights with a what-if estimate.
- Printable discharge sheet and an offline / downtime banner.
- Clear "Synthetic data, for demonstration only" label on every screen.

### Out of scope (v1)
- Real HIS/EMR integration, real patient data, real authentication.
- Family-facing app, SMS/WhatsApp notifications (design one screen as a concept only if time allows).
- Multi-ward and multi-hospital support.
- Generative AI features (listed as future work).

## 6. The discharge steps (default, editable after research)

| # | Step | Default owner role | Can run in parallel with |
| --- | --- | --- | --- |
| 1 | Discharge advised (doctor) | Doctor | starts the clock |
| 2 | Discharge orders executed | Staff nurse | 3 |
| 3 | Discharge summary prepared | Summary executive | 2 |
| 4 | Final bill prepared | Billing desk | after 2 |
| 5 | Insurance / TPA approval (TPA cases only) | TPA desk | after 4 |
| 6 | Medicines issued and returns processed | Pharmacy | 4, 5 |
| 7 | Bill settled and handed to attendant | Billing desk | after 4 (and 5 if TPA) |
| 8 | Gate pass issued, patient leaves | Security / ward | last |

**Payer types:** Cash, TPA / private insurance, Corporate, Government scheme (e.g. PM-JAY). Step 5 appears only for TPA and government-scheme cases.

**Turnaround time (TAT):** time from step 1 to step 8. **Step wait:** time a step has been "in progress" or "waiting".

## 7. Core concepts and rules

- **Status per step:** Not started · In progress · Waiting on someone · Done · Not needed.
- **Owner:** a named person or desk. Unassigned steps are flagged.
- **Timers:** every active step shows how long it has been open.
- **Thresholds (editable in Settings):** amber when a step passes its normal time, red when it passes double. Defaults: summary 60 min, final bill 45 min, TPA 120 min, pharmacy 30 min, gate pass 15 min. Overall TAT target: 3 hours *(adjust after research)*.
- **Bottleneck:** for each discharge, the active step that has waited longest.
- **Audit trail:** every change records who, what and when. Shown on the detail screen.

## 8. Screens and functional requirements

Screens follow the day: **see all discharges → open one → each team clears its queue → quality reviews.**

### Screen 1: Discharge board (home, charge nurse view)
- FR1.1 Header: ward name, date, role switcher, "Synthetic data" label.
- FR1.2 A one-line summary at the top in plain words, e.g. *"6 discharges in progress. 2 are running late: Bed 12 (billing) and Bed 7 (TPA)."*
- FR1.3 Four stat tiles: in progress, completed today, average TAT today, discharges at risk (AI).
- FR1.4 A list or grid of **discharge cards**, sorted with the most delayed first. Each card shows: bed number, patient ID (no names), payer type, time since advised, a **horizontal step tracker** (8 small dots/segments with status colours), the current bottleneck in words ("Billing · waiting 1h 15m"), and an AI risk badge if predicted late.
- FR1.5 Filters: All / At risk / Waiting on billing / Waiting on TPA / Completed.
- FR1.6 Button: "Start discharge" (adds a new card; picks bed, payer type).

### Screen 2: Discharge detail
- FR2.1 Vertical step timeline: each step shows owner, status, start time, time taken or time waiting, with amber/red highlighting past threshold.
- FR2.2 For each step: assign owner, change status (one tap), add a short note.
- FR2.3 **AI panel: "Why this might run late"**: risk level (Low / Medium / High in words, % secondary), the likely bottleneck step, and 2–3 plain-language reasons (e.g. "TPA cases with this insurer usually take over 2 hours").
- FR2.4 Activity log: every change with who and when.
- FR2.5 "Print discharge sheet": a clean printable summary of steps and owners (downtime backup).

### Screen 3: My queue (role view)
- FR3.1 When the role switcher is set to Billing, TPA, Pharmacy or Summary, show only that team's open steps across all discharges, oldest first.
- FR3.2 Each row: bed, payer, step, waiting time, one-tap "Start" / "Done".
- FR3.3 Empty state: "Nothing waiting on your desk."

### Screen 4: Quality insights (quality / operations view)
- FR4.1 TAT trend over the last 60 days (line chart) with the target line.
- FR4.2 Average wait by step (bar chart), showing which step causes most delay.
- FR4.3 TAT by payer type (Cash vs TPA vs Corporate vs Govt scheme).
- FR4.4 Discharges by hour of leaving (shows if discharges bunch up late in the day).
- FR4.5 **What-if estimate:** choose a step and a reduction (e.g. "Billing 30% faster") to see estimated change in average TAT. Fixed caption: *"Estimate from synthetic data. Shows where to focus, not a guaranteed result."*
- FR4.6 Export CSV (for NABH quality indicator reporting).

### Settings panel
- Thresholds per step, overall TAT target, ward name, reset demo data.

### Global states (must be designed and built)
- **Empty:** "No discharges in progress."
- **Loading:** skeleton cards.
- **Offline / downtime:** banner "Offline. Showing data from 10:42. Changes will sync when you're back online." plus prominent print option.
- **First-time:** short dismissible explainer of colours and risk labels.
- **Error:** friendly message with retry.

## 9. Design requirements

### Principles
1. **Glanceable:** the bottleneck on any card is readable from a step away.
2. **Words over numbers:** "High risk" and "Billing · waiting 1h 15m" before percentages.
3. **Colour is never the only signal:** every status colour has an icon or word.
4. **One tap to act:** changing a status never takes more than one tap from the queue.
5. **Show who and when:** every change carries an owner and a timestamp.
6. **Honest AI:** predictions are labelled as estimates, with reasons beside them.
7. **Interruption-proof:** nothing is lost if the user walks away; state persists.
8. **Privacy by default:** bed number and patient ID only; no names on lists.

### Visual direction
- Take colour, type, spacing, card and dashboard style from the images in `/references`.
- If references don't specify: calm clinical look, light neutral background, one brand accent, generous white space, rounded cards (8–12 px), soft borders rather than heavy shadows.
- **Status colours with fixed meaning:** neutral grey = not started, blue = in progress, amber = waiting / past threshold, red = past double threshold / high risk, green = done.
- Typography: one clean sans-serif (e.g. Inter), body 14–16 px, numbers in tabular figures.
- Icons: one consistent outline icon set (e.g. Lucide).

### Accessibility
- WCAG 2.1 AA contrast for all text and status colours.
- Touch targets at least 44 px.
- Keyboard navigable; visible focus states.
- Charts include text labels or a table alternative.

### Layout
- Desktop-first (nursing station computer), 1280–1440 px.
- Responsive down to tablet (768 px) and a usable phone view for "My queue".

### Components to build
Discharge card · step tracker (horizontal, compact) · step timeline (vertical, detailed) · status pill · risk badge · timer chip · owner chip / assign menu · stat tile · filter tabs · role switcher · alert banner · empty state · chart cards · printable sheet layout.

## 10. Data (synthetic)

All data is generated by a Python script and exported as JSON for the app.

**`discharges`** (≈ 60 days × 6–10 discharges/day for one 30-bed ward):
`discharge_id, bed, patient_id, age, ward, payer_type, insurer (fictional names), advised_at, left_at, tat_minutes, day_of_week, hour_advised, is_weekend, num_medicines, has_returns`

**`steps`** (one row per step per discharge):
`discharge_id, step_name, owner_role, owner_name (fictional), status, started_at, completed_at, wait_minutes`

**`today`**: 6–8 discharges in progress at different stages, for the live demo.

**Generation rules:**
- TPA and government-scheme cases take longer; one fictional insurer is notably slow.
- Discharges advised after 2 pm take longer (billing and pharmacy queues).
- Weekends are slower.
- Include **hidden factors** (e.g. desk staffing level that day) and **random noise** that the model does not see, so it cannot learn the rules perfectly.
- Use fictional names only. Label all data as synthetic.

## 11. AI model

**Question it answers:** *"Will this discharge take longer than the target (e.g. 3 hours), and which step is most likely to hold it up?"*

- **Features (known at the moment of discharge advice):** payer type, insurer, hour advised, day of week, weekend flag, number of medicines, has returns, number of discharges already in progress, age.
- **Label:** `late` (TAT > target), plus a secondary label: the step with the longest wait.
- **Baseline to beat:** late rate by payer type (everyone in a payer group gets the same probability).
- **Model:** scikit-learn `GradientBoostingClassifier` for `late`; a simple classifier (or most-frequent-by-payer rule) for bottleneck step. Stratified 75/25 split, fixed seed.
- **Metrics:** ROC-AUC for model vs. baseline; calibration check in 5 bins.
- **Explainability:** feature importance, translated into plain-language reasons shown in the AI panel.
- **Delivery:** train in `notebooks/02_model.ipynb`; export predictions and reason text for each synthetic discharge to JSON. The front end reads the JSON (no live model server in v1).
- **Honesty rule:** README and UI state that results reflect synthetic patterns designed by the owner; real performance needs real data.
- **No leakage:** never use anything only known after the patient leaves (e.g. `left_at`, `tat_minutes`, step wait times) as a feature.

## 12. Success measures

**Prototype:**
- All 4 screens + settings work with synthetic data, including status changes and timers.
- Model beats the payer-type baseline on the test set.
- A non-technical person understands the product in under 90 seconds (README + demo video).
- Deployed with a live link.

**User outcome (hypotheses for a real pilot):**
- Average discharge TAT falls toward the target (e.g. 3 hours).
- Every active step has a named owner.
- The bottleneck step is identified before the family asks.

## 13. Tech stack and repo

- **Front end:** React + Vite + TypeScript, Tailwind CSS, shadcn/ui components, Recharts for charts, Lucide icons.
- **State:** React state + `localStorage` for status changes (wrapped in try/catch); "Reset demo data" in Settings.
- **Data and ML:** Python 3.10+, pandas, numpy, scikit-learn, Jupyter notebooks.
- **Hosting:** Vercel or Netlify (free tier).

```
/references                  (owner's mood-board images)
/data-gen
  01_generate_data.ipynb
  02_model.ipynb
  requirements.txt
/app
  src/
    data/  discharges.json, steps.json, today.json, predictions.json
    components/
    screens/  Board.tsx, DischargeDetail.tsx, MyQueue.tsx, Insights.tsx, Settings.tsx
    lib/  timers.ts, thresholds.ts, storage.ts
  package.json
README.md
```

## 14. Milestones

1. **M1 Data + model:** generate synthetic data; train model; compare with baseline; export JSON.
2. **M2 Design foundation:** set up the app, design tokens and components from `/references`; build the discharge card and step tracker first.
3. **M3 Core flow:** Screen 1 (board) and Screen 2 (detail) with status changes, owners, timers and thresholds.
4. **M4 Team queues:** Screen 3 with role switcher.
5. **M5 Insights:** Screen 4 charts and what-if; Settings.
6. **M6 States and polish:** empty, loading, offline, first-time, error; print sheet; accessibility pass; responsive check.
7. **M7 Ship:** deploy; README; 60–90 second demo video; case-study write-up.

(User research interviews run alongside M1–M2; update step names, owners and thresholds before M3.)

## 15. Risks

| Risk | Response |
| --- | --- |
| "US tools already do this" | Position as an India-specific, lightweight, nurse-led adaptation; cite the US tools as proof the problem matters |
| "Synthetic data means it's fake" | Label everywhere; explain why; ground steps and thresholds in nurse interviews |
| "The model just learns your own rules" | Hidden factors + noise; baseline comparison; say openly the coordination workflow is the main contribution |
| Steps differ by hospital | Make steps and thresholds configurable; state the defaults came from research |
| Adoption (staff won't update it) | One-tap updates; each team sees only its own queue; show the time saved |
| Over-scoping before deadline | Build M1–M3 first; everything else is optional polish |

## 16. Benchmarks and inspiration (for the case study)

- **Qventus** (US): AI predicts expected discharge date inside the EHR and surfaces barriers.
- **LeanTaaS iQueue for Inpatient Flow** (US): discharge toolkit, capacity forecasting, shared huddles.
- **Johns Hopkins Capacity Command Center** (US, with GE HealthCare): central control room; nurse-led early discharge initiative.
- **AdvancedMD Rooming** (US outpatient): wait-time alerts and stage timings; inspired step timers and thresholds.
- **RGCIRC Delhi:** published discharge steps; custom-built Day Care bed management system made "for people who'll use it".
- **Sterling Hospital, Gujarat:** discharge TAT reduced through a DMAIC quality project.

## 17. Future extensions (write about, don't build)

- AI-drafted discharge summaries and TPA document pre-checks.
- Family view: live discharge status by SMS or WhatsApp.
- HIS integration as an add-on module; ABDM-linked discharge records.
- 48-hour discharge readiness prediction (the v2 idea) as an upstream layer.
- Link to shift handover: open discharge steps pass automatically to the next shift.
