"""
predict.py
----------
Load the trained LTR Health Ranker and score products for a given query+goal.
"""
import json, os, pickle
from features import FEATURE_COLUMNS, PRODUCT_MAP, extract_features
from ranker_model import SklearnRankerWrapper  # noqa: F401 (needed for unpickling)

BASE_DIR       = os.path.dirname(__file__)
MODEL_PATH     = os.path.join(BASE_DIR, "..", "models", "nutrisort_ltr_ranker.pkl")
FEAT_COLS_PATH = os.path.join(BASE_DIR, "..", "models", "ltr_feature_columns.json")


def predict(query: str, goal: str, top_k: int = 10):
    if not os.path.exists(MODEL_PATH):
        raise FileNotFoundError(f"Model not found: {MODEL_PATH}\nRun: python train_ranker.py")
    with open(MODEL_PATH, "rb") as f:
        model = pickle.load(f)
    with open(FEAT_COLS_PATH) as f:
        feat_cols = json.load(f)

    pids = list(PRODUCT_MAP.keys())
    X = []
    for pid in pids:
        row   = {"query": query, "product_id": pid, "user_goal": goal}
        feats = extract_features(row)
        X.append([feats[col] for col in feat_cols])
    preds = model.predict(X)
    raw = {pid: float(v) for pid, v in zip(pids, preds)}

    lo, hi = min(raw.values()), max(raw.values())
    spread = hi - lo
    if spread > 1e-9:
        scores = {pid: 0.05 + 0.95 * (s - lo) / spread for pid, s in raw.items()}
    else:
        scores = {pid: 0.05 for pid in raw}

    ranked = sorted(scores.items(), key=lambda x: x[1], reverse=True)
    print(f"\nLTR Health Ranker scores for: '{query}' | Goal: {goal}")
    print(f"{'Rank':<5} {'Product ID':<12} {'Score':>6}  Product Name")
    print("-" * 65)
    for rank, (pid, score) in enumerate(ranked[:top_k], start=1):
        name = PRODUCT_MAP[pid].get("name", "?")[:35]
        print(f"{rank:<5} {pid:<12} {score:>6.3f}  {name}")
    return ranked


if __name__ == "__main__":
    predict("high protein snacks", "muscle_gain")
    predict("diabetic friendly snacks", "diabetic_friendly")
    predict("budget protein under 150", "budget_protein")
