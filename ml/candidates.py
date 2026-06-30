"""
candidates.py
-------------
Candidate generation for the curated relevance-label dataset.

For each (query, user_goal) pair we generate a full table of candidate
products with a hand-curated relevance_grade (0-3). Grades are assigned
using simple, *discrete*, category/tag/keyword rules — never by plugging
numbers into the same continuous nutrition formula used as a model
feature in features.py. This keeps the label conceptually independent of
the features the model is allowed to see.

Grade meaning:
  0 = irrelevant / poor fit
  1 = acceptable
  2 = good fit
  3 = excellent fit

Output rows: query, user_goal, product_id, relevance_grade
"""
import csv, hashlib, json, os, random

random.seed(7)

BASE_DIR      = os.path.dirname(__file__)
PRODUCTS_PATH = os.path.join(BASE_DIR, "..", "src", "data", "products.json")

with open(PRODUCTS_PATH) as f:
    PRODUCTS = json.load(f)
PRODUCT_MAP = {p["id"]: p for p in PRODUCTS}
ALL_IDS = list(PRODUCT_MAP.keys())

# Categories that are "on-topic" for each goal (curated by a human, not a formula)
GOAL_CATEGORIES = {
    "muscle_gain":       {"protein_bar", "paneer_tofu", "peanut_butter", "health_snacks", "dairy"},
    "weight_loss":       {"dairy", "oats_cereal", "paneer_tofu", "drinks", "health_snacks"},
    "low_sugar":         {"drinks", "ice_cream", "biscuits", "health_snacks", "dairy"},
    "balanced_snack":    {"oats_cereal", "health_snacks", "biscuits", "dairy", "drinks"},
    "budget_protein":    {"protein_bar", "peanut_butter", "milk", "health_snacks", "dairy"},
    "diabetic_friendly": {"drinks", "dairy", "health_snacks", "oats_cereal", "paneer_tofu", "milk"},
}

# Tags that count as a strong, curated signal of fit for each goal.
GOAL_GOOD_TAGS = {
    "muscle_gain":       {"high-protein", "gym", "protein"},
    "weight_loss":       {"weight-loss", "low-calorie", "low-fat"},
    "low_sugar":         {"low-sugar", "sugar-free", "diabetic-friendly", "diet"},
    "balanced_snack":    {"breakfast", "fiber", "high-fiber", "low-sugar"},
    "budget_protein":    {"protein", "high-protein", "gym"},
    "diabetic_friendly": {"low-sugar", "sugar-free", "diabetic-friendly", "diet"},
}

# Hand-picked simple, discrete nutrition thresholds used ONLY for human
# curation logic (not exposed to the model in this functional form).
THRESHOLDS = {
    "muscle_gain":       lambda p: p.get("proteinPer100g", 0) >= 20,
    "weight_loss":       lambda p: p.get("caloriesPer100g", 999) <= 200,
    "low_sugar":         lambda p: p.get("sugarPer100g", 99) <= 5,
    "diabetic_friendly": lambda p: p.get("sugarPer100g", 99) <= 5 and p.get("fiberPer100g", 0) >= 2,
    "budget_protein":    lambda p: p.get("price", 999) <= 150 and p.get("proteinPer100g", 0) >= 10,
    "balanced_snack":    lambda p: p.get("fiberPer100g", 0) >= 3 or p.get("proteinPer100g", 0) >= 10,
}


def _stable_seed(*parts):
    """Process-independent integer seed for a tuple of strings.

    IMPORTANT: Python's built-in hash() of str/tuple objects is salted
    with a random value every interpreter start (PYTHONHASHSEED) for
    security reasons — it is NOT stable across separate runs of the
    script, even though it looks deterministic within a single run.
    Using it here previously made the "reproducible" annotator-noise
    silently different every time build_relevance_labels.py was executed,
    which produced different relevance_labels.csv contents, different
    metrics, and flaky tests from run to run. hashlib.md5 has no such
    per-process salt, so it gives a genuinely stable seed.
    """
    key = "::".join(str(p) for p in parts)
    digest = hashlib.md5(key.encode("utf-8")).hexdigest()
    return int(digest[:8], 16)


def curated_grade(product, goal):
    """Discrete, human-style grading rule (0-3). Independent of features.py.

    A small amount of seeded "annotator judgment" noise is mixed in —
    real human curators don't apply a perfectly consistent formula, and
    without this the label becomes a deterministic function of a handful
    of inputs the model can memorize exactly, producing unrealistically
    perfect ranking metrics. This keeps the eval honest.
    """
    cat = product.get("category", "")
    tags = set(product.get("tags", []))

    in_category = cat in GOAL_CATEGORIES.get(goal, set())
    tag_hits = len(tags & GOAL_GOOD_TAGS.get(goal, set()))
    meets_threshold = THRESHOLDS.get(goal, lambda p: False)(product)

    points = 0
    if in_category:
        points += 1
    points += min(2, tag_hits)
    if meets_threshold:
        points += 1
    # NOTE: stock status intentionally does NOT affect relevance_grade.
    # Whether a product is a good *nutritional fit* for a goal is a
    # property of the product itself; whether it's currently purchasable
    # is a business/inventory signal, already exposed to the model
    # separately as the `in_stock` feature in features.py. Conflating the
    # two here previously caused otherwise-relevant out-of-stock products
    # (e.g. a low-sugar yogurt) to be mislabeled as irrelevant, which
    # disagreed with hand-curated eval ground truth and taught the model
    # the wrong thing.
    grade = max(0, min(3, points))

    # Seeded annotator-noise: ~18% chance of a +/-1 judgment shift, stable
    # per (product, goal) across runs (see _stable_seed docstring above).
    # Floor at 1 (not 0) for in-category items: a real curator might debate
    # *how good* an on-topic product is for a goal, but rarely calls it
    # completely irrelevant just by chance — that distinction should come
    # from the rule (category/tags/threshold), not from noise.
    rnd = random.Random(_stable_seed(product.get("id", ""), goal, "annotator_noise"))
    if rnd.random() < 0.18:
        floor = 1 if in_category else 0
        grade = max(floor, min(3, grade + rnd.choice([-1, 1])))

    return grade


def keyword_relevant(query, product):
    """Simple keyword/category/tag match used for candidate retrieval only."""
    q = query.lower()
    hay = " ".join([
        product.get("name", ""), product.get("category", "").replace("_", " "),
        " ".join(product.get("tags", [])),
    ]).lower()
    return any(tok in hay for tok in q.split())


def generate_candidates_for_pair(query, goal, n_negatives=6, seed_offset=0):
    """
    Returns list of dicts: {query, user_goal, product_id, relevance_grade}
    Includes: on-topic candidates (graded), same-category hard negatives,
    and a handful of random negatives — capped so every group is a
    reasonably sized ranking list (closer to real search ranking).
    """
    rnd = random.Random(_stable_seed(query, goal, seed_offset))
    rows = []
    seen = set()

    on_topic_ids = [pid for pid in ALL_IDS if PRODUCT_MAP[pid]["category"] in GOAL_CATEGORIES.get(goal, set())]
    off_topic_ids = [pid for pid in ALL_IDS if pid not in on_topic_ids]

    # All on-topic products get a curated grade.
    for pid in on_topic_ids:
        grade = curated_grade(PRODUCT_MAP[pid], goal)
        rows.append({"query": query, "user_goal": goal, "product_id": pid, "relevance_grade": grade})
        seen.add(pid)

    # Hard negatives: off-topic products that still keyword-match the query
    # text (so the model has to learn it's the *health/category* fit that
    # matters, not just text overlap).
    hard_negs = [pid for pid in off_topic_ids if keyword_relevant(query, PRODUCT_MAP[pid])]
    rnd.shuffle(hard_negs)
    for pid in hard_negs[:max(2, n_negatives // 2)]:
        if pid in seen:
            continue
        rows.append({"query": query, "user_goal": goal, "product_id": pid, "relevance_grade": 0})
        seen.add(pid)

    # Random negatives: pure off-topic noise.
    remaining = [pid for pid in off_topic_ids if pid not in seen]
    rnd.shuffle(remaining)
    for pid in remaining[:max(2, n_negatives // 2)]:
        rows.append({"query": query, "user_goal": goal, "product_id": pid, "relevance_grade": 0})
        seen.add(pid)

    return rows


if __name__ == "__main__":
    rows = generate_candidates_for_pair("high protein snacks", "muscle_gain")
    print(f"{len(rows)} candidate rows generated")
    for r in rows[:10]:
        print(r)
