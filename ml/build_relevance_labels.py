"""
build_relevance_labels.py
--------------------------
Builds the curated relevance-label training table:

    data/relevance_labels.csv
    columns: query,user_goal,product_id,relevance_grade,label_source

This is the dataset the LTR ranker is trained on. Labels come from
candidates.py's curated_grade() rule (category + tag + simple threshold
logic) — NOT from the continuous nutrition formula used in features.py.
That separation is the fix for the original label-leakage problem.

Run:
    python ml/build_relevance_labels.py
"""
import csv, os

from candidates import generate_candidates_for_pair

BASE_DIR    = os.path.dirname(__file__)
OUTPUT_PATH = os.path.join(BASE_DIR, "..", "data", "relevance_labels.csv")

# 48 hand-picked query/goal pairs covering all six goals.
QUERY_GOAL_PAIRS = [
    # muscle_gain
    ("high protein snacks", "muscle_gain"),
    ("protein bar", "muscle_gain"),
    ("gym snacks", "muscle_gain"),
    ("muscle gain food", "muscle_gain"),
    ("paneer high protein", "muscle_gain"),
    ("peanut butter protein", "muscle_gain"),
    ("tofu protein", "muscle_gain"),
    ("high protein yogurt", "muscle_gain"),
    ("high protein breakfast", "muscle_gain"),
    # weight_loss
    ("low calorie breakfast", "weight_loss"),
    ("weight loss snack", "weight_loss"),
    ("light snacks", "weight_loss"),
    ("low fat dairy", "weight_loss"),
    ("low calorie snack", "weight_loss"),
    ("diet food", "weight_loss"),
    ("low calorie yogurt", "weight_loss"),
    # low_sugar
    ("low sugar drinks", "low_sugar"),
    ("low sugar yogurt", "low_sugar"),
    ("low sugar snacks", "low_sugar"),
    ("sugar free dessert", "low_sugar"),
    ("no added sugar", "low_sugar"),
    ("low sugar breakfast", "low_sugar"),
    ("sugar free kulfi", "low_sugar"),
    # diabetic_friendly
    ("diabetic friendly snacks", "diabetic_friendly"),
    ("sugar free dessert", "diabetic_friendly"),
    ("diabetic food", "diabetic_friendly"),
    ("low sugar diabetic", "diabetic_friendly"),
    ("diabetes snack", "diabetic_friendly"),
    ("low carb snack", "diabetic_friendly"),
    # budget_protein
    ("budget protein under 150", "budget_protein"),
    ("cheap high protein snacks", "budget_protein"),
    ("protein under 100 rupees", "budget_protein"),
    ("affordable gym snack", "budget_protein"),
    ("value protein snack", "budget_protein"),
    ("cheap protein snacks", "budget_protein"),
    # balanced_snack
    ("healthy snack", "balanced_snack"),
    ("balanced snack", "balanced_snack"),
    ("oats breakfast", "balanced_snack"),
    ("muesli", "balanced_snack"),
    ("granola", "balanced_snack"),
    ("morning snack", "balanced_snack"),
    ("nutritious snack", "balanced_snack"),
    ("high fiber snack", "balanced_snack"),
    # cross-goal / harder queries
    ("protein snack", "balanced_snack"),
    ("healthy breakfast", "weight_loss"),
    ("low sugar protein", "muscle_gain"),
    ("budget snack", "balanced_snack"),
    ("low sugar high protein", "diabetic_friendly"),
    ("protein value", "budget_protein"),
]


def build():
    rows = []
    for query, goal in QUERY_GOAL_PAIRS:
        cand_rows = generate_candidates_for_pair(query, goal)
        for r in cand_rows:
            r["label_source"] = "curated_category_tag_rule"
        rows.extend(cand_rows)

    os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)
    with open(OUTPUT_PATH, "w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["query", "user_goal", "product_id",
                                                "relevance_grade", "label_source"])
        writer.writeheader()
        writer.writerows(rows)

    n_groups = len(QUERY_GOAL_PAIRS)
    grade_counts = {0: 0, 1: 0, 2: 0, 3: 0}
    for r in rows:
        grade_counts[r["relevance_grade"]] += 1

    print(f"Wrote {len(rows)} rows across {n_groups} query-goal pairs → {OUTPUT_PATH}")
    print(f"  Grade distribution: {grade_counts}")
    avg_group_size = len(rows) / n_groups
    print(f"  Avg candidates per query-goal group: {avg_group_size:.1f}")


if __name__ == "__main__":
    build()
