import type { HealthFilter, Product } from "../types/product";

const KEYWORD_MAP: Record<string, string[]> = {
  protein:   ["high-protein","protein","gym"],
  gym:       ["gym","high-protein"],
  muscle:    ["gym","high-protein"],
  sugar:     ["low-sugar"],
  calorie:   ["low-calorie","weight-loss"],
  breakfast: ["breakfast"],
  snack:     ["snack"],
  vegan:     ["vegan"],
  keto:      ["keto"],
  fiber:     ["high-fiber"],
  weight:    ["weight-loss"],
  diet:      ["weight-loss","low-calorie"],
  diabetic:  ["diabetic-friendly","low-sugar"],
  budget:    ["protein","high-protein"],
  nuts:      ["keto","high-protein"],
  seeds:     ["keto","gym"],
  bar:       ["protein","gym"],
};

function tokenize(q: string): string[] {
  return q.toLowerCase().replace(/[^a-z0-9\s]/g,"").split(/\s+/).filter(Boolean);
}

export function searchProducts(products: Product[], query: string): { products: Product[] } {
  const tokens = tokenize(query);
  if (tokens.length === 0) return { products };
  const filtered = products.filter((p) => {
    const haystack = [p.name, p.brand, p.category, ...p.tags].join(" ").toLowerCase();
    return tokens.some((token) => {
      if (haystack.includes(token)) return true;
      const mappedTags = KEYWORD_MAP[token];
      return mappedTags?.some((tag) => p.tags.includes(tag)) ?? false;
    });
  });
  return { products: filtered };
}

export function applyHealthFilters(products: Product[], filters: HealthFilter[]): Product[] {
  if (filters.length === 0) return products;
  return products.filter((p) =>
    filters.every((f) => {
      switch (f) {
        case "low_sugar":            return p.sugarPer100g <= 5;
        case "high_protein":         return p.proteinPer100g >= 15;
        case "weight_loss_friendly": return p.caloriesPer100g <= 200 && p.sugarPer100g <= 10;
        case "gym_friendly":         return p.proteinPer100g >= 15 && p.caloriesPer100g >= 50;
        case "diabetic_friendly":    return p.sugarPer100g <= 5 && p.carbsPer100g <= 30;
      }
    })
  );
}
