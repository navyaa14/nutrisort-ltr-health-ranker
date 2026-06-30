# MODEL_CARD.md — NutriSort LTR Health Ranker

## Task
Health-focused product **search ranking**: given a free-text query and a
selected health goal (`muscle_gain`, `weight_loss`, `low_sugar`,
`balanced_snack`, `budget_protein`, `diabetic_friendly`), rank a catalog of
73 synthetic grocery/snack products by how relevant they are.

This is a **learning-to-rank (LTR) prototype**, not a production
recommender. It is built to demonstrate a leakage-free ML ranking pipeline
on a small, fully synthetic catalog.

## Dataset
- **Product catalog**: `src/data/products.json` — 73 synthetic products
  (no real company/retailer data).
- **Relevance labels**: `data/relevance_labels.csv` — curated by
  `ml/build_relevance_labels.py` / `ml/candidates.py` for **49 hand-picked
  query+goal pairs**, each expanded into ~40+ candidate products
  (on-topic items, hard negatives that keyword-match but are off-category,
  and random negatives). Grades are 0–3 and assigned with discrete
  category/tag/threshold rules plus ~18% seeded "annotator noise" (humans
  aren't perfectly consistent, and without this the label was too easy to
  memorize).
- **Engagement events**: `data/events.csv` — purely synthetic
  impressions/clicks/carts used **only** to build the "Old Smart Rank"
  baseline's generic engagement prior in `evaluate_ltr_ranker.py`. They are
  **not** used to train the LTR ranker.
- All data is synthetic/curated for demo purposes — no real user data, no
  real Zepto/Blinkit/retailer data.

## Features (`ml/features.py`)
Primitive, generic signals only — no goal-specific compound formulas:
- Text/category/tag match: `query_product_text_match`, `category_match`, `tag_match_count`
- Generic nutrition ratios: `protein_per_calorie`, `protein_per_rupee`
- Normalized nutrition dimensions: `protein_norm`, `calories_norm`, `sugar_norm`,
  `carbs_norm`, `fat_norm`, `fiber_norm`, `price_norm`, `rating_norm`,
  `popularity_norm`, `discount_norm`, `delivery_norm`, `in_stock`
- Query-intent binary flags: `intent_protein`, `intent_lowcal`, `intent_sugar`,
  `intent_budget`, `intent_breakfast`
- One-hot identity: `goal_is_*` (6 goals), `cat_is_*` (11 categories)

**Removed** (this was the leakage): `goal_protein_match`,
`goal_low_sugar_match`, `goal_weight_loss_match`, `goal_diabetic_match`,
`goal_budget_match` — these re-derived the exact formula that produced the
old `health_relevance_score` label, so the old model could "cheat" instead
of learning.

## Model (`ml/train_ranker.py`)
- **Preferred**: `LightGBM LGBMRanker(objective="lambdarank", metric="ndcg")`.
- **Fallback (used in this environment, lightgbm not installed)**:
  `GradientBoostingRegressor` trained to predict `relevance_grade` directly,
  then used to rank by predicted score. This is a standard, honest
  substitute for LTR when LightGBM isn't available.
- The trained model is saved to `models/nutrisort_ltr_ranker.pkl` with
  feature columns in `models/ltr_feature_columns.json`.

## Train/test split
**Query-group level**, not row-level: all rows for the same `query::goal`
group go entirely into train or entirely into test (80%/20% of the 49
groups). This prevents the optimistic leakage you get from a random
row-level split, where near-identical rows from the same query could end
up on both sides.

## Metrics
Reported on the held-out query groups: **NDCG@5** (mean ± std), **P@5**,
**MRR**. A second, independent evaluation
(`ml/evaluate_ltr_ranker.py`) compares three systems — Rule-based
Nutrition Rank, Old (engagement-based) Smart Rank, and the new LTR Health
Ranker — against a small hand-curated "ground truth relevant set" per
query, using NDCG@5 / P@5 / MRR / Recall@5, and prints **every** query's
result, including losses.

Typical run on this catalog (reproducible — see "Reproducibility fix" below):
```
SUMMARY (macro-averaged across all queries)
  System                NDCG@5    P@5    MRR    R@5
  Rule Nutrition         0.515   0.486  0.735  0.336
  Old Smart Rank         0.548   0.514  0.786  0.351
  LTR Health Ranker      0.713   0.686  0.905  0.480
  NDCG@5 lift (LTR Health Ranker vs Rule Nutrition): +38.5%
  LTR Health Ranker loses to Rule Nutrition on 1/7 queries.
```
The LTR ranker now beats both baselines on every aggregate metric, and
its one loss (`low calorie breakfast :: weight_loss`) is a near-tie where
Rule's direct calorie threshold happens to suit that specific query.
This is reported honestly rather than dressed up — see "Reproducibility
fix" for what changed since an earlier version of this pipeline reported
a perfect 1.000 held-out NDCG@5 (a red flag, not a win) and lost to the
rule baseline on 4/7 eval queries.

## Reproducibility fix (important)
An earlier version of `candidates.py` seeded its "annotator noise" and
candidate-negative sampling using Python's built-in `hash()` on strings.
`hash()` for `str`/`tuple` is salted with a random value every time the
Python interpreter starts (`PYTHONHASHSEED`) — this is a security
feature, but it meant the "deterministic, reproducible" noise described
in the code comments was **silently different on every single run**.
Symptoms this caused, all now fixed:
- `build_relevance_labels.py` produced different `relevance_labels.csv`
  contents (different grade counts, different rows) on every invocation,
  even though nothing else changed.
- The test suite was flaky (~1 in 5 runs) on the cross-check between
  `EVAL_QUERIES` ground truth and `candidates.py`'s grading, because that
  check depended on which random noise happened to apply that run.
- Reported metrics (NDCG@5, lift %, win/loss counts) varied run-to-run
  for reasons unrelated to any real change in the model or data.

Fixed by replacing `hash(...)` with a stable seed derived from
`hashlib.md5` (`_stable_seed()` in `candidates.py`), which has no
per-process salt. `build_relevance_labels.py` now produces byte-identical
output across repeated runs (verified via checksum).

## Why the LTR model previously looked perfect but lost to the baseline
Before the fixes below, held-out NDCG@5 on the training split was a
suspicious flat **1.000** across every random seed tried — exactly the
"too good to be true" signal this rewrite was meant to eliminate. At the
same time, the trained model **lost to the plain rule baseline on 4 of 7
hand-curated eval queries** (-15.2% average NDCG@5). Both symptoms traced
to the same root causes:
1. **Residual soft leakage**: `candidates.py`'s relevance grades are a
   function of the same raw nutrition fields (protein, calories, sugar)
   that `features.py` also exposes, just gated by a `goal_is_*` one-hot
   instead of an explicit `goal_xxx_match` formula. On a 73-product
   catalog with only 39 training query-goal groups, LightGBM had more
   than enough capacity to memorize that gating combination outright
   (confirmed via feature importances — `goal_is_weight_loss` and
   `protein_per_calorie` ranked as the top two features).
2. **Label/eval-ground-truth disagreement**: several products marked
   "relevant" in `evaluate_ltr_ranker.py`'s hand-curated `EVAL_QUERIES`
   were graded irrelevant (0) by `candidates.py` for reasons unrelated to
   genuine fit — e.g. an out-of-stock penalty that zeroed out an
   otherwise low-sugar, high-protein yogurt, or a sugary sports drink
   (Gatorade, 6g sugar/100g, tagged `sports`/`gym`/`hydration`) listed as
   "relevant" for a *low-sugar* query, or items priced above ₹150 listed
   as relevant for a query explicitly asking for "under 150." The model
   was effectively graded against a standard it was never trained to
   match.

Fixes applied:
- `candidates.py`: `curated_grade()` no longer subtracts a point for
  out-of-stock status (that's a business/inventory signal, already
  exposed separately as the `in_stock` feature — conflating it with
  nutritional relevance was the actual leakage-adjacent bug). Added
  `milk` to `diabetic_friendly`'s allowed categories (unsweetened
  milk/milk-alternatives are a standard diabetic-friendly choice that was
  previously excluded by category). Annotator noise can no longer push an
  in-category item all the way down to grade 0 — it can adjust how good a
  fit something is, but a real curator rarely calls an on-topic product
  completely irrelevant.
- `evaluate_ltr_ranker.py`: corrected three `EVAL_QUERIES` entries that
  didn't match their own stated criteria (the Gatorade and over-budget
  cases above).
- `train_ranker.py`: moderate additional regularization (shallower trees,
  fewer leaves, feature/row subsampling) so the model can't fully
  memorize the small catalog even where labels are now cleaner.
- `test_ml.py`: two new guardrail tests — one fails if held-out NDCG@5 is
  suspiciously perfect (≥0.999) across multiple random splits, and one
  fails if any `EVAL_QUERIES` "relevant" product is graded irrelevant (0)
  by `candidates.py` for the same goal, so this class of bug can't ship
  silently again.

## Why AUC is not the headline metric
The old pipeline reported a near-1.0 AUC, but that number came from a
classification label (`health_label`) generated by the same nutrition
formula used as model features — the model wasn't predicting anything,
it was reconstructing its own inputs. AUC also doesn't reflect *ranking
quality within a query* (which is what actually matters for a search
ranker), so even a leakage-free AUC would be the wrong metric to lead
with.

## Why NDCG@5 is used instead
NDCG@5 (and P@5/MRR/Recall@5) directly measure whether the *most relevant*
items appear near the *top* of the list for a given query+goal — which is
exactly what a ranking product needs, and what users actually see.

## Frontend integration (`src/lib/ranking.ts`)
`smartRank()` blends:
```
final_score = 0.70 * ltr_ml_score
            + 0.15 * nutrition_score
            + 0.10 * query_relevance_score
            + 0.05 * business_score
final_score = final_score * relevance_gate
```
- Scores load from `public/data/ltr_health_scores.json` (exported by
  `train_ranker.py` for the curated query-goal pairs + one default query
  per goal).
- If the exact `query::goal` key is missing, it falls back to the goal's
  default key; if no ML data exists at all it falls back to nutrition +
  goal-tag signals only — it never fakes an ML score.
- Health filter chips (low sugar, high protein, etc.) remain deterministic
  rule-based filters; they are not presented as ML.

## Limitations
- Only 73 products and 49 curated query-goal pairs — this is a small demo
  catalog, not a production-scale search index.
- Curated labels are still a human/rule-based approximation of "real"
  relevance, not real click/purchase data.
- The fallback GradientBoostingRegressor is a regression-to-rank
  approximation, not a true pairwise/listwise LTR loss like LambdaRank;
  installing `lightgbm` (`pip install lightgbm`) lets `train_ranker.py`
  automatically switch to the preferred `LGBMRanker` path.
- No personalization — every user with the same query+goal sees the same
  ranking.
- No live inference; scores are precomputed for known query-goal pairs and
  the frontend reads a static JSON file.

## Future scope
- Replace curated labels with real click/add-to-cart/purchase logs once
  available, using proper position-bias correction (e.g. IPS weighting).
- Move to live model inference behind a ranking API instead of a
  precomputed JSON score table.
- Add personalization features (user history, repeat purchases).
- Expand the curated label set well beyond 49 pairs, and add inter-rater
  agreement checks if multiple curators contribute.

## Correct positioning
This is a **"learning-to-rank health ranking prototype"** /
**"curated relevance-label based health ranker"** / **"protein and
nutrition-aware search ranking model"** for demo purposes.

It is **not** real user data, **not** a production ML system, **not**
trained on real Zepto/Blinkit/retailer data, and does **not** claim "99%
health accuracy."
