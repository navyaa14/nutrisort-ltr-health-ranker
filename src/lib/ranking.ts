import type { HealthGoal, Product, RankedProduct, ScoreBreakdown } from "../types/product";

// ── ML health scores (pre-computed from the Python NutriSort LTR Health Ranker) ─
// Loaded from /public/data/ltr_health_scores.json at app startup.
// Keys: "query::goal", values: { productId: score 0.05–1.0 }
let _mlScoresSync: Record<string, Record<string, number>> = {};

export function setMlScores(scores: Record<string, Record<string, number>>) {
  _mlScoresSync = scores;
}

export async function preloadMlScores(): Promise<void> {
  // Prefer the new LTR ranker scores; fall back to legacy health/engagement scores.
  const paths = ["/data/ltr_health_scores.json", "/data/health_ml_scores.json", "/data/ml_scores.json"];
  for (const path of paths) {
    try {
      const res = await fetch(path);
      if (res.ok) {
        const scores = await res.json();
        setMlScores(scores);
        return;
      }
    } catch {
      // try next path
    }
  }
  // Fails gracefully — smart rank falls back to nutrition signals
}

// ── Simple sort utilities ────────────────────────────────────────────────────

export function proteinHighToLow(products: Product[]): Product[] {
  return [...products].sort((a, b) => b.proteinPer100g - a.proteinPer100g);
}

export function caloriesLowToHigh(products: Product[]): Product[] {
  return [...products].sort((a, b) => a.caloriesPer100g - b.caloriesPer100g);
}

export function sugarLowToHigh(products: Product[]): Product[] {
  return [...products].sort((a, b) => a.sugarPer100g - b.sugarPer100g);
}

export function proteinCalorieRatio(products: Product[]): Product[] {
  return [...products].sort((a, b) => {
    const ra = a.caloriesPer100g > 0 ? a.proteinPer100g / a.caloriesPer100g : 0;
    const rb = b.caloriesPer100g > 0 ? b.proteinPer100g / b.caloriesPer100g : 0;
    return rb - ra;
  });
}

export function proteinPerRupee(products: Product[]): Product[] {
  return [...products].sort((a, b) => {
    const ra = a.price > 0 ? a.proteinPer100g / a.price : 0;
    const rb = b.price > 0 ? b.proteinPer100g / b.price : 0;
    return rb - ra;
  });
}

// ── Normalization ────────────────────────────────────────────────────────────

function normalize(value: number, min: number, max: number): number {
  if (max === min) return 0;
  return Math.max(0, Math.min(1, (value - min) / (max - min)));
}

// ── Goal weights ─────────────────────────────────────────────────────────────

const GOAL_WEIGHTS: Record<HealthGoal, { protein: number; calorie: number; sugar: number; fiber: number; ratio: number }> = {
  muscle_gain:       { protein: 0.45, calorie: 0.10, sugar: 0.15, fiber: 0.10, ratio: 0.20 },
  weight_loss:       { protein: 0.25, calorie: 0.35, sugar: 0.20, fiber: 0.15, ratio: 0.05 },
  low_sugar:         { protein: 0.10, calorie: 0.15, sugar: 0.60, fiber: 0.10, ratio: 0.05 },
  balanced_snack:    { protein: 0.25, calorie: 0.20, sugar: 0.25, fiber: 0.20, ratio: 0.10 },
  budget_protein:    { protein: 0.50, calorie: 0.10, sugar: 0.10, fiber: 0.05, ratio: 0.25 },
  diabetic_friendly: { protein: 0.15, calorie: 0.15, sugar: 0.55, fiber: 0.15, ratio: 0.00 },
};

// ── Health score (dataset-relative, used for health-score sort) ──────────────

export function healthScore(products: Product[], goal: HealthGoal): RankedProduct[] {
  if (products.length === 0) return [];
  const proteins = products.map((p) => p.proteinPer100g);
  const calories = products.map((p) => p.caloriesPer100g);
  const sugars   = products.map((p) => p.sugarPer100g);
  const fibers   = products.map((p) => p.fiberPer100g ?? 0);
  const ratios   = products.map((p) => p.caloriesPer100g > 0 ? p.proteinPer100g / p.caloriesPer100g : 0);

  const [minP, maxP] = [Math.min(...proteins), Math.max(...proteins)];
  const [minC, maxC] = [Math.min(...calories), Math.max(...calories)];
  const [minS, maxS] = [Math.min(...sugars),   Math.max(...sugars)];
  const [minF, maxF] = [Math.min(...fibers),   Math.max(...fibers)];
  const [minR, maxR] = [Math.min(...ratios),   Math.max(...ratios)];
  const w = GOAL_WEIGHTS[goal] ?? GOAL_WEIGHTS.balanced_snack;

  const ranked = products.map((p) => {
    const ratio = p.caloriesPer100g > 0 ? p.proteinPer100g / p.caloriesPer100g : 0;
    const score =
      w.protein * normalize(p.proteinPer100g, minP, maxP) +
      w.calorie * (1 - normalize(p.caloriesPer100g, minC, maxC)) +
      w.sugar   * (1 - normalize(p.sugarPer100g, minS, maxS)) +
      w.fiber   * normalize(p.fiberPer100g ?? 0, minF, maxF) +
      w.ratio   * normalize(ratio, minR, maxR);
    return { product: p, score: Math.round(score * 100), reason: buildReason(p, goal, ratio) };
  });
  return ranked.sort((a, b) => b.score - a.score);
}

// ── Nutrition score (absolute, used in hybrid) ───────────────────────────────

export function nutritionScoreRaw(product: Product, goal: HealthGoal): number {
  const prot  = product.proteinPer100g;
  const cal   = product.caloriesPer100g;
  const sugar = product.sugarPer100g;
  const fiber = product.fiberPer100g ?? 0;
  const ratio = cal > 0 ? prot / cal : 0;
  const w = GOAL_WEIGHTS[goal] ?? GOAL_WEIGHTS.balanced_snack;
  return (
    w.protein * Math.min(1, prot / 35) +
    w.calorie * Math.max(0, 1 - cal / 650) +
    w.sugar   * Math.max(0, 1 - sugar / 30) +
    w.fiber   * Math.min(1, fiber / 15) +
    w.ratio   * Math.min(1, ratio * 10)
  );
}

function buildReason(p: Product, goal: HealthGoal, ratio: number): string {
  const parts: string[] = [];
  if (p.proteinPer100g >= 20) parts.push(`${p.proteinPer100g}g protein/100g`);
  if (p.caloriesPer100g <= 100) parts.push(`only ${p.caloriesPer100g} kcal/100g`);
  if (p.sugarPer100g <= 3) parts.push(`very low sugar (${p.sugarPer100g}g)`);
  if ((p.fiberPer100g ?? 0) >= 6) parts.push(`${p.fiberPer100g}g fiber`);
  if (ratio >= 0.06) parts.push(`${(ratio * 100).toFixed(1)}% protein-to-calorie ratio`);
  if (parts.length === 0) return `Solid ${goal.replace(/_/g, " ")} choice with balanced macros`;
  return `Ranked high for ${goal.replace(/_/g, " ")}: ${parts.join(", ")}`;
}

// ── Query relevance ───────────────────────────────────────────────────────────

function queryRelevance(product: Product, query: string): number {
  if (!query.trim()) return 0.5;
  const tokens = query.toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 0.5;
  const haystack = [product.name, product.brand, product.category.replace(/_/g, " "), ...product.tags].join(" ").toLowerCase();
  return tokens.filter((t) => haystack.includes(t)).length / tokens.length;
}

const GOAL_TAGS: Record<HealthGoal, Set<string>> = {
  muscle_gain:       new Set(["high-protein", "gym", "protein"]),
  weight_loss:       new Set(["weight-loss", "low-calorie", "low-fat"]),
  low_sugar:         new Set(["low-sugar", "sugar-free", "diabetic-friendly", "diet"]),
  balanced_snack:    new Set(["breakfast", "fiber", "high-fiber", "low-sugar"]),
  budget_protein:    new Set(["protein", "high-protein", "gym"]),
  diabetic_friendly: new Set(["low-sugar", "sugar-free", "diabetic-friendly", "diet"]),
};

function goalTagRelevance(product: Product, goal: HealthGoal): number {
  const relevantTags = GOAL_TAGS[goal];
  if (!relevantTags || relevantTags.size === 0) return 0;
  const productTags = new Set(product.tags);
  let overlap = 0;
  relevantTags.forEach((t) => { if (productTags.has(t)) overlap += 1; });
  return overlap / relevantTags.size;
}

// ── Business score ────────────────────────────────────────────────────────────

function businessScore(product: Product): number {
  return (
    ((product.rating ?? 4.0) / 5) * 0.35 +
    ((product.popularityScore ?? 50) / 100) * 0.30 +
    Math.min(1, (product.discountPercent ?? 0) / 30) * 0.10 +
    (product.inStock !== false ? 1.0 : 0.0) * 0.15 +
    Math.max(0, 1 - (product.deliveryMinutes ?? 20) / 40) * 0.10
  );
}

// ── Default query-goal fallback map ──────────────────────────────────────────

const GOAL_QUERY_MAP: Record<HealthGoal, string> = {
  muscle_gain:       "high protein snacks",
  weight_loss:       "low calorie breakfast",
  low_sugar:         "low sugar drinks",
  balanced_snack:    "healthy snack",
  budget_protein:    "budget protein under 150",
  diabetic_friendly: "diabetic friendly snacks",
};

// ── Smart Rank: LTR Health Score + Nutrition + Query + Business ─────────────
//
// Final formula (as per spec):
//   final_score = 0.70 * ltr_ml_score
//               + 0.15 * nutrition_score
//               + 0.10 * query_relevance_score
//               + 0.05 * business_score
//   final_score = final_score * relevance_gate
//
// The LTR ML score is the dominant factor (0.70 weight); nutrition_score
// is kept as a backup/explainability signal, not the primary driver.
// Fallback order when exact key missing:
//   1. closest precomputed query-goal key (goal default)
//   2. nutrition + goal-tag signals only (no fake ML score)
//
// Health filter chips remain rule-based (see HealthFilterChips.tsx).
// Smart Rank is the ML-driven ranking.

export function smartRank(products: Product[], query: string, goal: HealthGoal): RankedProduct[] {
  if (products.length === 0) return [];

  // Build lookup key: exact query first, then goal default
  const exactKey = query.trim()
    ? `${query.toLowerCase().trim()}::${goal}`
    : `${GOAL_QUERY_MAP[goal]}::${goal}`;

  const defaultKey = `${GOAL_QUERY_MAP[goal]}::${goal}`;

  // Fallback chain: exact → goal default → empty (nutrition only)
  const mlScoreMap =
    _mlScoresSync[exactKey] ??
    _mlScoresSync[defaultKey] ??
    {};

  const hasMlData = Object.keys(mlScoreMap).length > 0;
  const usingExactKey = hasMlData && !!_mlScoresSync[exactKey];

  return products
    .map((p) => {
      // ML health score: pre-normalized [0.05, 1.0]
      // Unknown products get low default (0.05) so they don't crowd out scored ones.
      const mlRaw   = hasMlData ? (mlScoreMap[p.id] ?? 0.05) : 0.5;
      const nutrRaw = nutritionScoreRaw(p, goal);
      const bizRaw  = businessScore(p);

      // Query relevance: only active when user types something
      const hasQuery = query.trim().length > 0;
      const queryRaw = hasQuery ? queryRelevance(p, query) : 0;

      // Relevance gate: literal match OR goal-tag match
      const combinedRelevance = hasQuery
        ? Math.max(queryRaw, goalTagRelevance(p, goal))
        : goalTagRelevance(p, goal);

      // Gate: [0.25, 1.0] — off-topic items penalised but not zeroed
      const relevanceGate = 0.25 + 0.75 * Math.min(1, combinedRelevance * 1.8);

      // Weighted base (spec formula):
      //   0.70 * ltr_ml_score + 0.15 * nutrition + 0.10 * query_rel + 0.05 * business
      const base = hasMlData
        ? (0.70 * mlRaw + 0.15 * nutrRaw + 0.10 * (hasQuery ? queryRaw : 0) + 0.05 * bizRaw)
        : (0.55 * nutrRaw + 0.30 * goalTagRelevance(p, goal) + 0.15 * bizRaw);

      const finalScore = base * relevanceGate;

      const breakdown: ScoreBreakdown = {
        ml:        Math.round(mlRaw * 100),
        nutrition: Math.round(nutrRaw * 100),
        query:     Math.round(combinedRelevance * 100),
        business:  Math.round(bizRaw * 100),
      };

      return {
        product: p,
        score: Math.round(finalScore * 100),
        reason: buildHealthReason(p, goal, mlRaw, nutrRaw, combinedRelevance, usingExactKey),
        scoreBreakdown: breakdown,
      };
    })
    .sort((a, b) => b.score - a.score);
}

// ── Health-focused explanation ────────────────────────────────────────────────

function buildHealthReason(
  p: Product,
  goal: HealthGoal,
  ml: number,
  nutr: number,
  _q: number,
  usingExactKey: boolean
): string {
  const goalLabel = goal.replace(/_/g, " ");
  const ppc = p.caloriesPer100g > 0 ? (p.proteinPer100g / p.caloriesPer100g) * 100 : 0;

  // Confidence wording is driven by the live LTR ranker score (ml), not a fixed label —
  // it reflects whatever the model actually predicted for this product + goal.
  const confidence =
    ml >= 0.85 ? "an excellent match" :
    ml >= 0.65 ? "a strong match" :
    ml >= 0.45 ? "a good match" :
    usingExactKey ? "a fair match" : "a possible match";

  // Plain-English reasons, each gated on the product's real nutrition numbers —
  // nothing here is a fixed template string per product, it's assembled per-item.
  const reasons: string[] = [];

  if (p.proteinPer100g >= 20) reasons.push(`high protein (${p.proteinPer100g}g/100g)`);
  else if (p.proteinPer100g >= 10) reasons.push(`moderate protein (${p.proteinPer100g}g/100g)`);

  if (p.sugarPer100g <= 2) reasons.push("very low sugar");
  else if (p.sugarPer100g <= 5) reasons.push(`low sugar (${p.sugarPer100g}g)`);
  else if (p.sugarPer100g >= 20) reasons.push(`higher sugar (${p.sugarPer100g}g) — best in moderation`);

  if (goal === "weight_loss" && p.caloriesPer100g <= 150) reasons.push("light on calories");
  if (goal === "muscle_gain" && p.caloriesPer100g >= 300) reasons.push("calorie-dense, good for bulking");

  if ((p.fiberPer100g ?? 0) >= 6) reasons.push(`good fibre (${p.fiberPer100g}g)`);

  if (ppc >= 8) reasons.push("an efficient protein-to-calorie ratio");

  if ((p.rating ?? 0) >= 4.4) reasons.push(`highly rated (${p.rating}★)`);

  if (reasons.length < 2 && nutr >= 0.6) reasons.push("a well-balanced nutrition profile overall");

  const lead = `Our health ranking model finds this ${confidence} for your ${goalLabel} goal`;

  if (reasons.length === 0) return `${lead}.`;
  return `${lead} — ${reasons.slice(0, 3).join(", ")}.`;
}

// ── ML explainability for product cards ──────────────────────────────────────
// Returns structured explainability fields for popup/card display.

export interface HealthExplain {
  mlHealthMatch: string;       // e.g. "91%"
  proteinFit: string;          // "High" | "Moderate" | "Low"
  sugarRisk: string;           // "Low" | "Moderate" | "High"
  calorieEfficiency: string;   // "Good" | "Moderate" | "Low"
  bestFor: string;             // e.g. "Muscle Gain"
  reasonText: string;          // full explanation sentence
}

export function getHealthExplain(product: Product, goal: HealthGoal, mlScore?: number): HealthExplain {
  const goalLabel = goal.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
  const ml = mlScore ?? 0.5;
  const mlPct = Math.round(ml * 100);

  const prot    = product.proteinPer100g;
  const cal     = product.caloriesPer100g;
  const sugar   = product.sugarPer100g;
  const ppc     = cal > 0 ? (prot / cal * 100) : 0;
  const ppcStr  = ppc.toFixed(1);

  const proteinFit: string =
    prot >= 20 ? "High" : prot >= 10 ? "Moderate" : "Low";

  const sugarRisk: string =
    sugar <= 3 ? "Low" : sugar <= 10 ? "Moderate" : "High";

  const calorieEfficiency: string =
    ppc >= 8 ? "Good" : ppc >= 4 ? "Moderate" : "Low";

  // Build a human-readable sentence
  const mainReason = ml >= 0.65
    ? `Ranked high because the health ranker gives it a ${mlPct}% match for ${goalLabel}`
    : `Moderate health ranker match (${mlPct}%) for ${goalLabel}`;

  const details: string[] = [];
  if (prot >= 15) details.push(`${prot}g protein/100g`);
  if (ppcStr !== "0.0") details.push(`${ppcStr}% protein-calorie efficiency`);
  if (sugar <= 5) details.push(`low sugar (${sugar}g)`);
  else if (sugar > 15) details.push(`note: high sugar (${sugar}g)`);

  const reasonText = details.length > 0
    ? `${mainReason}, with ${details.join(", ")}.`
    : `${mainReason}.`;

  return {
    mlHealthMatch:     `${mlPct}%`,
    proteinFit,
    sugarRisk,
    calorieEfficiency,
    bestFor:           goalLabel,
    reasonText,
  };
}

// ── Explainability (sort-key explanations) ────────────────────────────────────

type ExplainKey = "protein-high-to-low" | "calories-low-to-high" | "sugar-low-to-high" | "protein-calorie-ratio" | "protein-per-rupee";

export function explainSort(product: Product, key: ExplainKey): string {
  const ratio = product.caloriesPer100g > 0 ? ((product.proteinPer100g / product.caloriesPer100g) * 100).toFixed(1) : "0";
  switch (key) {
    case "protein-high-to-low":   return `${product.proteinPer100g}g protein per 100g — tops this list`;
    case "calories-low-to-high":  return `Only ${product.caloriesPer100g} kcal per 100g — one of the lightest here`;
    case "sugar-low-to-high":     return `Just ${product.sugarPer100g}g sugar per 100g — great for cutting sugar`;
    case "protein-calorie-ratio": return `${ratio}% protein-to-calorie ratio — more protein for fewer calories`;
    case "protein-per-rupee":     return `${product.proteinPer100g}g protein at ₹${product.price} — strong value`;
  }
}
