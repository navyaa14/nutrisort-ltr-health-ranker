/**
 * queryParser.ts
 * Rule-based query parser — extracts health goal, price ceiling,
 * category hint, and sort hint from free-text search queries.
 */

export type ParsedQuery = {
  keywords: string[];
  maxPrice?: number;
  healthGoal?: "muscle_gain" | "weight_loss" | "low_sugar" | "balanced_snack" | "diabetic_friendly" | "budget_protein";
  categoryHint?: string;
  sortHint?: string;
};

const GOAL_PATTERNS: Array<{ patterns: RegExp[]; goal: ParsedQuery["healthGoal"] }> = [
  { patterns: [/muscle/i, /gym\s*snack/i, /high.?protein/i, /protein\s*bar/i, /bulking/i, /gains/i], goal: "muscle_gain" },
  { patterns: [/weight.?loss/i, /low.?calo/i, /light\s*snack/i, /diet\s*food/i, /slim/i, /fat.?loss/i], goal: "weight_loss" },
  { patterns: [/diabetic/i, /sugar.?free/i, /no.?sugar/i, /low.?sugar/i, /sugarless/i], goal: "low_sugar" },
  { patterns: [/budget/i, /cheap/i, /affordable/i, /value\s*protein/i, /under\s*\d+.*protein/i, /protein.*under/i], goal: "budget_protein" },
  { patterns: [/balanced/i, /healthy\s*snack/i, /morning\s*snack/i, /nutritious/i], goal: "balanced_snack" },
];

const CATEGORY_PATTERNS: Array<{ pattern: RegExp; category: string }> = [
  { pattern: /protein\s*bar|bar/i, category: "protein_bar" },
  { pattern: /yogurt|curd|dahi|greek/i, category: "dairy" },
  { pattern: /paneer|tofu/i, category: "paneer_tofu" },
  { pattern: /milk|almond\s*milk|oat\s*milk/i, category: "milk" },
  { pattern: /oats?|cereal|muesli|granola|porridge/i, category: "oats_cereal" },
  { pattern: /peanut\s*butter|almond\s*butter|nut\s*butter/i, category: "peanut_butter" },
  { pattern: /chips?|crisps?|namkeen/i, category: "chips_snacks" },
  { pattern: /biscuit|cookie|digestive/i, category: "biscuits" },
  { pattern: /ice\s*cream|kulfi/i, category: "ice_cream" },
  { pattern: /drink|juice|lassi|shake|energy\s*drink/i, category: "drinks" },
];

const SORT_PATTERNS: Array<{ pattern: RegExp; sortHint: string }> = [
  { pattern: /cheapest|lowest\s*price|budget/i, sortHint: "price_asc" },
  { pattern: /highest\s*protein|most\s*protein/i, sortHint: "protein-high-to-low" },
  { pattern: /lowest\s*calo|fewest\s*calo/i, sortHint: "calories-low-to-high" },
  { pattern: /lowest\s*sugar|least\s*sugar/i, sortHint: "sugar-low-to-high" },
];

export function parseQuery(query: string): ParsedQuery {
  if (!query.trim()) return { keywords: [] };

  const keywords = query.toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/).filter(Boolean);

  const priceMatch = query.match(/(?:under|below|<|less\s+than)\s*₹?\s*(\d+)/i);
  const maxPrice = priceMatch ? parseInt(priceMatch[1]) : undefined;

  let healthGoal: ParsedQuery["healthGoal"] = undefined;
  for (const { patterns, goal } of GOAL_PATTERNS) {
    if (patterns.some((p) => p.test(query))) { healthGoal = goal; break; }
  }

  let categoryHint: string | undefined;
  for (const { pattern, category } of CATEGORY_PATTERNS) {
    if (pattern.test(query)) { categoryHint = category; break; }
  }

  let sortHint: string | undefined;
  for (const { pattern, sortHint: sh } of SORT_PATTERNS) {
    if (pattern.test(query)) { sortHint = sh; break; }
  }

  return { keywords, maxPrice, healthGoal, categoryHint, sortHint };
}
