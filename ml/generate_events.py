"""
generate_events.py
------------------
Generates synthetic e-commerce interaction events for NutriSort.

v4: Removes the leaked `health_relevance_score` / `health_label` /
`combined_target` columns that the old Health Ranker trained on. Those
columns were generated from the exact same nutrition formula that was
also turned into model features, which inflated AUC to near-1.0 without
the model learning anything real.

This file now only produces generic engagement events (impressions,
clicks, add-to-cart, purchase) driven by a simple, goal-agnostic
relevance/position-bias simulation. These events are used ONLY as a
weak "Old Smart Rank" engagement prior in evaluate_ltr_ranker.py — they
are explicitly NOT used to train the new LTR Health Ranker, which trains
on data/relevance_labels.csv instead (see build_relevance_labels.py).

NOTE: All data is synthetically generated for demo/ML-training purposes.
"""
import csv, json, random, os, math
from datetime import datetime, timedelta

RANDOM_SEED = 42
NUM_IMPRESSIONS = 1500
NUM_USERS = 80
SHOWN_PER_IMPRESSION = 8
OUTPUT_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "events.csv")
PRODUCTS_PATH = os.path.join(os.path.dirname(__file__), "..", "src", "data", "products.json")

random.seed(RANDOM_SEED)

with open(PRODUCTS_PATH) as f:
    PRODUCTS = json.load(f)

PRODUCT_MAP = {p["id"]: p for p in PRODUCTS}
PRODUCT_IDS = list(PRODUCT_MAP.keys())

QUERY_BANK = {
    "muscle_gain":       ["high protein snacks", "protein bar", "gym snacks", "muscle gain food",
                          "high protein breakfast", "paneer high protein", "peanut butter protein",
                          "tofu protein", "high protein yogurt"],
    "weight_loss":       ["low calorie breakfast", "weight loss food", "light snacks", "low fat dairy",
                          "low calorie snack", "diet food", "low calorie yogurt", "weight loss snack"],
    "low_sugar":         ["low sugar snacks", "sugar free drinks", "diabetic friendly snacks",
                          "low sugar breakfast", "no added sugar", "sugar free kulfi", "low sugar drinks"],
    "balanced_snack":    ["healthy snack", "morning snack", "balanced breakfast", "oats cereal",
                          "granola", "muesli", "nutritious snack", "balanced snack", "oats breakfast"],
    "budget_protein":    ["budget protein under 150", "cheap high protein", "protein under 100 rupees",
                          "affordable gym snack", "value protein snack", "cheap protein snacks"],
    "diabetic_friendly": ["diabetic friendly snacks", "sugar free dessert", "low sugar yogurt",
                          "no sugar snack", "diabetic food", "diabetes snack"],
}

GOAL_CATEGORIES = {
    "muscle_gain":       {"protein_bar", "paneer_tofu", "peanut_butter", "health_snacks", "dairy"},
    "weight_loss":       {"dairy", "oats_cereal", "paneer_tofu", "drinks", "health_snacks"},
    "low_sugar":         {"drinks", "ice_cream", "biscuits", "health_snacks", "dairy"},
    "balanced_snack":    {"oats_cereal", "health_snacks", "biscuits", "dairy", "drinks"},
    "budget_protein":    {"protein_bar", "peanut_butter", "milk", "health_snacks", "dairy"},
    "diabetic_friendly": {"drinks", "dairy", "health_snacks", "oats_cereal", "paneer_tofu"},
}

ALL_GOALS = list(QUERY_BANK.keys())


def relevance_score(product, goal):
    """
    Generic, goal-aware-but-coarse relevance used ONLY to drive simulated
    click/cart probabilities for the *engagement* dataset. This is
    intentionally a weak, simple signal (rating + popularity + a loose
    category fit) — it is NOT used as a training label for the LTR
    ranker, and it is NOT the same formula as any model feature.
    """
    rating     = product.get("rating", 4.0)
    popularity = product.get("popularityScore", 50) / 100
    on_topic   = 1.0 if product.get("category") in GOAL_CATEGORIES.get(goal, set()) else 0.3
    return min(1.0, (rating / 5) * 0.4 + popularity * 0.3 + on_topic * 0.3)


def position_bias(position):
    return max(0.1, 1 / math.log(position + 1, 2))


def retrieve_candidates(goal, k=SHOWN_PER_IMPRESSION):
    """70% from on-topic categories, 30% off-topic."""
    on_topic  = [pid for pid in PRODUCT_IDS if PRODUCT_MAP[pid]["category"] in GOAL_CATEGORIES.get(goal, set())]
    off_topic = [pid for pid in PRODUCT_IDS if pid not in on_topic]
    n_on  = min(len(on_topic),  max(1, round(k * 0.7)))
    n_off = min(len(off_topic), k - n_on)
    chosen = (random.sample(on_topic, n_on) if on_topic else []) + \
             (random.sample(off_topic, n_off) if off_topic else [])
    pool = [pid for pid in PRODUCT_IDS if pid not in chosen]
    while len(chosen) < k and pool:
        pick = random.choice(pool); chosen.append(pick); pool.remove(pick)
    return chosen[:k]


def order_by_noisy_relevance(candidate_ids, goal):
    scored = [(pid, relevance_score(PRODUCT_MAP[pid], goal) + random.gauss(0, 0.18))
              for pid in candidate_ids]
    scored.sort(key=lambda x: x[1], reverse=True)
    return [pid for pid, _ in scored]


def generate_events(n_impressions=NUM_IMPRESSIONS):
    events = []
    base_time = datetime(2024, 1, 1, 9, 0, 0)
    event_id  = 1
    users      = [f"u{str(i).zfill(4)}" for i in range(1, NUM_USERS + 1)]
    user_goals = {u: random.choice(ALL_GOALS) for u in users}

    for _ in range(n_impressions):
        user_id   = random.choice(users)
        user_goal = user_goals[user_id]
        query     = random.choice(QUERY_BANK[user_goal])
        candidates     = retrieve_candidates(user_goal)
        shown_products = order_by_noisy_relevance(candidates, user_goal)
        timestamp = base_time + timedelta(
            days=random.randint(0, 180),
            hours=random.randint(0, 23),
            minutes=random.randint(0, 59),
        )
        for position, product_id in enumerate(shown_products, start=1):
            product  = PRODUCT_MAP[product_id]
            rel      = relevance_score(product, user_goal)
            pos_bias = position_bias(position)
            in_stock = product.get("inStock", True)

            p_click = (0.25 + 0.75 * rel) * pos_bias
            if not in_stock: p_click *= 0.2
            p_click = min(0.95, p_click)
            clicked = int(random.random() < p_click)

            p_cart = 0
            if clicked:
                rating_boost = (product.get("rating", 4) - 3) / 2
                p_cart = min(0.9, max(0, rel * 0.55 + rating_boost * 0.15))
            added_to_cart = int(clicked and random.random() < p_cart)
            purchased     = int(added_to_cart and random.random() < 0.45)

            events.append({
                "event_id": f"e{str(event_id).zfill(6)}", "user_id": user_id,
                "query": query, "product_id": product_id, "position": position,
                "clicked": clicked, "added_to_cart": added_to_cart,
                "purchased": purchased, "timestamp": timestamp.isoformat(),
                "user_goal": user_goal,
            })
            event_id += 1
    return events


def main():
    os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)
    events = generate_events(NUM_IMPRESSIONS)
    fieldnames = ["event_id", "user_id", "query", "product_id", "position", "clicked",
                  "added_to_cart", "purchased", "timestamp", "user_goal"]
    with open(OUTPUT_PATH, "w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(events)
    clicks = sum(e["clicked"] for e in events)
    carts  = sum(e["added_to_cart"] for e in events)
    print(f"Generated {len(events)} impression-rows from {NUM_IMPRESSIONS} sessions → {OUTPUT_PATH}")
    print(f"  CTR: {clicks/len(events):.3f}  |  Cart rate: {carts/len(events):.3f}")
    print("  (No health_label / health_relevance_score columns — see relevance_labels.csv "
          "for the LTR ranker's training labels instead.)")


if __name__ == "__main__":
    main()
