"""
features.py
-----------
Feature engineering for the NutriSort LTR Health Ranker.

IMPORTANT — leakage policy:
This module intentionally does NOT contain any "goal_xxx_match" style
compound features (e.g. goal_protein_match, goal_low_sugar_match,
goal_weight_loss_match, goal_diabetic_match, goal_budget_match).
Those functions re-derived the exact same formula used to build the old
`health_relevance_score` label, which meant the model could "cheat" by
re-discovering the label instead of learning from data.

The model is only given primitive, normalized product/query signals plus
one-hot identity features. Any goal-awareness has to be learned by the
model itself from the curated relevance_grade labels in
data/relevance_labels.csv — not handed to it pre-computed.
"""
import json, os, re

PRODUCTS_PATH = os.path.join(os.path.dirname(__file__), "..", "src", "data", "products.json")
with open(PRODUCTS_PATH) as f:
    _PRODUCTS = json.load(f)
PRODUCT_MAP = {p["id"]: p for p in _PRODUCTS}

# Normalization ceilings (approximate catalog maxima)
MAX_PROTEIN    = 35.0
MAX_CALORIES   = 650.0
MAX_SUGAR      = 30.0
MAX_FAT        = 35.0
MAX_CARBS      = 70.0
MAX_FIBER      = 15.0
MAX_PRICE      = 500.0
MAX_POPULARITY = 100.0
MAX_DELIVERY   = 40.0

ALL_GOALS = ["muscle_gain", "weight_loss", "low_sugar", "balanced_snack",
             "budget_protein", "diabetic_friendly"]

ALL_CATEGORIES = ["protein_bar", "dairy", "paneer_tofu", "milk", "oats_cereal",
                   "peanut_butter", "chips_snacks", "biscuits", "ice_cream",
                   "drinks", "health_snacks"]

CATEGORY_KEYWORDS = {
    "protein_bar": ["protein", "bar", "gym", "muscle"],
    "dairy": ["yogurt", "curd", "dairy", "dahi"],
    "paneer_tofu": ["paneer", "tofu", "cheese"],
    "milk": ["milk", "almond milk", "oat milk"],
    "oats_cereal": ["oats", "cereal", "breakfast", "muesli", "granola", "porridge"],
    "peanut_butter": ["peanut", "almond butter", "nut butter"],
    "chips_snacks": ["chips", "crisps", "snack", "namkeen", "stix"],
    "biscuits": ["biscuit", "cookie", "digestive"],
    "ice_cream": ["ice cream", "kulfi", "dessert"],
    "drinks": ["drink", "juice", "milk", "shake", "water", "energy"],
    "health_snacks": ["snack", "nuts", "seeds", "granola", "muesli", "bar", "chana"],
}

# Query-intent keyword groups — *binary* presence-of-word features only.
# These tell the model what the searcher typed; they do NOT compute any
# nutrition match score themselves.
INTENT_WORDS = {
    "intent_protein":   {"protein", "gym", "muscle"},
    "intent_lowcal":    {"low", "light", "diet", "weight"},
    "intent_sugar":     {"sugar", "diabetic", "diabetes"},
    "intent_budget":    {"budget", "cheap", "affordable", "value", "under"},
    "intent_breakfast": {"breakfast", "morning", "oats", "granola", "muesli"},
}


def tokenize(text):
    return set(re.sub(r"[^a-z0-9\s]", "", text.lower()).split())


def query_product_text_match(query, product):
    q = tokenize(query)
    if not q:
        return 0.0
    h = tokenize(" ".join([product.get("name", ""), product.get("brand", ""),
                            product.get("category", "").replace("_", " "),
                            " ".join(product.get("tags", []))]))
    return len(q & h) / len(q)


def category_match(query, product):
    q = query.lower()
    cat = product.get("category", "")
    return 1.0 if any(kw in q for kw in CATEGORY_KEYWORDS.get(cat, [])) else 0.0


def tag_match_count(query, product):
    q = query.lower()
    tags = product.get("tags", [])
    if not tags:
        return 0.0
    return min(1.0, sum(1 for t in tags if t.replace("-", " ") in q) / 3)


# ── Primitive nutrition ratios (allowed — generic, not goal-specific) ───────

def protein_per_calorie(product):
    cal = product.get("caloriesPer100g", 0)
    prot = product.get("proteinPer100g", 0)
    return 0.0 if cal <= 0 else min(1.0, (prot / cal) * 8)


def protein_per_rupee(product):
    price = product.get("price", 1)
    prot = product.get("proteinPer100g", 0)
    return 0.0 if price <= 0 else min(1.0, (prot / price) * 12)


# ── Normalized nutrition dimensions (generic, no goal logic baked in) ──────

def protein_norm(product):    return min(1.0, product.get("proteinPer100g", 0) / MAX_PROTEIN)
def calories_norm(product):   return max(0.0, 1 - product.get("caloriesPer100g", 300) / MAX_CALORIES)
def sugar_norm(product):      return max(0.0, 1 - product.get("sugarPer100g", 10) / MAX_SUGAR)
def carbs_norm(product):      return max(0.0, 1 - product.get("carbsPer100g", 20) / MAX_CARBS)
def fat_norm(product):        return max(0.0, 1 - product.get("fatPer100g", 10) / MAX_FAT)
def fiber_norm(product):      return min(1.0, (product.get("fiberPer100g", 0) or 0) / MAX_FIBER)
def price_norm(product):      return max(0.0, 1 - product.get("price", 100) / MAX_PRICE)
def rating_norm(product):     return max(0.0, (product.get("rating", 4.0) - 3) / 2)
def popularity_norm(product): return product.get("popularityScore", 50) / MAX_POPULARITY
def discount_norm(product):   return min(1.0, product.get("discountPercent", 0) / 30)
def delivery_norm(product):   return max(0.0, 1 - product.get("deliveryMinutes", 20) / MAX_DELIVERY)
def in_stock_feature(product): return 1.0 if product.get("inStock", True) else 0.0


def query_intent_features(query):
    q = set(query.lower().split())
    return {name: (1.0 if q & words else 0.0) for name, words in INTENT_WORDS.items()}


def user_goal_one_hot(goal):
    return {f"goal_is_{g}": (1.0 if g == goal else 0.0) for g in ALL_GOALS}


def category_one_hot(product):
    cat = product.get("category", "")
    return {f"cat_is_{c}": (1.0 if c == cat else 0.0) for c in ALL_CATEGORIES}


# ── Feature column list ──────────────────────────────────────────────────────
# NOTE: no goal_protein_match / goal_low_sugar_match / goal_weight_loss_match /
# goal_diabetic_match / goal_budget_match — those re-derived the label formula
# and have been removed to eliminate leakage.

FEATURE_COLUMNS = (
    [
        "query_product_text_match", "category_match", "tag_match_count",
        "protein_per_calorie", "protein_per_rupee",
        "protein_norm", "calories_norm", "sugar_norm", "carbs_norm",
        "fat_norm", "fiber_norm", "price_norm", "rating_norm",
        "popularity_norm", "discount_norm", "delivery_norm", "in_stock",
    ]
    + list(INTENT_WORDS.keys())
    + [f"goal_is_{g}" for g in ALL_GOALS]
    + [f"cat_is_{c}" for c in ALL_CATEGORIES]
)


def extract_features(row):
    query      = row.get("query", "")
    product_id = row.get("product_id", "")
    user_goal  = row.get("user_goal", "balanced_snack")
    product    = PRODUCT_MAP.get(product_id, {})
    if not product:
        return {col: 0.0 for col in FEATURE_COLUMNS}

    feats = {
        "query_product_text_match": query_product_text_match(query, product),
        "category_match":           category_match(query, product),
        "tag_match_count":          tag_match_count(query, product),
        "protein_per_calorie":      protein_per_calorie(product),
        "protein_per_rupee":        protein_per_rupee(product),
        "protein_norm":             protein_norm(product),
        "calories_norm":            calories_norm(product),
        "sugar_norm":               sugar_norm(product),
        "carbs_norm":               carbs_norm(product),
        "fat_norm":                 fat_norm(product),
        "fiber_norm":               fiber_norm(product),
        "price_norm":               price_norm(product),
        "rating_norm":              rating_norm(product),
        "popularity_norm":          popularity_norm(product),
        "discount_norm":            discount_norm(product),
        "delivery_norm":            delivery_norm(product),
        "in_stock":                 in_stock_feature(product),
    }
    feats.update(query_intent_features(query))
    feats.update(user_goal_one_hot(user_goal))
    feats.update(category_one_hot(product))
    return feats


if __name__ == "__main__":
    row = {"query": "high protein snacks", "product_id": next(iter(PRODUCT_MAP)), "user_goal": "muscle_gain"}
    feats = extract_features(row)
    print(f"{'Feature':<25} Value")
    print("-" * 35)
    for k, v in feats.items():
        print(f"  {k:<23}: {v:.4f}")
