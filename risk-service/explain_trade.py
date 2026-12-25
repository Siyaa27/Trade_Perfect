"""
Explain ONE trade's FinalScore term by term (rules + ML + SHAP).

    FinalScore = 0.7 x Rule_Score  +  0.3 x ML_Score
    Rule_Score = sum of spec rule points (capped at 1.0)
    ML_Score   = SHAP base value + sum of SHAP values of all 11 features   (exact)

So the FinalScore splits EXACTLY into:
    0.7 x each rule's points  +  0.3 x base  +  0.3 x each feature's SHAP value

Run from risk-service folder:
    python scripts/explain_trade.py                 (built-in example trade)
    python scripts/explain_trade.py my_trade.json   (your own trade, same fields as the API)
"""
import sys, json
sys.path.append(".")
import pandas as pd
from app.engine import scoring
from app.engine.features import features, rules_fired

# ---------------- 1. The trade ----------------
if len(sys.argv) > 1:
    trade = json.load(open(sys.argv[1]))
else:
    trade = {"tradeId": "DEMO1", "tradeType": "BUY", "symbol": "AAPL", "quantity": 1200, "price": 185.5,
             "counterparty": "BLACKROCK", "tradeDate": "2026-10-12", "settlementDate": "2026-10-17",
             "accountId": "ACC1001", "traderName": "Demo", "ssiMatched": False, "currencyMatched": False}

if scoring.MODEL is None:
    sys.exit("Model not found (artifacts/models/rf-v1/model.joblib). Run from the risk-service folder.")

# ---------------- 2. Same steps as the live API ----------------
d = scoring._to_frame([trade])
f = features(d, scoring.CP_FAIL_COUNT, pd.Timestamp.today().normalize())   # asOfMode TODAY
row = f.iloc[0]
X = f[scoring.FEATURES]

fired = rules_fired(row)                                   # rule name -> points
raw_rule = sum(fired.values())
rule = float(row["ruleScore"])                             # capped at 1.0
ml = float(scoring.MODEL.predict_proba(X)[0, 1])
shap_vals = pd.Series(scoring._shap_fail(X)[0], index=scoring.FEATURES)
base = scoring.EXPLAINER.expected_value
base = float(base[1] if hasattr(base, "__len__") else base)
final = 0.3 * ml + 0.7 * rule
status = "EXCEPTION" if final >= 0.7 else "MONITOR" if final >= 0.5 else "PASS"

# plain-English meaning of each feature
MEANING = {
    "ssi": lambda v: "SSI matched" if v == 1 else "SSI NOT matched",
    "currency": lambda v: "Currency matched" if v == 1 else "Currency NOT matched",
    "quantity": lambda v: f"Quantity = {int(v)}",
    "qtyOutOfRange": lambda v: "Quantity outside 100-5000" if v == 1 else "Quantity inside normal range 100-5000",
    "days": lambda v: f"{int(v)} day(s) between trade and settlement",
    "weekend": lambda v: "Settles on a WEEKEND" if v == 1 else "Settles on a weekday",
    "settleDay": lambda v: "Settlement day = " + ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][int(v)],
    "buy": lambda v: "BUY trade" if v == 1 else "SELL trade",
    "price": lambda v: f"Price = {v:,.2f}",
    "tierPoints": lambda v: f"Counterparty tier points = {v:.2f}",
    "ruleScore": lambda v: f"Rule score = {v:.2f} (all rule breaches together)",
}
WHY_RULE = {
    "SSI not matched": "Spec 3.2.2 - unmatched SSI is the #1 cause of settlement failure",
    "Currency not matched": "Spec 3.2.3 - settlement currency differs from the counterparty's",
    "Settlement date in the past": "Spec 3.2.4 - settlement date already passed",
    "Weekend settlement": "Spec 3.2.4 - markets are closed on weekends",
    "Settlement more than 15 days away": "Spec 3.2.4 - unusually long settlement period",
    "High-failure counterparty tier": "Spec 3.2.5 - counterparty with many historical failures",
    "Quantity above 5000": "Spec 3.2.6 - unusually large quantity",
    "Quantity below 100": "Spec 3.2.6 - unusually small quantity",
}

line = "=" * 78
print(line)
print(f"TRADE {trade['tradeId']}: {trade['tradeType']} {trade['quantity']} {trade['symbol']} @ {trade['price']} "
      f"| {trade['counterparty']} | trade {trade['tradeDate']} -> settle {trade['settlementDate']}")
print(f"SSI matched: {trade['ssiMatched']} | Currency matched: {trade['currencyMatched']}")
print(line)

# ---------------- 3. RULES ----------------
print("\nSTEP 1 - RULE ENGINE (Decision Logic 3.2)  -> 70% of the final score")
if fired:
    for name, pts in fired.items():
        print(f"  + {pts:.2f}  {name:34s} ({WHY_RULE.get(name, '')})")
else:
    print("  no rule fired")
print(f"  Rule_Score = {' + '.join(f'{p:.2f}' for p in fired.values()) or '0'} = {raw_rule:.2f}"
      + (f" -> capped to {rule:.2f}" if raw_rule > 1 else ""))
if row["weekend"] or row["days"] > 15 or row["_past"]:
    print("  (settlement date: only the biggest of past / weekend / >15 days counts)")

# ---------------- 4. ML + SHAP ----------------
print("\nSTEP 2 - ML MODEL (Random Forest, 300 trees)  -> 30% of the final score")
print(f"  ML_Score = probability this trade FAILS = {ml:.4f}")
print(f"\n  SHAP explains this probability:")
print(f"  start (base value) = {base:.4f}   <- average failure probability the model learned from history")
for feat, v in shap_vals.sort_values(key=abs, ascending=False).items():
    arrow = "UP  " if v > 0.0005 else "DOWN" if v < -0.0005 else "none"
    print(f"    {v:+.4f}  pushes risk {arrow}  | {feat:13s} | {MEANING[feat](row[feat])}")
print(f"  base {base:.4f} + sum of SHAP {shap_vals.sum():+.4f} = {base + shap_vals.sum():.4f}  (= ML_Score {ml:.4f})")

# ---------------- 5. FINAL SCORE ----------------
print("\nSTEP 3 - FINAL SCORE")
print(f"  FinalScore = 0.3 x ML + 0.7 x Rule = 0.3 x {ml:.4f} + 0.7 x {rule:.4f} = {final:.4f}")
print(f"  Status: {status}   (PASS < 0.5 | MONITOR 0.5-0.7 | EXCEPTION >= 0.7)")

# ---------------- 6. CONTRIBUTION OF EVERY TERM ----------------
print("\nSTEP 4 - WHERE EVERY POINT OF THE FINAL SCORE COMES FROM")
terms = []
cap = rule / raw_rule if raw_rule > 1 else 1.0            # if Rule_Score was capped, scale rule terms down
for name, pts in fired.items():
    terms.append(("RULE", name, 0.7 * pts * cap))
terms.append(("ML", "Model starting point (base value)", 0.3 * base))
for feat, v in shap_vals.items():
    terms.append(("ML", f"SHAP: {MEANING[feat](row[feat])}", 0.3 * v))
terms.sort(key=lambda t: -abs(t[2]))
print(f"  {'source':6s} {'term':55s} {'adds':>8s}")
for src, name, val in terms:
    if abs(val) >= 0.0005:
        print(f"  {src:6s} {name[:55]:55s} {val:+8.4f}")
print(f"  {'':6s} {'TOTAL':55s} {sum(t[2] for t in terms):8.4f}   (= FinalScore {final:.4f})")

# ---------------- 7. PLAIN ENGLISH + WHAT TO FIX ----------------
print("\nSTEP 5 - EXPLANATION FOR THE OPERATOR")
up = shap_vals[shap_vals > 0.0005].sort_values(ascending=False).head(3)
down = shap_vals[shap_vals < -0.0005].sort_values().head(2)
print(f"  This trade is {status} with score {final:.2f}.")
if fired:
    print("  Bank rules broken: " + ", ".join(fired) + ".")
if len(up):
    print("  The ML model sees higher risk because: " + "; ".join(MEANING[k](row[k]) for k in up.index) + ".")
if len(down):
    print("  Lowering the risk: " + "; ".join(MEANING[k](row[k]) for k in down.index) + ".")
if fired:
    print("\n  What to fix (biggest rule first):")
    for i, name in enumerate(sorted(fired, key=fired.get, reverse=True), 1):
        print(f"    {i}. {scoring.FIXES[name]}")

    # what-if: re-score the trade (rules + ML) with one fix applied
    fixes = {}
    if "SSI not matched" in fired:
        fixes["SSI re-confirmed"] = dict(trade, ssiMatched=True)
    if "Currency not matched" in fired:
        fixes["Currency aligned"] = dict(trade, currencyMatched=True)
    if "SSI not matched" in fired and "Currency not matched" in fired:
        fixes["SSI + currency fixed"] = dict(trade, ssiMatched=True, currencyMatched=True)
    if fixes:
        print("\n  What-if (trade fully re-scored, rules + ML):")
        for label, t in fixes.items():
            r = scoring.score_trades([t], "TODAY")[0]
            print(f"    {label:22s}: {final:.2f} {status} -> {r['finalScore']:.2f} {r['riskStatus']}")
else:
    print("  No action needed.")
print(line)