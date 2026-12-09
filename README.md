# Wardline

_Formerly DischargeFlow. Renamed on 7 Dec 2026 once it grew from a discharge tracker into a live view of the whole ward._

One live view of the ward: every handover, every discharge, who's doing what, and what's still open.

**Live demo: [wardline-eight.vercel.app](https://wardline-eight.vercel.app)**. Pick a role to sign in. Open it on a second device as another role to watch changes arrive live.

A portfolio prototype for a general medical-surgical ward in a private multi-specialty hospital in India. **Synthetic data only**: every patient, nurse and doctor is fictional, and no real hospital is named or involved.
This prototype shows live status and timings. It makes no predictions.

## What it does today

- **Overview** (`#/overview`, manager and charge nurse): the ward right now (patients by condition, open and overdue tasks and doses, discharges in progress and running late), this shift's handover progress, patients needing attention, today so far (average discharge time, slowest step, handovers on time vs late), a live activity feed, and three 30-day charts (handover finish time by shift, critical items acknowledged, average discharge time). CSV export, one row per day. The manager lands here.
- **Admit patient** (on Handover, nurses): a new patient arrives in a free bed with age, sex, reason, doctor, condition, allergy and family note; the rest of the card is filled in during the shift.
- **Beds free up after discharge:** starting a discharge now means picking a patient on the ward. Once its gate pass is done, the patient leaves every ward list (the record stays) and the bed shows as free. Handover and Overview show how many of the 30 beds are free.
- **Handover** (`#/handover`): the outgoing nurse marks each patient ready; the incoming nurse ticks every critical item and acknowledges. Nurses land here.
- **Patient card** (`#/patient/:id`): who handed over last (so the next nurse knows who to call), one-line story, condition (set by the nurse), allergy banner, key concern, if-then plan, tasks, medicine reminders, watch items, care team, family, notes and the patient's own activity log.
- **Quick update by voice** (on the patient card, nurses only): speak or type a note in Hinglish, see it sorted into a draft (condition, key concern, what was done, new tasks with times, family note), fix anything marked "Please check", then Save. Free: speech-to-text is the browser's own (Chrome/Edge, "basic accuracy"; Chrome sends the audio to Google to transcribe it, and Wardline never stores audio), and the sorting is simple rules in `src/lib/voiceDraft.ts`, not AI. It only rearranges the nurse's own words: no diagnoses, no doses, nothing saved until confirmed. Three sample Hinglish notes are built in for demos.
- **Handover history** (`#/handover/history`) and a one-page **handover sheet** to print (`#/handover/print`).
- **Discharges** (`#/`): every discharge in progress, the step holding each one up, and who owns it.
- **Discharge detail** (`#/discharge/:id`): the steps, a timeline of the day, where it stands, and an activity log.
- **My queue** (`#/queue`): for desks, the work waiting on that desk (billing, TPA, pharmacy, summary); for nurses, the tasks they own plus unowned tasks they can take.
- **Insights** (`#/insights`): the last 30 days, with a table behind every chart and a CSV export.
- **Print** (`#/print`): one paper sheet per open discharge, for downtime.

## Signals (rule-based, no predictions)

| Signal | Rule |
|---|---|
| Running late | Open for longer than the target set in Settings (3h by default) |
| Step amber / red | A step has passed its normal time / double its normal time |
| Unassigned | A step is ready or under way but has no owner |
| Overdue task / dose | Its due time has passed and it isn't done (doses due in the next 30 min show too) |
| Handover gaps | Watch or Critical with no if-then plan; a task with no due time or owner; no medicines listed for the next shift. Shown as a gentle check, never a block, and logged if handed over anyway |
| Late handover | Finished more than 30 min after the shift change |
| Mother–baby rules (switched off) | Built for maternity wards: a paediatrician-review flag, and a gate pass that waits for the baby's checklist (the database enforces this too). The demo is a general ward with no newborns, so these never show. Add a `baby` to a patient in `src/lib/demoWard.ts` to see them |

## History of the idea

The first version predicted which discharges would run late (see
`data-gen/02_model.py`, now an archived experiment). A nurse interview showed that
prediction wasn't trusted or needed: the doctor decides discharge, emergencies are
unpredictable, and the bigger daily gap is shift handover. So the predictions were
removed, and the app became a live ward coordination tool (PRD add-on, M8 to M12, all built).

A second nurse interview (December 2026) changed two more things:

- **Devices.** Personal phones and computers are kept away from the bedside for infection control. So Wardline is framed for the ward's own devices, a hospital-issued phone or the nurses' station screen, where nurses update cards after their rounds.
- **Who to call.** When something is missed at handover, nurses phone whoever handed over last. The patient card now names the last handover and that nurse.

## Run it

```bash
cd app && npm install && npm run dev
```

Demo states for videos: add `?state=loading`, `offline`, `error` or `empty` before the `#` (for example `localhost:5240/?state=offline#/handover`). These run on local demo data, not the shared database.

Recording the two-device demo: see [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md).

## Shared live data (Supabase)

Without Supabase the app saves in one browser only. With it, every device sees the same ward live.

1. Create a free project at supabase.com.
2. In the project, open **SQL Editor** and run `supabase/001_discharges.sql`, then `supabase/002_handover.sql` (or, once step 3 is done, `npm run db -- 001_discharges.sql --apply` and the same for 002).
3. Copy `supabase/.env.example` to `supabase/.env` and fill in the URL and the two keys from **Project Settings → API Keys**. This file is never committed.
4. From `app/`, run `npm run seed`. It creates the ward, one demo login per role and today's discharges, and writes `app/.env.local`.
5. Restart `npm run dev`. You'll see a login screen with a demo login for each role.

What protects the data: every login has a role, and the database itself checks it. For example, Billing can only change billing steps, the Manager can only read, and nobody can write to the activity log directly (the database writes it on every change: who, what, old value, new value, when). The demo logins share one password, which is in the app on purpose so visitors can switch roles. They're demo accounts on synthetic data only.

### Changing the database (with guardrails)

`npm run db -- 001_discharges.sql` previews what a SQL file in `supabase/` will do and changes nothing.
Add `--apply` to run it. Before applying it backs up every table to `supabase/backups/`, runs the file
all-or-nothing, and records it in `_migrations`. It refuses files that drop or empty whole tables,
touch logins or Supabase's own schemas, delete every row of a table, or open access to signed-out
visitors. Needs `SUPABASE_DB_URL` and `SUPABASE_DB_PASSWORD` in `supabase/.env`.

## Who sees what

| Role | Lands on | Tabs |
|---|---|---|
| Manager | Overview | Overview, Handover, Discharges, Insights (read-only) |
| Charge nurse | Handover | Overview, Handover, Discharges, My queue, Insights |
| Staff nurse | Handover | Handover, Discharges, My queue, Insights |
| Billing, TPA, Pharmacy, Summary | My queue | Discharges, My queue |

Not built yet: "overdue tasks per shift" over 30 days. Tasks only exist for current patients, so there is no honest history to chart; it can start collecting from live use.

## Safety boundary

Wardline records what staff enter and what doctors ordered, shows what's due, and tracks who did what.
It never sets a patient's condition, suggests treatment, decides doses or predicts anything.
Voice notes only rearrange the nurse's own words, and nothing is saved until the nurse confirms.

## Accessibility and states

- Checked with axe on every screen, for the manager, charge nurse and billing roles: no violations.
- Every colour comes with an icon and a word (condition, overdue, allergy). Targets are at least 44 px.
- Works on phone (375 px), tablet (768 px) and desktop with no sideways scrolling, except wide tables, which scroll inside their own box.
- Empty, loading, offline (with both print sheets one tap away), error, first handover of the shift and handover complete all have their own screens.
- Reduced motion turns off the loading shimmer and the recording pulse.
- Not done yet: a hands-on VoiceOver pass, and testing a real paper print.

## Keeping the live demo working

- **If the database is asleep** (free Supabase projects pause after about a week with no visits), the app notices within 6 seconds and opens the built-in demo ward instead, with a small note. Visitors never see an error screen. Try it with `?db=asleep` in the address.
- **Always looks like today:** the demo ward's times are built from "now", so it would age. When anyone signs in and the ward hasn't been reset for 6 hours, the app builds a fresh ward and the database swaps it in (`supabase/003_fresh_demo.sql`, `refresh_if_stale`). Otherwise nothing happens, so a live two-device demo is never wiped mid-session. No secret key is involved.
- **Keep-awake job:** `.github/workflows/keep-database-awake.yml` visits the database every 3 days so it doesn't fall asleep. Run it by hand from the repository's Actions tab. A `401 permission denied` reply is expected: the database answered, and signed-out visitors can't read ward data. GitHub turns scheduled jobs off after 60 days with no activity in the repository (it emails a warning first); press "Enable" in the Actions tab if that happens.
- **Publishing a new version:** from `app/`, run `npx vercel deploy --prod`. Vercel builds it with the three public `VITE_` settings stored in the project (the demo password is public on purpose: it only opens the fictional demo logins). Every earlier version stays in the Vercel dashboard, so a bad release can be rolled back in one click.

