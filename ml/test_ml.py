"""
test_ml.py
----------
Regression tests for the NutriSort LTR ML pipeline (v4 — leakage-free).

Run with:  python3 -m unittest discover -s ml -p "test_*.py" -v
(from the project root), or  python3 -m unittest test_ml.py -v  (from ml/)
"""
import csv, json, os, subprocess, sys, unittest

BASE_DIR           = os.path.dirname(__file__)
PRODUCTS_PATH       = os.path.join(BASE_DIR, "..", "src", "data", "products.json")
LABELS_PATH         = os.path.join(BASE_DIR, "..", "data", "relevance_labels.csv")
LTR_SCORES_PATH     = os.path.join(BASE_DIR, "..", "data", "ltr_health_scores.json")
PUBLIC_SCORES_PATH  = os.path.join(BASE_DIR, "..", "public", "data", "ltr_health_scores.json")
MODEL_PATH          = os.path.join(BASE_DIR, "..", "models", "nutrisort_ltr_ranker.pkl")

from features import FEATURE_COLUMNS, PRODUCT_MAP, extract_features


class TestProductCatalogIntegrity(unittest.TestCase):

    def setUp(self):
        with open(PRODUCTS_PATH) as f:
            self.products = json.load(f)

    def test_all_product_ids_are_unique(self):
        ids = [p["id"] for p in self.products]
        duplicates = {pid for pid in ids if ids.count(pid) > 1}
        self.assertEqual(duplicates, set(), f"Duplicate product ids: {duplicates}")

    def test_every_product_has_required_nutrition_fields(self):
        required = {"proteinPer100g", "caloriesPer100g", "sugarPer100g", "category", "tags"}
        for p in self.products:
            missing = required - set(p.keys())
            self.assertEqual(missing, set(), f"{p.get('id')} missing fields: {missing}")


class TestFeatureEngineeringNoLeakage(unittest.TestCase):

    def test_no_goal_formula_leak_features(self):
        leaked = {"goal_protein_match", "goal_low_sugar_match", "goal_weight_loss_match",
                  "goal_diabetic_match", "goal_budget_match", "health_relevance_score",
                  "health_label"}
        self.assertEqual(leaked & set(FEATURE_COLUMNS), set(),
            "Leaked goal-formula features found in FEATURE_COLUMNS")

    def test_extract_features_returns_all_declared_columns(self):
        row = {"query": "high protein snacks", "product_id": next(iter(PRODUCT_MAP)), "user_goal": "muscle_gain"}
        feats = extract_features(row)
        self.assertEqual(set(feats.keys()), set(FEATURE_COLUMNS))

    def test_extract_features_handles_unknown_product_gracefully(self):
        row = {"query": "anything", "product_id": "does-not-exist", "user_goal": "muscle_gain"}
        feats = extract_features(row)
        self.assertTrue(all(v == 0.0 for v in feats.values()))

    def test_all_feature_values_in_valid_range(self):
        for pid in list(PRODUCT_MAP.keys())[:10]:
            row = {"query": "high protein snacks", "product_id": pid, "user_goal": "muscle_gain"}
            feats = extract_features(row)
            for col, val in feats.items():
                self.assertGreaterEqual(val, -0.01, f"{col}={val} for {pid} is out of range")
                self.assertLessEqual(val, 1.01, f"{col}={val} for {pid} is out of range")


class TestRelevanceLabels(unittest.TestCase):

    def setUp(self):
        if not os.path.exists(LABELS_PATH):
            self.skipTest("relevance_labels.csv not found. Run: python build_relevance_labels.py")
        with open(LABELS_PATH, newline="") as f:
            self.rows = list(csv.DictReader(f))

    def test_relevance_labels_csv_exists_and_has_rows(self):
        self.assertGreater(len(self.rows), 0)

    def test_grades_are_valid_0_to_3(self):
        for r in self.rows:
            grade = int(r["relevance_grade"])
            self.assertIn(grade, (0, 1, 2, 3), f"Invalid grade {grade} in row {r}")

    def test_every_query_goal_group_has_at_least_5_products(self):
        groups = {}
        for r in self.rows:
            key = f"{r['query']}::{r['user_goal']}"
            groups.setdefault(key, 0)
            groups[key] += 1
        small_groups = {k: n for k, n in groups.items() if n < 5}
        self.assertEqual(small_groups, {}, f"Groups with <5 candidates: {small_groups}")

    def test_at_least_40_query_goal_pairs(self):
        groups = {f"{r['query']}::{r['user_goal']}" for r in self.rows}
        self.assertGreaterEqual(len(groups), 40, f"Only {len(groups)} query-goal pairs found")


class TestQueryGroupSplit(unittest.TestCase):

    def test_split_is_query_group_based_no_leakage_across_sets(self):
        from train_ranker import load_labels, query_group_split, group_key
        if not os.path.exists(LABELS_PATH):
            self.skipTest("relevance_labels.csv not found")
        rows = load_labels()
        train_rows, test_rows, test_groups = query_group_split(rows, test_size=0.2)
        train_groups = {group_key(r) for r in train_rows}
        self.assertEqual(train_groups & test_groups, set(),
            "A query-goal group appears in both train and test sets")


class TestModelArtifacts(unittest.TestCase):

    def test_model_file_exists(self):
        self.assertTrue(os.path.exists(MODEL_PATH),
            "Model not found. Run: python train_ranker.py")


class TestScoreExportCoverage(unittest.TestCase):

    def setUp(self):
        with open(PRODUCTS_PATH) as f:
            products = json.load(f)
        self.product_ids = {p["id"] for p in products}
        try:
            with open(LTR_SCORES_PATH) as f:
                self.scores = json.load(f)
            self.has_scores = True
        except FileNotFoundError:
            self.scores = {}
            self.has_scores = False

    def test_scores_file_exists(self):
        self.assertTrue(self.has_scores, "ltr_health_scores.json not found. Run: python train_ranker.py")

    def test_public_copy_is_synced(self):
        if not self.has_scores:
            self.skipTest("ltr_health_scores.json not found")
        self.assertTrue(os.path.exists(PUBLIC_SCORES_PATH), "public/data/ltr_health_scores.json missing")
        with open(PUBLIC_SCORES_PATH) as f:
            public_scores = json.load(f)
        self.assertEqual(set(public_scores.keys()), set(self.scores.keys()))

    def test_every_product_id_has_score_for_each_key(self):
        if not self.has_scores:
            self.skipTest("ltr_health_scores.json not found")
        for key, score_map in self.scores.items():
            missing = self.product_ids - set(score_map.keys())
            self.assertEqual(missing, set(), f"Key '{key}' missing scores for products: {missing}")

    def test_no_duplicate_product_ids_in_scores(self):
        if not self.has_scores:
            self.skipTest("ltr_health_scores.json not found")
        for key, score_map in list(self.scores.items())[:5]:
            ids = list(score_map.keys())
            duplicates = {pid for pid in ids if ids.count(pid) > 1}
            self.assertEqual(duplicates, set(), f"Duplicate product IDs in '{key}': {duplicates}")

    def test_scores_are_in_valid_range(self):
        if not self.has_scores:
            self.skipTest("ltr_health_scores.json not found")
        for key, score_map in list(self.scores.items())[:5]:
            for pid, score in score_map.items():
                self.assertGreaterEqual(score, 0.04, f"Score {score} < 0.04 for {pid} in {key}")
                self.assertLessEqual(score, 1.001, f"Score {score} > 1.0 for {pid} in {key}")


class TestEvaluationScriptRuns(unittest.TestCase):

    def test_evaluate_ltr_ranker_runs_without_error(self):
        result = subprocess.run(
            [sys.executable, os.path.join(BASE_DIR, "evaluate_ltr_ranker.py")],
            capture_output=True, text=True, cwd=BASE_DIR,
        )
        self.assertEqual(result.returncode, 0, f"evaluate_ltr_ranker.py failed:\n{result.stderr}")
        self.assertIn("SUMMARY", result.stdout)


class TestNoOverfitOnHeldOutGroups(unittest.TestCase):
    """Guardrail against the exact failure this rewrite was meant to fix:
    a held-out ranking metric that is suspiciously perfect is a sign the
    model memorized the small catalog rather than learning to generalize,
    even when the features are leakage-free in the literal sense. A
    perfect NDCG@5 across every held-out query-goal group on a 73-product
    catalog is not something a real, generalizing ranker should produce
    reliably across multiple random splits."""

    def test_held_out_ndcg_is_not_suspiciously_perfect(self):
        if not os.path.exists(LABELS_PATH):
            self.skipTest("relevance_labels.csv not found. Run: python build_relevance_labels.py")
        from train_ranker import (load_labels, query_group_split, group_key,
                                   to_feature_matrix, group_sizes_in_order,
                                   evaluate_groups, HAS_LIGHTGBM,
                                   train_lightgbm, train_fallback)
        rows = load_labels()
        perfect_count = 0
        n_seeds = 5
        for seed in range(n_seeds):
            train_rows, test_rows, _ = query_group_split(rows, test_size=0.2, seed=seed)
            train_rows.sort(key=group_key)
            X_train, y_train, groups_train = to_feature_matrix(train_rows)
            X_test, _, _ = to_feature_matrix(test_rows)
            model = (train_lightgbm(X_train, y_train, groups_train) if HAS_LIGHTGBM
                      else train_fallback(X_train, y_train))
            y_pred = model.predict(X_test)
            metrics = evaluate_groups(test_rows, y_pred, k=5)
            if metrics["ndcg5_mean"] >= 0.999:
                perfect_count += 1
        self.assertLess(
            perfect_count, n_seeds,
            f"Held-out NDCG@5 was a perfect (or near-perfect) 1.000 on "
            f"{perfect_count}/{n_seeds} random splits. This usually means the "
            f"model is memorizing goal+category/threshold combinations on this "
            f"small catalog rather than generalizing — increase regularization "
            f"(fewer leaves/estimators, higher min_child_samples) or reduce the "
            f"one-hot identity features the model can use to memorize."
        )


class TestEvalGroundTruthAgreesWithTrainingLabels(unittest.TestCase):
    """Guardrail against silently shipping an eval set that disagrees with
    the training labels for reasons unrelated to genuine ranking quality
    (e.g. one was curated to respect a price constraint the other ignores,
    or one penalizes stock status and the other doesn't). When the two
    disagree, the LTR model is evaluated against a standard it was never
    trained to optimize for, and a 'loss' in evaluate_ltr_ranker.py may
    reflect a labeling inconsistency rather than a model weakness."""

    def test_eval_relevant_ids_are_not_graded_irrelevant_by_candidates(self):
        from candidates import curated_grade, PRODUCT_MAP as CAND_PRODUCTS
        from evaluate_ltr_ranker import EVAL_QUERIES

        disagreements = []
        for eq in EVAL_QUERIES:
            q, g, rel = eq["query"], eq["goal"], eq["relevant_ids"]
            for pid in rel:
                if pid not in CAND_PRODUCTS:
                    continue
                grade = curated_grade(CAND_PRODUCTS[pid], g)
                if grade == 0:
                    disagreements.append((q, g, pid, grade))

        self.assertEqual(
            disagreements, [],
            f"{len(disagreements)} (query, product) pairs are marked 'relevant' "
            f"in evaluate_ltr_ranker.py's EVAL_QUERIES but graded irrelevant (0) "
            f"by candidates.py's curated_grade() for the same goal: "
            f"{disagreements}. Reconcile by either fixing the eval ground "
            f"truth or the grading rule — this hides whether 'losses' in the "
            f"eval script are real or just label disagreement."
        )


if __name__ == "__main__":
    unittest.main()
