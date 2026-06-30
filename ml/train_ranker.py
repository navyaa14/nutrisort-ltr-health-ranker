"""
train_ranker.py
----------------
Trains the NutriSort LTR Health Ranker on curated relevance_grade labels
(data/relevance_labels.csv) — NOT on any label derived from the same
formula used as a model feature.

Preferred model: LightGBM LGBMRanker (lambdarank). If lightgbm is not
installed in this environment, falls back to GradientBoostingRegressor
predicting relevance_grade directly (a standard, honest fallback for
learning-to-rank when the preferred library is unavailable).

Split: query-group level (80% train / 20% test groups), so the same
query+goal pair never appears in both train and test — this avoids the
optimistic row-level random-split leakage that inflated the old model's
metrics.

Outputs:
    models/nutrisort_ltr_ranker.pkl
    models/ltr_feature_columns.json
    data/ltr_health_scores.json
    public/data/ltr_health_scores.json
"""
import csv, json, math, os, pickle, random
from collections import defaultdict

from features import FEATURE_COLUMNS, PRODUCT_MAP, extract_features

random.seed(42)

BASE_DIR           = os.path.dirname(__file__)
LABELS_PATH        = os.path.join(BASE_DIR, "..", "data", "relevance_labels.csv")
MODELS_DIR         = os.path.join(BASE_DIR, "..", "models")
MODEL_PATH         = os.path.join(MODELS_DIR, "nutrisort_ltr_ranker.pkl")
FEAT_COLS_PATH     = os.path.join(MODELS_DIR, "ltr_feature_columns.json")
SCORES_PATH        = os.path.join(BASE_DIR, "..", "data", "ltr_health_scores.json")
PUBLIC_SCORES_PATH = os.path.join(BASE_DIR, "..", "public", "data", "ltr_health_scores.json")

os.makedirs(MODELS_DIR, exist_ok=True)

try:
    from lightgbm import LGBMRanker
    HAS_LIGHTGBM = True
except ImportError:
    HAS_LIGHTGBM = False

from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from ranker_model import SklearnRankerWrapper


def load_labels():
    rows = []
    with open(LABELS_PATH, newline="") as f:
        for row in csv.DictReader(f):
            row["relevance_grade"] = int(row["relevance_grade"])
            rows.append(row)
    return rows


def group_key(row):
    return f"{row['query']}::{row['user_goal']}"


def query_group_split(rows, test_size=0.2, seed=42):
    """Split at the query+goal group level so no group leaks across train/test."""
    groups = sorted({group_key(r) for r in rows})
    rnd = random.Random(seed)
    rnd.shuffle(groups)
    n_test = max(1, round(len(groups) * test_size))
    test_groups = set(groups[:n_test])
    train_rows = [r for r in rows if group_key(r) not in test_groups]
    test_rows  = [r for r in rows if group_key(r) in test_groups]
    return train_rows, test_rows, test_groups


def to_feature_matrix(rows):
    X, y, groups = [], [], []
    for r in rows:
        feats = extract_features(r)
        X.append([feats[c] for c in FEATURE_COLUMNS])
        y.append(r["relevance_grade"])
        groups.append(group_key(r))
    return X, y, groups


def group_sizes_in_order(groups):
    """LightGBM needs contiguous group sizes; rows must already be grouped."""
    sizes = []
    cur = None
    count = 0
    for g in groups:
        if g != cur:
            if cur is not None:
                sizes.append(count)
            cur, count = g, 1
        else:
            count += 1
    sizes.append(count)
    return sizes


# ── Ranking metrics (group-level) ───────────────────────────────────────────

def dcg(rels):
    return sum(r / math.log2(i + 2) for i, r in enumerate(rels))


def ndcg_at_k(rels_sorted_by_score, k=5):
    top_k = rels_sorted_by_score[:k]
    ideal = sorted(rels_sorted_by_score, reverse=True)[:k]
    idcg = dcg(ideal)
    return dcg(top_k) / idcg if idcg > 0 else 0.0


def precision_at_k(rels_sorted_by_score, k=5):
    top_k = rels_sorted_by_score[:k]
    return sum(1 for r in top_k if r > 0) / k


def mrr_score(rels_sorted_by_score):
    for i, r in enumerate(rels_sorted_by_score):
        if r > 0:
            return 1 / (i + 1)
    return 0.0


def evaluate_groups(test_rows, y_pred, k=5):
    by_group = defaultdict(list)
    for r, p in zip(test_rows, y_pred):
        by_group[group_key(r)].append((p, r["relevance_grade"]))

    ndcgs, precs, mrrs = [], [], []
    for key, pairs in by_group.items():
        pairs.sort(key=lambda x: x[0], reverse=True)
        rels = [g for _, g in pairs]
        ndcgs.append(ndcg_at_k(rels, k))
        precs.append(precision_at_k(rels, k))
        mrrs.append(mrr_score(rels))

    def mean(xs): return sum(xs) / len(xs) if xs else 0.0
    def std(xs):
        m = mean(xs)
        return math.sqrt(sum((x - m) ** 2 for x in xs) / len(xs)) if xs else 0.0

    return {
        "ndcg5_mean": mean(ndcgs), "ndcg5_std": std(ndcgs),
        "p5_mean": mean(precs), "mrr_mean": mean(mrrs),
        "n_groups": len(by_group),
    }


def train_lightgbm(X_train, y_train, groups_train):
    sizes = group_sizes_in_order(groups_train)
    model = LGBMRanker(
        objective="lambdarank",
        metric="ndcg",
        n_estimators=80,
        learning_rate=0.05,
        max_depth=3,
        num_leaves=8,
        min_child_samples=25,
        feature_fraction=0.7,
        bagging_fraction=0.8,
        bagging_freq=1,
        verbosity=-1,
    )
    model.fit(X_train, y_train, group=sizes)
    return SklearnRankerWrapper(model, "lightgbm_lambdarank")


def train_fallback(X_train, y_train):
    model = GradientBoostingRegressor(
        n_estimators=80, max_depth=3, learning_rate=0.05,
        subsample=0.8, min_samples_leaf=10, random_state=42,
    )
    model.fit(X_train, y_train)
    return SklearnRankerWrapper(model, "GradientBoostingRegressor (fallback — lightgbm unavailable)")


# ── Score export for the frontend ───────────────────────────────────────────

def get_export_pairs():
    """Use the same curated pairs used for training, plus one default
    fallback query per goal, so every goal always has at least one
    precomputed key for the frontend to fall back to."""
    from build_relevance_labels import QUERY_GOAL_PAIRS
    pairs = set(QUERY_GOAL_PAIRS)
    default_query = {
        "muscle_gain": "high protein snacks",
        "weight_loss": "low calorie breakfast",
        "low_sugar": "low sugar drinks",
        "balanced_snack": "healthy snack",
        "budget_protein": "budget protein under 150",
        "diabetic_friendly": "diabetic friendly snacks",
    }
    for goal, q in default_query.items():
        pairs.add((q, goal))
    return sorted(pairs)


def export_scores(model):
    MIN_FLOOR = 0.05
    scores = {}
    pairs = get_export_pairs()

    for query, goal in pairs:
        key = f"{query}::{goal}"
        pids = list(PRODUCT_MAP.keys())
        X = []
        for pid in pids:
            row = {"query": query, "product_id": pid, "user_goal": goal}
            feats = extract_features(row)
            X.append([feats[c] for c in FEATURE_COLUMNS])
        preds = model.predict(X)
        raw = {pid: float(v) for pid, v in zip(pids, preds)}

        lo, hi = min(raw.values()), max(raw.values())
        spread = hi - lo
        normalized = {}
        for pid, val in raw.items():
            norm = MIN_FLOOR + (1 - MIN_FLOOR) * (val - lo) / spread if spread > 1e-9 else MIN_FLOOR
            normalized[pid] = round(norm, 4)
        scores[key] = normalized

    for path in (SCORES_PATH, PUBLIC_SCORES_PATH):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w") as f:
            json.dump(scores, f, indent=2)

    print(f"  LTR scores → {SCORES_PATH}")
    print(f"  ({len(scores)} query-goal pairs × {len(PRODUCT_MAP)} products, normalized to [{MIN_FLOOR}, 1.0])")
    print(f"  Synced → {PUBLIC_SCORES_PATH}")


def train():
    print("=" * 64)
    print("  NutriSort LTR Health Ranker — Training")
    print("=" * 64)

    if not os.path.exists(LABELS_PATH):
        raise SystemExit("relevance_labels.csv not found. Run: python build_relevance_labels.py")

    rows = load_labels()
    train_rows, test_rows, test_groups = query_group_split(rows, test_size=0.2)
    print(f"\n  {len(rows)} labeled rows across "
          f"{len({group_key(r) for r in rows})} query-goal groups")
    print(f"  Train groups: {len({group_key(r) for r in train_rows})}   "
          f"Test groups: {len(test_groups)}")

    # Group rows by group_key so LightGBM's contiguous-group requirement holds.
    train_rows.sort(key=group_key)
    X_train, y_train, groups_train = to_feature_matrix(train_rows)
    X_test, y_test, _ = to_feature_matrix(test_rows)

    if HAS_LIGHTGBM:
        print("\n  Backend: LightGBM LGBMRanker (lambdarank)")
        model = train_lightgbm(X_train, y_train, groups_train)
    else:
        print("\n  Backend: lightgbm not installed -> fallback "
              "GradientBoostingRegressor(relevance_grade)")
        model = train_fallback(X_train, y_train)

    y_pred = model.predict(X_test)
    metrics = evaluate_groups(test_rows, y_pred, k=5)

    print(f"\n  Held-out query-group evaluation ({metrics['n_groups']} groups):")
    print(f"    NDCG@5 : mean={metrics['ndcg5_mean']:.3f}  std={metrics['ndcg5_std']:.3f}")
    print(f"    P@5    : {metrics['p5_mean']:.3f}")
    print(f"    MRR    : {metrics['mrr_mean']:.3f}")
    print(f"\n  NOTE: AUC is intentionally not reported as the headline metric.")
    print(f"  See MODEL_CARD.md for why NDCG@5 is used instead.")

    with open(MODEL_PATH, "wb") as f:
        pickle.dump(model, f)
    with open(FEAT_COLS_PATH, "w") as f:
        json.dump(FEATURE_COLUMNS, f, indent=2)
    print(f"\n  Saved → {MODEL_PATH}")
    print(f"  Saved → {FEAT_COLS_PATH}")

    print("\nExporting LTR scores for frontend…")
    export_scores(model)

    print("\n" + "=" * 64)
    print(f"  Done. Backend used: {model.backend}")
    print("=" * 64)


if __name__ == "__main__":
    train()
