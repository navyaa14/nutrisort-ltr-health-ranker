"""
evaluate_ltr_ranker.py
-----------------------
Compares three ranking systems on hand-curated relevant-product sets:

  1. Rule-based Nutrition Rank  -- pure nutrition formula, no ML
  2. Old Smart Rank             -- legacy engagement-style blend (uses an
                                    empirical per-product add-to-cart rate
                                    from synthetic events.csv as a weak,
                                    GENERIC, non-health-specific signal --
                                    this represents what the ranker looked
                                    like before any health-aware ML existed)
  3. New LTR Health Ranker       -- the learning-to-rank model trained on
                                    curated relevance_grade labels

Metrics: NDCG@5, Precision@5, MRR, Recall@5.

This script does NOT hide queries where the LTR model loses to the rule
baseline -- every query's per-system numbers are printed, and the summary
states the lift (or lack of it) honestly.
"""
import csv, json, math, os

BASE_DIR        = os.path.dirname(__file__)
PRODUCTS_PATH   = os.path.join(BASE_DIR, "..", "src", "data", "products.json")
LTR_SCORES_PATH = os.path.join(BASE_DIR, "..", "data", "ltr_health_scores.json")
EVENTS_PATH     = os.path.join(BASE_DIR, "..", "data", "events.csv")

with open(PRODUCTS_PATH) as f:
    PRODUCTS = json.load(f)
PRODUCT_MAP = {p["id"]: p for p in PRODUCTS}

try:
    with open(LTR_SCORES_PATH) as f:
        LTR_SCORES = json.load(f)
except FileNotFoundError:
    LTR_SCORES = {}
    print("WARNING: ltr_health_scores.json not found -- run train_ranker.py first.")

def load_engagement_prior():
    totals, carts = {}, {}
    if not os.path.exists(EVENTS_PATH):
        return {}
    with open(EVENTS_PATH, newline="") as f:
        for row in csv.DictReader(f):
            pid = row["product_id"]
            totals[pid] = totals.get(pid, 0) + 1
            carts[pid] = carts.get(pid, 0) + int(row.get("added_to_cart", 0))
    return {pid: carts.get(pid, 0) / totals[pid] for pid in totals}


ENGAGEMENT_PRIOR = load_engagement_prior()

EVAL_QUERIES = [
    {
        "query": "high protein snacks", "goal": "muscle_gain",
        "relevant_ids": ["pb005", "pb001", "hs007", "hs003", "pbt002", "pt002", "hs006", "pb008", "pb009"],
        "description": "High-protein items for muscle building",
    },
    {
        "query": "low calorie breakfast", "goal": "weight_loss",
        "relevant_ids": ["dy001", "mk002", "oc001", "oc002", "pt003", "mk004", "pt004"],
        "description": "Low-calorie breakfast items",
    },
    {
        "query": "low sugar drinks", "goal": "low_sugar",
        "relevant_ids": ["dr004", "ic001", "mk004", "hs004", "dr007", "ic002b"],
        "description": "Drinks and items with minimal sugar",
    },
    {
        "query": "gym snacks", "goal": "muscle_gain",
        "relevant_ids": ["pb005", "pb001", "hs006", "hs007", "hs003", "pbt002", "pbt001", "pb008", "hs012"],
        "description": "Gym-appropriate high-protein snacks",
    },
    {
        "query": "healthy snack", "goal": "balanced_snack",
        "relevant_ids": ["hs003", "hs006", "oc001", "dy001", "bi001", "hs010", "hs011"],
        "description": "Balanced, nutritious snacks",
    },
    {
        "query": "diabetic friendly snacks", "goal": "diabetic_friendly",
        "relevant_ids": ["dr004", "dy001", "oc001", "hs003", "oc002", "mk004", "hs004"],
        "description": "Low sugar, high fiber snacks for diabetics",
    },
    {
        "query": "budget protein under 150", "goal": "budget_protein",
        "relevant_ids": ["pb001", "pb008", "pb005", "pb002", "pb003", "hs003"],
        "description": "Good protein at low price",
    },
]

K = 5


def rule_nutrition_score(product, goal):
    prot  = product.get("proteinPer100g", 0)
    cal   = product.get("caloriesPer100g", 300)
    sugar = product.get("sugarPer100g", 10)
    fiber = product.get("fiberPer100g", 0) or 0
    fat   = product.get("fatPer100g", 10)
    price = product.get("price", 100)

    if goal == "muscle_gain":
        return (prot / 35) * 0.6 + (fiber / 15) * 0.2 + max(0, 1 - sugar / 30) * 0.2
    elif goal == "weight_loss":
        return max(0, 1 - cal / 600) * 0.5 + max(0, 1 - sugar / 30) * 0.3 + (prot / 35) * 0.2
    elif goal == "low_sugar":
        return max(0, 1 - sugar / 30) * 0.80 + max(0, 1 - cal / 600) * 0.20
    elif goal == "diabetic_friendly":
        carbs = product.get("carbsPer100g", 20)
        return (max(0, 1 - sugar / 10) * 0.40 + max(0, 1 - carbs / 40) * 0.25
                + min(1, fiber / 8) * 0.20 + (prot / 25) * 0.15)
    elif goal == "budget_protein":
        ppr = (prot / price) if price > 0 else 0
        return min(1, ppr * 15) * 0.50 + max(0, 1 - price / 200) * 0.30 + (prot / 30) * 0.20
    else:
        return ((prot / 30) * 0.25 + min(1, fiber / 8) * 0.25 + max(0, 1 - cal / 500) * 0.20
                 + max(0, 1 - sugar / 25) * 0.20 + max(0, 1 - fat / 25) * 0.10)


def old_smart_rank_score(product, query, goal):
    engagement = ENGAGEMENT_PRIOR.get(product["id"], 0.1)
    nutr = rule_nutrition_score(product, goal)
    biz = ((product.get("rating", 4) / 5) * 0.4
           + (product.get("popularityScore", 50) / 100) * 0.35
           + (1 if product.get("inStock", True) else 0) * 0.25)
    base = 0.40 * engagement + 0.40 * nutr + 0.20 * biz
    rel = _text_match(product, query)
    gate = 0.45 + 0.55 * min(1.0, rel * 1.5)
    return base * gate


def new_ltr_score(product, query, goal):
    key = f"{query}::{goal}"
    if key not in LTR_SCORES:
        fallback_keys = [k for k in LTR_SCORES if k.endswith(f"::{goal}")]
        key = fallback_keys[0] if fallback_keys else None
    ltr_s = LTR_SCORES.get(key, {}).get(product["id"], 0.05) if key else 0.05
    nutr_s = rule_nutrition_score(product, goal)
    biz_s = ((product.get("rating", 4) / 5) * 0.35
             + (product.get("popularityScore", 50) / 100) * 0.30
             + (1 if product.get("inStock", True) else 0) * 0.25
             + max(0, 1 - (product.get("deliveryMinutes", 20) / 40)) * 0.10)
    rel_s = _text_match(product, query)
    base = 0.70 * ltr_s + 0.15 * nutr_s + 0.10 * rel_s + 0.05 * biz_s
    gate = 0.25 + 0.75 * min(1.0, rel_s * 1.8)
    return base * gate


def _text_match(product, query):
    if not query:
        return 0.5
    qt = set(query.lower().split())
    ht = set((product.get("name", "") + " " + product.get("category", "").replace("_", " ")
              + " " + " ".join(product.get("tags", []))).lower().split())
    return len(qt & ht) / max(1, len(qt))


def ndcg(ranked_ids, relevant, k):
    def dcg(rels):
        return sum(r / math.log2(i + 2) for i, r in enumerate(rels))
    top_k = [1 if pid in relevant else 0 for pid in ranked_ids[:k]]
    ideal = sorted([1] * min(len(relevant), k) + [0] * (k - min(len(relevant), k)), reverse=True)
    idcg = dcg(ideal)
    return dcg(top_k) / idcg if idcg > 0 else 0.0


def p_at_k(ranked_ids, relevant, k):
    return sum(1 for pid in ranked_ids[:k] if pid in relevant) / k


def recall_at_k(ranked_ids, relevant, k):
    if not relevant:
        return 0.0
    return sum(1 for pid in ranked_ids[:k] if pid in relevant) / len(relevant)


def mrr(ranked_ids, relevant):
    for i, pid in enumerate(ranked_ids):
        if pid in relevant:
            return 1 / (i + 1)
    return 0.0


def evaluate():
    systems = {
        "Rule Nutrition":   lambda q, g: lambda p: rule_nutrition_score(p, g),
        "Old Smart Rank":   lambda q, g: lambda p: old_smart_rank_score(p, q, g),
        "LTR Health Ranker": lambda q, g: lambda p: new_ltr_score(p, q, g),
    }
    results = {n: {"p5": [], "ndcg5": [], "mrr": [], "r5": []} for n in systems}
    winners = []

    print("\n" + "=" * 80)
    print("  NutriSort -- Ranking Evaluation (Rule vs Old Smart Rank vs LTR Health Ranker)")
    print("=" * 80)

    for eq in EVAL_QUERIES:
        q, g, rel = eq["query"], eq["goal"], set(eq["relevant_ids"])
        print(f"\n  Query: '{q}'  |  Goal: {g}  ({eq['description']})")
        print(f"  {'System':<20} {'NDCG@5':>7} {'P@5':>6} {'MRR':>6} {'R@5':>6}")
        print(f"  {'-'*52}")

        row_ndcg = {}
        for sn, sf in systems.items():
            scorer = sf(q, g)
            ranked_ids = [p["id"] for p in sorted(PRODUCTS, key=scorer, reverse=True)]
            n5 = ndcg(ranked_ids, rel, K)
            p5 = p_at_k(ranked_ids, rel, K)
            m = mrr(ranked_ids, rel)
            r5 = recall_at_k(ranked_ids, rel, K)
            results[sn]["ndcg5"].append(n5)
            results[sn]["p5"].append(p5)
            results[sn]["mrr"].append(m)
            results[sn]["r5"].append(r5)
            row_ndcg[sn] = n5
            print(f"  {sn:<20} {n5:>7.3f} {p5:>6.2f} {m:>6.2f} {r5:>6.2f}")

        winner = max(row_ndcg, key=row_ndcg.get)
        winners.append((q, g, winner, row_ndcg))

    avg = lambda l: sum(l) / len(l) if l else 0

    print("\n" + "=" * 80)
    print("  PER-QUERY WINNER TABLE (by NDCG@5) -- including losses, not hidden")
    print("=" * 80)
    print(f"  {'Query / Goal':<40} {'Rule':>6} {'OldSR':>6} {'LTR':>6}  Winner")
    print(f"  {'-'*76}")
    for q, g, winner, row_ndcg in winners:
        label = f"{q} :: {g}"[:40]
        print(f"  {label:<40} {row_ndcg['Rule Nutrition']:>6.2f} "
              f"{row_ndcg['Old Smart Rank']:>6.2f} {row_ndcg['LTR Health Ranker']:>6.2f}  {winner}")

    print("\n" + "=" * 80)
    print("  SUMMARY (macro-averaged across all queries)")
    print("=" * 80)
    print(f"  {'System':<20} {'NDCG@5':>7} {'P@5':>6} {'MRR':>6} {'R@5':>6}")
    print(f"  {'-'*52}")
    for name, res in results.items():
        print(f"  {name:<20} {avg(res['ndcg5']):>7.3f} {avg(res['p5']):>6.3f} "
              f"{avg(res['mrr']):>6.3f} {avg(res['r5']):>6.3f}")

    rule_n5 = avg(results["Rule Nutrition"]["ndcg5"])
    ltr_n5 = avg(results["LTR Health Ranker"]["ndcg5"])
    n_losses = sum(1 for _, _, _, r in winners if r["LTR Health Ranker"] < r["Rule Nutrition"])

    if rule_n5 > 0:
        lift = (ltr_n5 - rule_n5) / rule_n5 * 100
        print(f"\n  NDCG@5 lift (LTR Health Ranker vs Rule Nutrition): {lift:+.1f}%")
    print(f"  LTR Health Ranker loses to Rule Nutrition on {n_losses}/{len(EVAL_QUERIES)} queries.")
    print("  (Reported honestly -- see MODEL_CARD.md for why AUC is not used as the headline metric.)")
    print("=" * 80)

    if not LTR_SCORES:
        print("\n  WARNING: No LTR scores found. Run: python train_ranker.py")


if __name__ == "__main__":
    evaluate()
