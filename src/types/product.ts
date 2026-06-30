export type ProductCategory =
  | "protein_bar" | "dairy" | "paneer_tofu" | "milk" | "oats_cereal"
  | "peanut_butter" | "chips_snacks" | "biscuits" | "ice_cream" | "drinks" | "health_snacks";

export type SortOption =
  | "relevance" | "protein-high-to-low" | "calories-low-to-high"
  | "sugar-low-to-high" | "protein-calorie-ratio" | "protein-per-rupee"
  | "health-score" | "smart-rank";

export type HealthGoal = "muscle_gain" | "weight_loss" | "low_sugar" | "balanced_snack" | "budget_protein" | "diabetic_friendly";

export type HealthFilter = "low_sugar" | "high_protein" | "weight_loss_friendly" | "gym_friendly" | "diabetic_friendly";

export interface Product {
  id: string;
  name: string;
  brand: string;
  category: ProductCategory;
  imageUrl: string;
  price: number;
  quantity: string;
  caloriesPer100g: number;
  proteinPer100g: number;
  sugarPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g?: number;
  sodiumMgPer100g?: number;
  popularityScore?: number;
  rating?: number;
  discountPercent?: number;
  inStock?: boolean;
  deliveryMinutes?: number;
  sourceUrl?: string;
  tags: string[];
}

export interface ScoreBreakdown {
  ml: number;
  nutrition: number;
  query: number;
  business: number;
}

export interface RankedProduct {
  product: Product;
  score: number;
  reason: string;
  scoreBreakdown?: ScoreBreakdown;
}
