# Wardline demo video: two devices, about 2 minutes

The point to land: **two people, two devices, one live ward.** A change on one screen shows up on
the other within a few seconds, and every change says who made it.

## Before you record

- Laptop: Chrome at `localhost:5240`, signed in as **Staff nurse (Sr. Kavya)**, the outgoing nurse.
- Phone (or a second browser window): signed in as **Staff nurse, next shift (Sr. Meena)**, the incoming nurse.
  To reach the app from a phone, ask Claude for a temporary share link (it runs the built app through a tunnel).
- Optional third window: **Manager (Dr. Nisha)** on the Overview.
- Run `npm run seed` in `app/` a few minutes before, so the timers are fresh. (It signs everyone out; sign back in.)
- Close other tabs, turn on Do Not Disturb, and set the browser zoom to 100%.

## Shot list

| # | Time | Screen | What to do | What to say (or caption) |
|---|---|---|---|---|
| 1 | 0:00 | Laptop · Handover | Show the summary line and progress bar. | "Evening to night handover. Sickest patients first. Nothing here is predicted: the nurse sets the condition." |
| 2 | 0:12 | Laptop · bed 8 card | Open bed 8. Scroll past the allergy banner, concern, if-then plan, tasks, medicines. | "One card per patient: the story, what worries me, what to do if things change." |
| 3 | 0:30 | Laptop · Quick update | Press **Record voice note** and say: "Platelet kam hai. Dr. Pillai ko call kiya. 10 baje platelet count bhejna hai." Stop, then **Sort into a draft**. | "Nurses speak in Hinglish. It drafts the note; anything it isn't sure of says Please check." |
| 4 | 0:50 | Laptop | Fix the time if needed, press **Save note**, then **Ready to hand over**. | "Nothing is saved until she confirms." |
| 5 | 1:00 | Phone · same card | Show it already updated. Tick each critical item, then **Acknowledge handover**. | "Sr. Meena is taking over on her phone. She has to tick each critical item, one by one." |
| 6 | 1:20 | Laptop | Show the card turn to "Acknowledged by Sr. Meena" without touching the laptop. | "Live, on both devices." |
| 7 | 1:30 | Laptop · Discharges → bed 14 | Show the chain: every step done except the bill being settled, and the gate pass waiting on it. | "Going home is a chain of six teams. Everyone can see whose turn it is." |
| 8 | 1:42 | Manager · Overview | Show the counts and the activity feed with the actions just made. | "The manager sees the whole ward, and who did what, as it happens." |
| 9 | 1:55 | End card | "Wardline · synthetic data · no predictions". | |

## Extra shots (optional, for a longer cut)

- Offline: `localhost:5240/?state=offline#/handover` shows the offline bar with one-tap print.
- Print: `#/handover/print`, the whole ward on one landscape page.
- History: `#/handover/history`, late handovers and missed acknowledgements over 30 days.

## If something goes wrong on camera

- The microphone won't start: use **Try a sample → Low platelets** instead. It shows the same flow.
- A screen says "This screen didn't load": reload the page. (It happens in development when files change.)
