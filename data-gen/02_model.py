# %% [markdown]
# # 02 · Late-discharge model (archived experiment)
#
# **Archived 7 Dec 2026.** Nurse research showed predictions weren't trusted or needed, so the app
# no longer reads anything from this model. Kept to show the work; output now goes to `archive/`.
#
# **Question:** at the moment the doctor advises discharge, will this one take longer than
# 3 hours, and which step is most likely to hold it up?
#
# Plan, in plain words:
# 1. Use only facts known **at the moment of advice** (no peeking at how it turned out).
# 2. Build a dumb baseline: "TPA cases are late X% of the time, so every TPA case gets X%".
# 3. Train a gradient-boosting model (many small decision trees, each fixing the last one's mistakes).
# 4. Check it beats the baseline on discharges it has never seen.
# 5. Turn its reasoning into short sentences a nurse can read.
#
# Honesty note: the data is synthetic. The model can only rediscover patterns we wrote into
# the generator; real performance needs real hospital data.

# %%
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.calibration import calibration_curve
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.metrics import accuracy_score, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.tree import DecisionTreeClassifier

SEED = 42
OUT = Path("output")
APP_DATA = Path("archive")  # archived: the app no longer reads predictions (PRD add-on, M8)

df = pd.read_csv(OUT / "discharges.csv")
today = pd.read_csv(OUT / "today_features.csv")
print(len(df), "historical discharges ·", f"{df.late.mean():.0%} were late (over 3 hours)")

# %% [markdown]
# ## Features (inputs)
# Only things the charge nurse knows when the doctor says "discharge".
# `left_at`, `tat_minutes`, step waits and the hidden staffing columns are **never** used.

# %%
FEATURES_RAW = ["payer_type", "insurer", "hour_advised", "day_of_week", "is_weekend",
                "num_medicines", "has_returns", "in_progress_at_advice", "age"]
DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

def to_features(frame):
    X = frame[FEATURES_RAW].copy()
    X["day_of_week"] = X["day_of_week"].map({d: i for i, d in enumerate(DAYS)})
    X["is_weekend"] = X["is_weekend"].astype(int)
    X["has_returns"] = X["has_returns"].astype(int)
    # Turn text categories into 0/1 columns ("is this payer TPA? yes/no").
    X = pd.get_dummies(X, columns=["payer_type", "insurer"], dtype=int)
    return X

X_all = to_features(pd.concat([df, today], ignore_index=True))
X = X_all.iloc[: len(df)]
X_today = X_all.iloc[len(df):]
y = df["late"].astype(int)

# 75% to learn from, 25% held back as an exam. "Stratified" keeps the late/on-time mix equal.
X_train, X_test, y_train, y_test, df_train, df_test = train_test_split(
    X, y, df, test_size=0.25, stratify=y, random_state=SEED)
print(f"Train: {len(X_train)}  Test: {len(X_test)}")

# %% [markdown]
# ## Baseline: late rate by payer type
# Every discharge gets its payer group's historical late rate. If our model can't beat this,
# it isn't worth showing to nurses.

# %%
payer_rate = df_train.groupby("payer_type")["late"].mean()
baseline_test = df_test["payer_type"].map(payer_rate)
auc_base = roc_auc_score(y_test, baseline_test)
print("Late rate by payer (training data):")
print(payer_rate.round(2))
print(f"\nBaseline ROC-AUC: {auc_base:.3f}")

# %% [markdown]
# ## The model
# ROC-AUC reads as: "pick one late and one on-time discharge at random; how often does the
# model give the late one the higher risk?" 0.5 = coin flip, 1.0 = perfect.

# %%
model = GradientBoostingClassifier(n_estimators=150, max_depth=2, learning_rate=0.05,
                                   subsample=0.8, min_samples_leaf=10, random_state=SEED)
model.fit(X_train, y_train)
p_test = model.predict_proba(X_test)[:, 1]
auc_model = roc_auc_score(y_test, p_test)
print(f"Model ROC-AUC:    {auc_model:.3f}")
print(f"Baseline ROC-AUC: {auc_base:.3f}")
print("Model beats baseline ✔" if auc_model > auc_base else "Model does NOT beat baseline ✘")

# %% [markdown]
# ## Calibration (5 bins)
# When the model says "60%", are about 60% of those discharges actually late?

# %%
frac_late, mean_pred = calibration_curve(y_test, p_test, n_bins=5, strategy="quantile")
calib = pd.DataFrame({"model said": mean_pred.round(2), "actually late": frac_late.round(2)})
print(calib.to_string(index=False))

# %% [markdown]
# ## What the model leans on (feature importance)
# Age has no effect in the generator, so it should come out near the bottom. That's a
# useful check that the model isn't inventing patterns.

# %%
importance = pd.Series(model.feature_importances_, index=X.columns).sort_values(ascending=False)
print(importance.round(3).head(12).to_string())

# %% [markdown]
# ## Which step will hold it up?
# Second question. Baseline: "the most common bottleneck for this payer type".
# Model: one small decision tree (easy to explain), using the same features.

# %%
yb = df["bottleneck_step"]
yb_train, yb_test = yb.loc[X_train.index], yb.loc[X_test.index]

rule = df_train.groupby("payer_type")["bottleneck_step"].agg(lambda s: s.value_counts().index[0])
acc_rule = accuracy_score(yb_test, df_test["payer_type"].map(rule))

tree = DecisionTreeClassifier(max_depth=4, min_samples_leaf=10, random_state=SEED).fit(X_train, yb_train)
acc_tree = accuracy_score(yb_test, tree.predict(X_test))
print("Most-common-by-payer rule:", rule.to_dict())
print(f"Rule accuracy: {acc_rule:.2f}   Tree accuracy: {acc_tree:.2f}")
use_tree = acc_tree > acc_rule + 0.02     # only use the tree if it's clearly better
print("Using:", "decision tree" if use_tree else "payer rule (simpler, as good)")

def predict_bottleneck(frame_raw, frame_X):
    return tree.predict(frame_X) if use_tree else frame_raw["payer_type"].map(rule).values

# %% [markdown]
# ## Turning the model into reasons
# For each discharge we ask: "how much does the risk drop if this one fact were ordinary?"
# (ordinary = the most typical value in the history). The facts that move the risk most
# become the plain-language reasons in the app's AI panel.

# %%
STEP_LABEL = {"orders": "Nurse orders", "summary": "Discharge summary", "bill": "Final bill",
              "tpa": "TPA approval", "pharmacy": "Pharmacy", "settle": "Bill settlement",
              "gatepass": "Gate pass"}

typical = {"hour_advised": 10, "day_of_week": "Tue", "is_weekend": False,
           "num_medicines": int(df.num_medicines.median()), "has_returns": False,
           "in_progress_at_advice": 0, "payer_type": "Cash", "insurer": "None",
           "age": int(df.age.median())}

slow_insurer_tat = df[df.insurer == "Suraksha Health TPA"].tat_minutes.median() / 60
tpa_tat = df[df.payer_type == "TPA"].tat_minutes.median() / 60
govt_tat = df[df.payer_type == "Govt scheme"].tat_minutes.median() / 60
pm_tat = df[df.hour_advised >= 14].tat_minutes.median() / 60
we_tat = df[df.is_weekend].tat_minutes.median() / 60

def reason_text(key, row):
    if key == "payer":
        if row["insurer"] == "Suraksha Health TPA":
            return f"Cases with {row['insurer']} usually take about {slow_insurer_tat:.1f} hours in total."
        if row["payer_type"] == "TPA":
            return f"Insurance (TPA) cases need approval first and usually take about {tpa_tat:.1f} hours."
        if row["payer_type"] == "Govt scheme":
            return f"Government-scheme cases need pre-authorisation and usually take about {govt_tat:.1f} hours."
        return None
    if key == "hour" and row["hour_advised"] >= 14:
        return f"Advised after 2 pm, when billing and pharmacy queues are longer (about {pm_tat:.1f} hours)."
    if key == "weekend" and bool(row["is_weekend"]):
        return f"Weekend discharges run slower here (about {we_tat:.1f} hours)."
    if key == "busy" and row["in_progress_at_advice"] >= 2:
        return f"{int(row['in_progress_at_advice'])} other discharges were already in progress on the ward."
    if key == "meds" and (row["num_medicines"] >= 9 or row["has_returns"]):
        bits = []
        if row["num_medicines"] >= 9: bits.append(f"{int(row['num_medicines'])} medicines to issue")
        if row["has_returns"]: bits.append("returns to process")
        return "Pharmacy has " + " and ".join(bits) + "."
    return None

GROUPS = {"payer": ["payer_type", "insurer"], "hour": ["hour_advised"],
          "weekend": ["day_of_week", "is_weekend"], "busy": ["in_progress_at_advice"],
          "meds": ["num_medicines", "has_returns"]}

def explain(frame_raw):
    base_p = model.predict_proba(to_features_like(frame_raw))[:, 1]
    effects = {}
    for g, cols in GROUPS.items():
        alt = frame_raw.copy()
        for c in cols: alt[c] = typical[c]
        effects[g] = base_p - model.predict_proba(to_features_like(alt))[:, 1]
    out = []
    for i in range(len(frame_raw)):
        row = frame_raw.iloc[i]
        ranked = sorted(GROUPS, key=lambda g: -effects[g][i])
        reasons = [t for g in ranked if effects[g][i] > 0.02 and (t := reason_text(g, row))][:3]
        out.append((float(base_p[i]), reasons))
    return out

def to_features_like(frame_raw):
    # Same columns as training, in the same order (missing dummy columns filled with 0).
    return to_features(frame_raw).reindex(columns=X.columns, fill_value=0)

def level(p):
    return "High" if p >= 0.6 else "Medium" if p >= 0.35 else "Low"

# %% [markdown]
# ## Export predictions for the app
# One entry per discharge: risk %, risk level in words, likely bottleneck step, reasons.

# %%
preds = {}
for frame_raw in (df, today):
    exp = explain(frame_raw)
    bn = predict_bottleneck(frame_raw, to_features_like(frame_raw))
    for i, (p, reasons) in enumerate(exp):
        did = frame_raw.iloc[i]["discharge_id"]
        if not reasons:
            reasons = ["Nothing unusual about this discharge at the moment of advice."]
        preds[did] = {"risk": round(p, 3), "level": level(p), "likelyBottleneck": str(bn[i]),
                      "likelyBottleneckLabel": STEP_LABEL[str(bn[i])], "reasons": reasons}

meta = {
    "note": "Estimates from a model trained on synthetic data designed by the owner. Real performance needs real data.",
    "targetMinutes": 180,
    "aucModel": round(auc_model, 3), "aucBaseline": round(auc_base, 3),
    "bottleneckAccuracy": round(max(acc_tree, acc_rule), 3),
    "calibration": calib.to_dict(orient="records"),
    "topFeatures": importance.head(8).round(3).to_dict(),
}
(APP_DATA / "predictions.json").write_text(json.dumps({"meta": meta, "byId": preds}, indent=1))

for _, r in today.iterrows():
    p = preds[r.discharge_id]
    print(f"{r.discharge_id} {r.payer_type:<12} {p['level']:<6} {p['risk']:.0%}  → {p['likelyBottleneckLabel']}")
    for t in p["reasons"]: print("      ·", t)

# %% [markdown]
# ## Lookup grid for new discharges
# The app has no live model. When a nurse starts a new discharge in the demo, it looks up
# the model's estimate here by insurer, hour advised and weekday/weekend. Everything else
# (medicines, ward load, age) is set to a typical value, so these are rougher than above.

# %%
combos = []
for payer, insurer in [("Cash", "None"), ("Corporate", "Corporate tie-up"), ("Govt scheme", "PM-JAY (state)"),
                       *[("TPA", i) for i in ["Suraksha Health TPA", "Navjeevan Insurance", "Kavach General", "Arogya Plus"]]]:
    for hour in range(8, 19):
        for weekend in (False, True):
            combos.append(dict(discharge_id=f"{insurer}|{hour}|{int(weekend)}", payer_type=payer, insurer=insurer,
                               hour_advised=hour, day_of_week="Sat" if weekend else "Tue", is_weekend=weekend,
                               num_medicines=typical["num_medicines"], has_returns=False,
                               in_progress_at_advice=2, age=typical["age"]))
grid_raw = pd.DataFrame(combos)
grid = {}
for i, (p, reasons) in enumerate(explain(grid_raw)):
    r = grid_raw.iloc[i]
    bn = str(rule[r.payer_type])
    # Ward load and medicines were filled with typical values, so don't show reasons about them.
    reasons = [t for t in reasons if "other discharges" not in t and not t.startswith("Pharmacy has")]
    grid[r.discharge_id] = {"risk": round(p, 3), "level": level(p), "likelyBottleneck": bn,
                            "likelyBottleneckLabel": STEP_LABEL[bn],
                            "reasons": reasons or ["Nothing unusual about this discharge at the moment of advice."]}
data = json.loads((APP_DATA / "predictions.json").read_text())
data["grid"] = grid
(APP_DATA / "predictions.json").write_text(json.dumps(data, indent=1))
print(len(grid), "grid entries, e.g.", grid["Suraksha Health TPA|15|0"])
