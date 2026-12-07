# %% [markdown]
# # 01 · Generate synthetic discharge data
#
# **Everything here is made up.** We invent one 30-bed ward ("Ward 4B") and simulate
# 60 days of discharges, step by step, using rules a nurse would recognise:
#
# * TPA (insurance) and government-scheme cases take longer; one fictional insurer is slow.
# * Discharges advised after 2 pm take longer (billing and pharmacy queues are busier).
# * Weekends are slower.
#
# We also add things the AI model will **never see**: how well-staffed each desk was that
# day, and plain random luck. That way the model can't simply "read back" our rules.
#
# Output: CSVs in `output/` and JSON files for the app in `../app/src/data/`.

# %%
import json
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

SEED = 42                      # fixed seed = the same "random" data every run
rng = np.random.default_rng(SEED)

WARD = "Ward 4B"
DAYS = 60
LAST_DAY = datetime(2026, 12, 5)          # history ends yesterday; today is the live demo
TARGET_TAT_MIN = 180                       # PRD: overall target is 3 hours

OUT = Path("output"); OUT.mkdir(exist_ok=True)
APP_DATA = Path("../app/src/data"); APP_DATA.mkdir(parents=True, exist_ok=True)

# %% [markdown]
# ## The cast: steps, payers, fictional insurers and staff
# The 8 steps come straight from PRD Section 6. Names of people and insurers are invented.

# %%
STEPS = [
    # id, name, owner role
    ("advised",  "Discharge advised",          "Doctor"),
    ("orders",   "Discharge orders executed",  "Staff nurse"),
    ("summary",  "Discharge summary prepared", "Summary executive"),
    ("bill",     "Final bill prepared",        "Billing desk"),
    ("tpa",      "Insurance / TPA approval",   "TPA desk"),
    ("pharmacy", "Medicines issued and returns processed", "Pharmacy"),
    ("settle",   "Bill settled and handed over", "Billing desk"),
    ("gatepass", "Gate pass issued, patient leaves", "Security"),
]

PAYERS = ["Cash", "TPA", "Corporate", "Govt scheme"]
PAYER_SHARE = [0.35, 0.35, 0.12, 0.18]

# Fictional insurers. "Suraksha Health TPA" is the deliberately slow one.
TPA_INSURERS = ["Suraksha Health TPA", "Navjeevan Insurance", "Kavach General", "Arogya Plus"]
TPA_SHARE = [0.25, 0.30, 0.25, 0.20]

STAFF = {
    "Doctor":            ["Dr. Meera Rao", "Dr. Arjun Pillai", "Dr. Sana Qureshi"],
    "Staff nurse":       ["Nurse Anjali", "Nurse Ritu", "Nurse Joseph", "Nurse Kavya"],
    "Summary executive": ["Pooja (Summary)", "Imran (Summary)"],
    "Billing desk":      ["Rahul (Billing)", "Sneha (Billing)", "Vikram (Billing)"],
    "TPA desk":          ["Farah (TPA)", "Deepak (TPA)"],
    "Pharmacy":          ["Manoj (Pharmacy)", "Lata (Pharmacy)"],
    "Security":          ["Gate desk A", "Gate desk B"],
}

def pick(xs):
    return xs[rng.integers(len(xs))]

def lognormal(median, spread=0.35):
    """A random duration around `median` minutes. Long right tail, like real queues."""
    return float(median * np.exp(rng.normal(0, spread)))

# %% [markdown]
# ## Simulating one discharge
# Each step starts when the steps it depends on are done (PRD Section 6), then takes a
# random amount of time. The "median" time for each step is pushed up or down by the rules.
#
# `day` carries the hidden factors for that day (staffing), which the model never sees.

# %%
def simulate_discharge(advised_at, payer, insurer, n_meds, has_returns, in_progress, day):
    after_2pm = advised_at.hour >= 14
    weekend = advised_at.weekday() >= 5
    busy = 1 + 0.06 * in_progress            # each other open discharge slows the desks a bit

    t0 = advised_at
    s = {}                                   # step id -> (start, end)

    s["advised"] = (t0, t0)

    # Nurse and summary executive start at the same time (they run in parallel).
    s["orders"] = (t0, t0 + timedelta(minutes=lognormal(25 * day["nurse"])))
    summary_med = 50 * (1.25 if after_2pm else 1) * (1.2 if weekend else 1) * day["summary"]
    s["summary"] = (t0, t0 + timedelta(minutes=lognormal(summary_med, 0.4)))

    # Final bill starts once nurse orders are done.
    bill_start = s["orders"][1]
    bill_med = 35 * (1.45 if after_2pm else 1) * (1.3 if weekend else 1) * day["billing"] * busy
    s["bill"] = (bill_start, bill_start + timedelta(minutes=lognormal(bill_med, 0.4)))

    # TPA approval only for insurance and government cases; it needs the bill and summary.
    if payer in ("TPA", "Govt scheme"):
        tpa_start = max(s["bill"][1], s["summary"][1])
        if payer == "Govt scheme":
            tpa_med = 120
        elif insurer == "Suraksha Health TPA":
            tpa_med = 175                    # the slow insurer
        else:
            tpa_med = 85
        tpa_med *= (1.35 if weekend else 1) * (1.15 if after_2pm else 1) * day["tpa"]
        s["tpa"] = (tpa_start, tpa_start + timedelta(minutes=lognormal(tpa_med, 0.45)))

    # Pharmacy starts after nurse orders; more medicines and returns take longer.
    ph_start = s["orders"][1]
    ph_med = (12 + 2.2 * n_meds + (18 if has_returns else 0)) * (1.3 if after_2pm else 1) * day["pharmacy"] * busy
    s["pharmacy"] = (ph_start, ph_start + timedelta(minutes=lognormal(ph_med)))

    # Settling the bill waits for the bill, the summary and (if needed) TPA.
    settle_start = max(s["bill"][1], s["summary"][1], s.get("tpa", (None, t0))[1])
    settle_med = (25 if payer == "Cash" else 15) * day["billing"]
    s["settle"] = (settle_start, settle_start + timedelta(minutes=lognormal(settle_med)))

    # Gate pass is last: after pharmacy and settlement. Families sometimes take a while.
    gp_start = max(s["pharmacy"][1], s["settle"][1])
    s["gatepass"] = (gp_start, gp_start + timedelta(minutes=lognormal(12, 0.5)))

    return s

# %% [markdown]
# ## Hidden factors for each day
# Staffing level per desk: 1.0 is normal, above 1 means short-staffed (slower).
# The model does **not** get these columns. A few "bad days" are sprinkled in.

# %%
def hidden_day_factors():
    bad_day = rng.random() < 0.12
    f = lambda: float(np.clip(rng.normal(1.0, 0.15), 0.7, 1.5)) * (1.35 if bad_day else 1)
    return {"nurse": f(), "summary": f(), "billing": f(), "tpa": f(), "pharmacy": f(), "bad_day": bad_day}

# %% [markdown]
# ## Build 60 days of history
# Doctors mostly advise discharge in the morning ward round, with a tail into the afternoon.

# %%
ADVISE_HOURS = np.arange(8, 18)
ADVISE_WEIGHTS = np.array([4, 9, 12, 11, 9, 7, 6, 5, 3, 2], dtype=float)
ADVISE_WEIGHTS /= ADVISE_WEIGHTS.sum()

def make_day(date, n, id_start, hidden):
    rows, step_rows = [], []
    times = sorted(
        date + timedelta(hours=int(rng.choice(ADVISE_HOURS, p=ADVISE_WEIGHTS)), minutes=int(rng.integers(0, 60)))
        for _ in range(n)
    )
    beds = rng.choice(np.arange(1, 31), size=n, replace=False)
    finished_at = []                           # when earlier discharges today left
    for i, advised_at in enumerate(times):
        did = f"D{id_start + i:05d}"
        payer = str(rng.choice(PAYERS, p=PAYER_SHARE))
        insurer = (str(rng.choice(TPA_INSURERS, p=TPA_SHARE)) if payer == "TPA"
                   else "PM-JAY (state)" if payer == "Govt scheme"
                   else "Corporate tie-up" if payer == "Corporate" else "None")
        age = int(np.clip(rng.normal(55, 17), 18, 92))
        n_meds = int(np.clip(rng.poisson(3 + age / 15), 1, 16))     # older patients, more medicines
        has_returns = bool(rng.random() < 0.4)
        in_progress = sum(1 for f in finished_at if f > advised_at)  # known at advice time

        steps = simulate_discharge(advised_at, payer, insurer, n_meds, has_returns, in_progress, hidden)
        left_at = steps["gatepass"][1]
        finished_at.append(left_at)
        tat = (left_at - advised_at).total_seconds() / 60

        waits = {k: (e - st).total_seconds() / 60 for k, (st, e) in steps.items() if k != "advised"}
        bottleneck = max(waits, key=waits.get)

        rows.append(dict(
            discharge_id=did, bed=int(beds[i]), patient_id=f"P-{rng.integers(100000, 999999)}",
            age=age, ward=WARD, payer_type=payer, insurer=insurer,
            advised_at=advised_at.isoformat(), left_at=left_at.isoformat(), tat_minutes=round(tat, 1),
            day_of_week=advised_at.strftime("%a"), hour_advised=advised_at.hour,
            is_weekend=advised_at.weekday() >= 5, num_medicines=n_meds, has_returns=has_returns,
            in_progress_at_advice=in_progress,
            bottleneck_step=bottleneck,
            # hidden columns, kept only for our own checks (never used as features)
            _hidden_billing_staffing=round(hidden["billing"], 2), _hidden_bad_day=hidden["bad_day"],
        ))
        for sid, name, role in STEPS:
            if sid not in steps:
                step_rows.append(dict(discharge_id=did, step_id=sid, step_name=name, owner_role=role,
                                      owner_name=None, status="not_needed", started_at=None,
                                      completed_at=None, wait_minutes=None))
                continue
            st, e = steps[sid]
            step_rows.append(dict(discharge_id=did, step_id=sid, step_name=name, owner_role=role,
                                  owner_name=pick(STAFF[role]), status="done",
                                  started_at=st.isoformat(), completed_at=e.isoformat(),
                                  wait_minutes=round((e - st).total_seconds() / 60, 1)))
    return rows, step_rows

all_rows, all_steps, next_id = [], [], 1
for d in range(DAYS, 0, -1):
    date = LAST_DAY - timedelta(days=d - 1)
    weekend = date.weekday() >= 5
    n = int(rng.integers(4, 7) if weekend else rng.integers(6, 11))
    r, s = make_day(date, n, next_id, hidden_day_factors())
    all_rows += r; all_steps += s; next_id += n

discharges = pd.DataFrame(all_rows)
steps = pd.DataFrame(all_steps)
discharges["late"] = discharges["tat_minutes"] > TARGET_TAT_MIN
print(f"{len(discharges)} discharges, {len(steps)} step rows")
print(f"Late rate: {discharges['late'].mean():.0%}   Median TAT: {discharges['tat_minutes'].median():.0f} min")

# %% [markdown]
# ## Sanity check: do the rules show up in the data?

# %%
print(discharges.groupby("payer_type")["tat_minutes"].median().round(0).sort_values())
print()
print(discharges[discharges.payer_type == "TPA"].groupby("insurer")["tat_minutes"].median().round(0).sort_values())
print()
print("Advised before 2 pm:", round(discharges[discharges.hour_advised < 14].tat_minutes.median()),
      "min · after 2 pm:", round(discharges[discharges.hour_advised >= 14].tat_minutes.median()), "min")
print("Weekday:", round(discharges[~discharges.is_weekend].tat_minutes.median()),
      "min · weekend:", round(discharges[discharges.is_weekend].tat_minutes.median()), "min")
print()
print("Most common bottleneck step:")
print(discharges.bottleneck_step.value_counts())

# %% [markdown]
# ## Today: the live demo
# We simulate today's discharges in full, then "freeze" them at the current moment (1:45 pm),
# so some steps are done, some in progress and some not started yet.
#
# Times for today are saved as **minutes relative to now** (e.g. advised −190). The app
# anchors these to the real clock when it first opens, so the timers tick live whenever
# someone views the demo.

# %%
NOW = datetime(2026, 12, 6, 13, 45)
today_hidden = {"nurse": 1.0, "summary": 1.1, "billing": 1.3, "tpa": 1.15, "pharmacy": 1.0, "bad_day": False}

# A hand-picked mix so the demo shows every situation (seeded, still simulated).
TODAY_PLAN = [
    # bed, payer, insurer, advised (h, m)
    (12, "Cash",        "None",                (9, 5)),
    (7,  "TPA",         "Suraksha Health TPA", (9, 40)),
    (3,  "Corporate",   "Corporate tie-up",    (8, 50)),
    (21, "Govt scheme", "PM-JAY (state)",      (10, 15)),
    (16, "TPA",         "Navjeevan Insurance", (10, 50)),
    (9,  "Cash",        "None",                (11, 20)),
    (27, "TPA",         "Kavach General",      (12, 10)),
    (5,  "Cash",        "None",                (12, 55)),
    (18, "Govt scheme", "PM-JAY (state)",      (13, 20)),
]

def rel(t):
    return round((t - NOW).total_seconds() / 60, 1)

today, today_rows_for_model = [], []
finished = []
for i, (bed, payer, insurer, (h, m)) in enumerate(TODAY_PLAN):
    advised_at = datetime(2026, 12, 6, h, m)
    age = int(np.clip(rng.normal(55, 17), 18, 92))
    n_meds = int(np.clip(rng.poisson(3 + age / 15), 1, 16))
    has_returns = bool(rng.random() < 0.4)
    in_progress = sum(1 for f in finished if f > advised_at)
    s = simulate_discharge(advised_at, payer, insurer, n_meds, has_returns, in_progress, today_hidden)
    finished.append(s["gatepass"][1])
    did = f"T{i + 1:03d}"

    step_list = []
    for sid, name, role in STEPS:
        if sid not in s:
            step_list.append(dict(id=sid, name=name, ownerRole=role, owner=None, status="not_needed",
                                  startedMin=None, completedMin=None, note=""))
            continue
        st, e = s[sid]
        if e <= NOW:
            status, started, completed = "done", rel(st), rel(e)
        elif st <= NOW:
            # Active step. TPA is waiting on the insurer; others are being worked on.
            status = "waiting" if sid in ("tpa", "settle") else "in_progress"
            started, completed = rel(st), None
        else:
            status, started, completed = "not_started", None, None
        owner = pick(STAFF[role]) if status != "not_started" or rng.random() < 0.6 else None
        step_list.append(dict(id=sid, name=name, ownerRole=role, owner=owner, status=status,
                              startedMin=started, completedMin=completed, note=""))

    today.append(dict(
        id=did, bed=bed, patientId=f"P-{rng.integers(100000, 999999)}", age=age, payerType=payer,
        insurer=insurer, numMedicines=n_meds, hasReturns=has_returns,
        advisedMin=rel(advised_at), inProgressAtAdvice=in_progress, steps=step_list,
    ))
    today_rows_for_model.append(dict(
        discharge_id=did, age=age, payer_type=payer, insurer=insurer, hour_advised=h,
        day_of_week=advised_at.strftime("%a"), is_weekend=advised_at.weekday() >= 5, num_medicines=n_meds,
        has_returns=has_returns, in_progress_at_advice=in_progress,
    ))

for d in today:
    states = "".join({"done": "●", "in_progress": "◐", "waiting": "◔", "not_started": "○", "not_needed": "–"}[x["status"]] for x in d["steps"])
    print(f"Bed {d['bed']:>2}  {d['payerType']:<12} {states}")

# %% [markdown]
# ## Save everything

# %%
discharges.to_csv(OUT / "discharges.csv", index=False)
steps.to_csv(OUT / "steps.csv", index=False)
pd.DataFrame(today_rows_for_model).to_csv(OUT / "today_features.csv", index=False)

public_cols = [c for c in discharges.columns if not c.startswith("_")]   # hidden factors stay out of the app
(APP_DATA / "discharges.json").write_text(discharges[public_cols].to_json(orient="records", indent=1))
(APP_DATA / "steps.json").write_text(steps.to_json(orient="records", indent=1))
(APP_DATA / "today.json").write_text(json.dumps(
    {"note": "Synthetic data, for demonstration only. Times are minutes relative to when the demo opens.",
     "ward": WARD, "discharges": today}, indent=1))
print("Saved to", OUT.resolve(), "and", APP_DATA.resolve())

# %% [markdown]
# ## Compact history for the Insights screen
# One small record per past discharge: when it was advised and left, the total time,
# and how long each step took. The app uses the step times for the what-if estimate.

# %%
durations = (steps.dropna(subset=["wait_minutes"])
             .pivot(index="discharge_id", columns="step_id", values="wait_minutes")
             .drop(columns=["advised"], errors="ignore").round(1))
history = []
for _, r in discharges.iterrows():
    dur = {k: float(v) for k, v in durations.loc[r.discharge_id].items() if pd.notna(v)}
    history.append(dict(
        id=r.discharge_id, date=r.advised_at[:10], payer=r.payer_type, insurer=r.insurer,
        advisedAt=r.advised_at, leftAt=r.left_at, tat=r.tat_minutes,
        bottleneck=r.bottleneck_step, steps=dur,
    ))
(APP_DATA / "history.json").write_text(json.dumps(
    {"note": "Synthetic data, for demonstration only.", "discharges": history}, separators=(",", ":")))
print(len(history), "records,", round((APP_DATA / "history.json").stat().st_size / 1024), "KB")
