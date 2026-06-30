import type { HealthFilter, HealthGoal, ProductCategory, SortOption } from "../types/product";

export const ALL_CATEGORIES: ProductCategory[] = ["protein_bar","dairy","paneer_tofu","milk","oats_cereal","peanut_butter","chips_snacks","biscuits","ice_cream","drinks","health_snacks"];

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  protein_bar:"Protein Bars",dairy:"Yogurt & Curd",paneer_tofu:"Paneer & Tofu",milk:"Milk",oats_cereal:"Oats & Cereal",peanut_butter:"Peanut Butter",chips_snacks:"Chips & Snacks",biscuits:"Biscuits",ice_cream:"Ice Cream",drinks:"Drinks",health_snacks:"Health Snacks",
};

export const CATEGORY_EMOJI: Record<ProductCategory, string> = {
  protein_bar:"🍫",dairy:"🥛",paneer_tofu:"🧀",milk:"🥛",oats_cereal:"🌾",peanut_butter:"🥜",chips_snacks:"🍿",biscuits:"🍪",ice_cream:"🍦",drinks:"🥤",health_snacks:"🥗",
};

// Category-correct fallback images, used by ProductCard's onError handler so that
// a broken/mismatched product image never falls back to something unrelated.
export const CATEGORY_FALLBACK_IMAGES: Record<ProductCategory, string> = {
  protein_bar: "https://images.unsplash.com/photo-1622484212850-eb596d769edc?w=400",
  dairy: "https://images.unsplash.com/photo-1571212515416-fef01fc43637?w=400",
  paneer_tofu: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400",
  milk: "https://images.unsplash.com/photo-1563636619-e9143da7973b?w=400",
  oats_cereal: "https://images.unsplash.com/photo-1497888329096-51c27beff665?w=400",
  peanut_butter: "https://images.unsplash.com/photo-1559181567-c3190ca9d715?w=400",
  chips_snacks: "https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=400",
  biscuits: "https://images.unsplash.com/photo-1558961363-fa8fdf82db35?w=400",
  ice_cream: "https://images.unsplash.com/photo-1497034825429-c343d7c6a68f?w=400",
  drinks: "https://images.unsplash.com/photo-1544145945-f90425340c7e?w=400",
  health_snacks: "https://images.unsplash.com/photo-1490818387583-1baba5e638af?w=400",
};

export const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "relevance",             label: "Relevance" },
  { value: "smart-rank",            label: "⚡ Smart Rank (ML)" },
  { value: "health-score",          label: "⭐ Health Score" },
  { value: "protein-high-to-low",   label: "Protein ↑" },
  { value: "calories-low-to-high",  label: "Calories ↓" },
  { value: "sugar-low-to-high",     label: "Sugar ↓" },
  { value: "protein-calorie-ratio", label: "Protein:Calorie Ratio" },
  { value: "protein-per-rupee",     label: "Protein per ₹" },
];

export const HEALTH_FILTER_OPTIONS: { value: HealthFilter; label: string; emoji: string }[] = [
  { value: "low_sugar",            label: "Low Sugar",            emoji: "🚫🍬" },
  { value: "high_protein",         label: "High Protein",         emoji: "💪" },
  { value: "weight_loss_friendly", label: "Weight Loss Friendly", emoji: "⚖️" },
  { value: "gym_friendly",         label: "Gym Friendly",         emoji: "🏋️" },
  { value: "diabetic_friendly",    label: "Diabetic Friendly",    emoji: "🩺" },
];

export const HEALTH_GOAL_OPTIONS: { value: HealthGoal; label: string }[] = [
  { value: "muscle_gain",    label: "💪 Muscle Gain" },
  { value: "weight_loss",    label: "⚖️ Weight Loss" },
  { value: "low_sugar",      label: "🚫 Low Sugar" },
  { value: "balanced_snack", label: "🥗 Balanced" },
  { value: "budget_protein",    label: "💰 Budget Protein" },
  { value: "diabetic_friendly", label: "🩺 Diabetic Friendly" },
];

export const SEARCH_SUGGESTIONS = ["High protein snacks","Low sugar drinks","Gym snacks under ₹200","Budget protein"];
