# PRD Add-on: Shift Handover + Live Ward Overview (no predictions)

Applies to: DischargeFlow v3 (M1–M6 built) · Date: 7 December 2026 · Saved from the owner's message; see the original for full wording.

Rules: don't rebuild or break existing screens; reuse components and tokens; milestone by milestone; explain each in simple words.

## Why
Nurse research: prediction isn't trusted or needed (doctor decides, emergencies unpredictable, beds often not scarce). Shift handover is the bigger gap (verbal, information lost, no record of who passed what to whom). New pitch: "One live view of the ward: every handover, every discharge, who's doing what, and what's still open." No predictions anywhere: facts, timestamps, simple calculations.

## M8 Remove predictions
Remove AI tile, risk badges, "Why this might run late" panel, any model probability. Replace with: Running late (past Settings TAT target), step amber/red (built), Unassigned (step with no owner). Tile "At risk" → "Running late (past target)". Keep model notebook as archived experiment; delete predictions.json usage. Label + README: "This prototype shows live status and timings. It makes no predictions."

## M8b Supabase backend
Free tier: Postgres, auth, realtime, edge functions. Tables: wards, staff (role), patients, patient_links, care_team, tasks, medicines, medicine_doses, watch_items, notes, handovers, handover_items, discharges, discharge_steps, activity_log (who, what, old, new, time on every insert/update). Email login with demo accounts per role + "Demo login" picker. Basic RLS per role (Billing can't edit clinical notes). Realtime on board, handover, overview. Edge functions for voice (keys as secrets). Seed script; Reset demo data re-runs it. Offline local cache with offline banner. Fictional data only.

## M9 Shift handover + richer patient card + mother–baby
Shifts (editable in Settings): Morning 8–14, Evening 14–20, Night 20–8. Header shift switcher: current shift, outgoing and incoming nurse(s).

Patient handover card: bed + patient ID (no names on lists); short diagnosis; condition pill Stable/Watch/Critical (set by nurse, never calculated); key concern (one line); pending tasks (due time, owner, Open/Done); medicines due next shift (name + time); if-then plan lines; flags (allergy, isolation, fall risk, NPO, family concern); discharge status auto-linked (current step + wait); notes.
Richer card: one-line story at top (nurse-written); care team (doctor, paediatrician, nurse on duty); medicine schedule (name, time, route; tick Given with who/when; due in 30 min = blue chip, overdue = red chip with minutes; alerts on board and queue; reminder list, not a MAR); allergy chip red on every view (board row, card, discharge card, print); watch items with optional repeat timers creating due tasks; escalation path (ordered, fictional); "Doctor review" task type flagged when overdue; family/attendant note.
Mother–baby (maternity): mother card (Bed 7) links baby card (7B), each links the other; separate care teams; baby checklist (paediatrician review, first feed, birth vaccines, newborn checks; status, owner, time); flag if paediatrician review not done within Settings time (default 12h after birth); pairs shown together on handover board; mother's discharge shows baby's open items, both complete before gate pass can be done. 4–6 pairs in seed.

Flow: outgoing updates during shift (one tap add/done) → "Ready to hand over" per patient or "Mark all ready". Completeness check (rule-based, gentle inline warning, can proceed, warning logged): Critical/Watch without if-then plan; task missing due time or owner; next-shift medicines not listed (only if patient has active medicines). Incoming opens board, reviews, taps Acknowledge; critical items (Critical condition, if-then plans, overdue tasks, allergy flags) acknowledged individually. Complete when all acknowledged: "Handover complete · 8:24 · Sr. Meena → Sr. Kavya". Carry-forward open tasks/medicines to next shift; overdue marked red with how long.

Screens: H1 Handover board (sentence "Evening → Night handover: 18 of 24 patients acknowledged. 2 critical items still open."; progress bar; sort Critical → Watch → Stable then overdue; row: bed, condition, concern, open task count, overdue marker, flags, ack state; filters All / Critical / Not acknowledged / Has overdue tasks / Discharging today). H2 Patient card (editable by outgoing, read-and-acknowledge for incoming; per-item ack checkboxes; activity log). H3 Handover history (per shift: started, completed, outgoing, incoming, warnings, critical items, never-acknowledged items). Print handover sheet, one page per ward.

## M10 Voice notes in Hinglish
🎤 in Notes (plus typing) → recording with timer + Stop → speech-to-text (Whisper/Google via server function; fallback Web Speech en-IN/hi-IN labelled "basic accuracy") → LLM with fixed prompt, JSON: Concern, Action taken, New task(s) with time, Condition change; uncertain = "Please check" → nurse edits, Save note or Discard. Saved shows "via voice · confirmed by Sr. [name] · [time]". Audio never stored; AI output always a draft; no diagnoses/doses/treatment; offline/failure → "Voice not available, please type". Keys only in server functions. 3 sample Hinglish transcripts in seed.

## M11 Overview (management) + navigation and roles
Tiles: patients on ward, Critical/Watch/Stable, open tasks, overdue tasks, discharges in progress, running late. Handover status (started, completed, % acknowledged, open critical, warnings). Discharge list (compact cards). Today so far: avg TAT, slowest step, handovers on time vs late. Recent activity feed. 30-day charts: handover completion time per shift, % critical acknowledged, overdue tasks per shift, avg TAT. CSV export.
Nav order: Overview, Handover, Discharges, My queue (adds nurse's own handover tasks), Insights, Settings (shift times, handover rules). Roles: Staff nurse, Charge nurse, Billing, TPA, Pharmacy, Manager. Home: Manager → Overview, nurses → Handover, desks → My queue.

## M12 States, accessibility, responsive; README; demo video with two devices live.

## Data additions (synthetic)
24–30 patients on one ward; tasks; medicines_due; handovers (30 days, with messiness: late handovers, missing if-then plans, overdue tasks); handover_items; link patients to discharges. Fictional names. localStorage with try/catch until Supabase; Reset restores seed.

## Design
New components: condition pill (icon + word; Stable green, Watch amber, Critical red), task row with due/overdue, acknowledge checkbox with timestamp, progress bar, shift switcher, inline completeness warning, activity feed item. States: empty ("No open tasks"), first handover of the day, offline with print, all-acknowledged success. Handover board and card must work on tablet and phone.

## Acceptance (summary)
No predictions on any screen · update + ready in under 30s · incoming sees Critical/overdue/unacknowledged without opening cards · who/when for every change · carry-forward · discharge step on handover card · Overview counts live · existing discharge screens still work · due/overdue meds visible on board · allergy everywhere · mother–baby linked, overdue paeds review flagged · voice draft editable, nothing saved until confirmed, no audio stored · two devices see changes within seconds.

If time is short: M8, M8b, M9 first; M10 as 2 concept screens; M11 simple.

## Safety boundary
Records what staff enter and doctors ordered, shows what's due, tracks who did what. Doesn't decide doses, recommend treatment or diagnose. AI only restructures a nurse's own words, and every draft needs human confirmation.
