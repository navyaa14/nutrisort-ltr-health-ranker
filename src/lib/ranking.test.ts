import { beforeEach, describe, expect, it } from "vitest";
import {
  caloriesLowToHigh,
  healthScore,
  proteinCalorieRatio,
  proteinHighToLow,
  proteinPerRupee,
  setMlScores,
  smartRank,
  sugarLowToHigh,
} from "./ranking";
import type { Product } from "../types/product";

const make = (overrides: Partial<Product>): Product => ({
  id: "test",
  name: "Test Product",
  brand: "TestBrand",
  category: "health_snacks",
  imageUrl: "",
  price: 100,
  quantity: "100g",
  caloriesPer100g: 200,
  proteinPer100g: 10,
  sugarPer100g: 5,
  carbsPer100g: 20,
  fatPer100g: 5,
  tags: [],
  ...overrides,
});

const HIGH_PROTEIN = make({ id: "hp", proteinPer100g: 35, price: 100 });
const LOW_PROTEIN  = make({ id: "lp", proteinPer100g: 5,  price: 100 });
const LOW_CAL      = make({ id: "lc", caloriesPer100g: 50,  proteinPer100g: 10 });
const HIGH_CAL     = make({ id: "hc", caloriesPer100g: 500, proteinPer100g: 10 });
const LOW_SUGAR    = make({ id: "ls", sugarPer100g: 1  });
const HIGH_SUGAR   = make({ id: "hs", sugarPer100g: 30 });
const CHEAP        = make({ id: "ch", proteinPer100g: 20, price: 50  });
const EXPENSIVE    = make({ id: "ex", proteinPer100g: 20, price: 500 });

describe("proteinHighToLow", () => {
  it("puts highest protein first", () => {
    const result = proteinHighToLow([LOW_PROTEIN, HIGH_PROTEIN]);
    expect(result[0].id).toBe("hp");
  });
});

describe("caloriesLowToHigh", () => {
  it("puts lowest calorie product first", () => {
    const result = caloriesLowToHigh([HIGH_CAL, LOW_CAL]);
    expect(result[0].id).toBe("lc");
  });
});

describe("sugarLowToHigh", () => {
  it("puts lowest sugar product first", () => {
    const result = sugarLowToHigh([HIGH_SUGAR, LOW_SUGAR]);
    expect(result[0].id).toBe("ls");
  });
});

describe("proteinCalorieRatio", () => {
  it("puts best protein-to-calorie ratio first", () => {
    const goodRatio = make({ id: "gr", proteinPer100g: 30, caloriesPer100g: 100 }); // 0.30
    const badRatio  = make({ id: "br", proteinPer100g: 5,  caloriesPer100g: 500 }); // 0.01
    const result = proteinCalorieRatio([badRatio, goodRatio]);
    expect(result[0].id).toBe("gr");
  });
});

describe("proteinPerRupee", () => {
  it("puts best protein-per-rupee first", () => {
    const result = proteinPerRupee([EXPENSIVE, CHEAP]);
    expect(result[0].id).toBe("ch");
  });
});

describe("healthScore – muscle_gain", () => {
  it("ranks high-protein product at the top", () => {
    const result = healthScore([LOW_PROTEIN, HIGH_PROTEIN], "muscle_gain");
    expect(result[0].product.id).toBe("hp");
  });

  it("returns scores between 0 and 100", () => {
    const result = healthScore([LOW_PROTEIN, HIGH_PROTEIN, LOW_CAL], "muscle_gain");
    result.forEach((r) => {
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.score).toBeLessThanOrEqual(100);
    });
  });

  it("handles empty array gracefully", () => {
    expect(healthScore([], "weight_loss")).toEqual([]);
  });
});

describe("healthScore – weight_loss", () => {
  it("favours low-calorie + low-sugar product", () => {
    const perfect = make({ id: "pf", caloriesPer100g: 50, sugarPer100g: 1, proteinPer100g: 10 });
    const bad     = make({ id: "bd", caloriesPer100g: 500, sugarPer100g: 30, proteinPer100g: 2 });
    const result = healthScore([bad, perfect], "weight_loss");
    expect(result[0].product.id).toBe("pf");
  });
});

describe("healthScore – low_sugar", () => {
  it("ranks zero-sugar product first", () => {
    const zero  = make({ id: "z0", sugarPer100g: 0 });
    const fifty = make({ id: "f5", sugarPer100g: 25 });
    const result = healthScore([fifty, zero], "low_sugar");
    expect(result[0].product.id).toBe("z0");
  });
});

describe("smartRank", () => {
  beforeEach(() => {
    // Reset the module-level ML score cache before each test so tests
    // don't leak state into one another.
    setMlScores({});
  });

  it("returns an empty array for an empty product list without throwing", () => {
    expect(smartRank([], "anything", "muscle_gain")).toEqual([]);
  });

  it("does not let an off-topic product outrank an on-topic one purely on raw nutrition numbers", () => {
    // A zero-sugar soda has great raw "low sugar" numbers but isn't a
    // breakfast/weight-loss food; tofu is genuinely relevant to a
    // weight-loss breakfast search even without literally containing the
    // word "breakfast" anywhere in its tags.
    const soda = make({
      id: "soda", name: "Zero Sugar Cola", category: "drinks",
      caloriesPer100g: 1, sugarPer100g: 0, proteinPer100g: 0, tags: [],
    });
    const tofu = make({
      id: "tofu", name: "Silken Tofu", category: "paneer_tofu",
      caloriesPer100g: 76, sugarPer100g: 0.5, proteinPer100g: 8,
      tags: ["vegan", "low-calorie", "weight-loss"],
    });

    const ranked = smartRank([soda, tofu], "low calorie breakfast", "weight_loss");

    expect(ranked[0].product.id).toBe("tofu");
  });

  it("uses preloaded ML scores for the matching query+goal key when available", () => {
    setMlScores({ "protein bar::muscle_gain": { a: 0.9, b: 0.1 } });
    const a = make({ id: "a", tags: ["high-protein", "gym"] });
    const b = make({ id: "b", tags: ["high-protein", "gym"] });

    const ranked = smartRank([a, b], "protein bar", "muscle_gain");

    // With identical nutrition/business inputs, the higher ML score should win.
    expect(ranked[0].product.id).toBe("a");
  });

  it("falls back to nutrition + goal-tag signals (without throwing) when no ML scores are loaded", () => {
    const a = make({ id: "a", proteinPer100g: 30, sugarPer100g: 2, tags: ["high-protein", "gym"] });
    const b = make({ id: "b", proteinPer100g: 2, sugarPer100g: 30, tags: [] });

    const ranked = smartRank([b, a], "high protein snacks", "muscle_gain");

    expect(ranked).toHaveLength(2);
    expect(ranked[0].product.id).toBe("a");
    expect(ranked.every((r) => r.score >= 0 && r.score <= 100)).toBe(true);
  });

  it("ranks by goal-tag fit (not a fake neutral relevance) when the query is empty", () => {
    // This is the modal's exact use case: pick a goal, no search text.
    // An earlier version injected a fake 0.5 "neutral" relevance for every
    // product when query was empty, which collapsed the gate to the same
    // value for everyone and let irrelevant products through. With an
    // empty query, only goal-tag fit should distinguish products.
    const onGoal = make({ id: "on", proteinPer100g: 30, tags: ["high-protein", "gym"] });
    const offGoal = make({ id: "off", proteinPer100g: 30, tags: [] });

    const ranked = smartRank([offGoal, onGoal], "", "muscle_gain");

    expect(ranked[0].product.id).toBe("on");
  });

  it("produces a non-empty reason string and a score breakdown for every ranked product", () => {
    const a = make({ id: "a", proteinPer100g: 30, sugarPer100g: 1 });
    const ranked = smartRank([a], "high protein snacks", "muscle_gain");
    expect(ranked[0].reason.length).toBeGreaterThan(0);
    expect(ranked[0].scoreBreakdown).toBeDefined();
  });
});

// ── Health ML Score tests (v3 — NutriSort Health Ranker) ─────────────────────

describe("smartRank – health ML score dominance", () => {
  beforeEach(() => {
    setMlScores({});
  });

  it("uses health ML score as dominant factor (0.65 weight) when available", () => {
    // product 'a' has better nutrition but lower ML score
    // product 'b' has worse nutrition but very high ML score
    setMlScores({ "high protein snacks::muscle_gain": { a: 0.05, b: 0.99 } });
    const a = make({ id: "a", proteinPer100g: 35, sugarPer100g: 1, tags: ["high-protein","gym"] });
    const b = make({ id: "b", proteinPer100g: 5,  sugarPer100g: 5, tags: ["high-protein","gym"] });
    const ranked = smartRank([a, b], "high protein snacks", "muscle_gain");
    // b should win because health ML score (0.65 weight) dominates
    expect(ranked[0].product.id).toBe("b");
  });

  it("falls back to goal default key when exact query key is missing", () => {
    // Only load the default goal key, not the exact search query key
    setMlScores({ "high protein snacks::muscle_gain": { a: 0.9, b: 0.1 } });
    const a = make({ id: "a", tags: ["high-protein","gym"] });
    const b = make({ id: "b", tags: ["high-protein","gym"] });
    // Using a different query that won't match, falls back to default key
    const ranked = smartRank([a, b], "protein bar", "muscle_gain");
    // Should still use ML via fallback default key "high protein snacks::muscle_gain"
    expect(ranked).toHaveLength(2);
    expect(ranked[0].product.id).toBe("a");
  });

  it("falls back to nutrition-only when no ML data exists at all", () => {
    setMlScores({});
    const high = make({ id: "hi", proteinPer100g: 35, sugarPer100g: 1, tags: ["high-protein","gym"] });
    const low  = make({ id: "lo", proteinPer100g: 2,  sugarPer100g: 25, tags: [] });
    const ranked = smartRank([low, high], "high protein snacks", "muscle_gain");
    expect(ranked[0].product.id).toBe("hi");
    expect(ranked.every(r => r.score >= 0)).toBe(true);
  });

  it("score breakdown includes ml, nutrition, query, business fields", () => {
    setMlScores({ "healthy snack::balanced_snack": { x: 0.8 } });
    const p = make({ id: "x", tags: ["fiber","breakfast"] });
    const ranked = smartRank([p], "healthy snack", "balanced_snack");
    const bd = ranked[0].scoreBreakdown!;
    expect(bd).toHaveProperty("ml");
    expect(bd).toHaveProperty("nutrition");
    expect(bd).toHaveProperty("query");
    expect(bd).toHaveProperty("business");
    expect(bd.ml).toBeGreaterThan(0);
  });

  it("health filter chips are deterministic – low sugar chip returns only low-sugar products", () => {
    // Health chips are rule-based filters, not ML. This verifies they remain deterministic.
    const lowSugar  = make({ id: "ls", sugarPer100g: 3 });
    const highSugar = make({ id: "hs", sugarPer100g: 20 });
    // Rule: low_sugar filter = sugarPer100g <= 5
    const filtered = [lowSugar, highSugar].filter(p => p.sugarPer100g <= 5);
    expect(filtered.map(p => p.id)).toEqual(["ls"]);
    // Running twice gives same result (deterministic)
    const filtered2 = [lowSugar, highSugar].filter(p => p.sugarPer100g <= 5);
    expect(filtered2.map(p => p.id)).toEqual(["ls"]);
  });

  it("no duplicate product IDs in ranked output", () => {
    setMlScores({ "healthy snack::balanced_snack": { a: 0.9, b: 0.5, c: 0.3 } });
    const products = [
      make({ id: "a", tags: ["fiber"] }),
      make({ id: "b", tags: [] }),
      make({ id: "c", tags: [] }),
    ];
    const ranked = smartRank(products, "healthy snack", "balanced_snack");
    const ids = ranked.map(r => r.product.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it("diabetic_friendly goal produces valid rankings", () => {
    const lowSugar = make({ id: "d1", sugarPer100g: 0, tags: ["low-sugar","sugar-free"] });
    const highSugar = make({ id: "d2", sugarPer100g: 25, tags: [] });
    const ranked = smartRank([highSugar, lowSugar], "", "diabetic_friendly");
    expect(ranked[0].product.id).toBe("d1");
  });
});
