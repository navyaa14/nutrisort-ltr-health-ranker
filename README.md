# NutriSort Quick Commerce

> A Zepto/Blinkit-style grocery UI with nutrition-aware ranking and health filters — built as a portfolio prototype.

**NutriSort Quick Commerce is an independent prototype. It is not affiliated with, endorsed by, or connected to Zepto, Blinkit, or any other quick-commerce company.**

---

## Problem Statement

Quick-commerce apps let you sort by price or popularity. For the 100M+ Indians who are gym-goers, diabetics, or health-conscious shoppers, there's **no way to sort by protein content, filter by sugar, or see nutrition data at a glance** without opening each product individually.

## Solution

NutriSort adds a **nutrition-awareness layer** on top of the quick-commerce experience:

- Sort by protein, calories, sugar, protein-to-calorie ratio, protein-per-rupee
- Filter by Low Sugar / High Protein / Weight Loss Friendly / Gym Friendly
- Health Score tailored to your goal (muscle gain, weight loss, low sugar, balanced snack)
- "Why ranked high?" explainability on top products
- Natural search: "low calorie breakfast", "gym snacks under 200", "vegan"

---

## Ranking Formulas

### Simple sorts
```
proteinHighToLow:    sort desc by proteinPer100g
caloriesLowToHigh:   sort asc  by caloriesPer100g
sugarLowToHigh:      sort asc  by sugarPer100g
proteinCalorieRatio: sort desc by (proteinPer100g / caloriesPer100g)
proteinPerRupee:     sort desc by (proteinPer100g / price)
```

### Health Score (0–100)
Each nutrient is min-max normalised across visible products, then weighted:

| Weight        | muscle_gain | weight_loss | low_sugar | balanced_snack |
|---------------|-------------|-------------|-----------|----------------|
| Protein ↑     | 0.45        | 0.25        | 0.10      | 0.25           |
| Calorie ↓     | 0.10        | 0.35        | 0.15      | 0.20           |
| Sugar ↓       | 0.15        | 0.20        | 0.60      | 0.25           |
| Fiber ↑       | 0.10        | 0.15        | 0.10      | 0.20           |
| P:Cal Ratio ↑ | 0.20        | 0.05        | 0.05      | 0.10           |

---

## Project Structure

```
src/
├── components/     # CategoryChips, DeliveryHeader, HealthFilterChips,
│                   # ProductCard, ProductGrid, SearchBar, SortControls
├── data/
│   └── products.json          # 57-product dataset (real label values)
├── lib/
│   ├── constants.ts           # Labels, options, suggestions
│   ├── ranking.ts             # All sort + health score functions
│   ├── ranking.test.ts        # 10 unit tests (vitest)
│   └── search.ts              # Keyword search + health filters
├── types/product.ts           # TypeScript interfaces
└── App.tsx                    # Root state + filtering pipeline
```

---

## How to Run

```bash
npm install
npm run dev      # localhost:5173
npm test         # 10 unit tests
npm run build    # production bundle
```

## Tech Stack

React 19 + TypeScript · Tailwind CSS v4 · Vite 8 · Vitest · Lucide React

---

## Future Scope

1. FastAPI backend for server-side ranking at scale
2. User goal profiles saved to localStorage / auth
3. Barcode scanner → real nutrition data ingestion
4. ML ranking from click and add-to-cart signals
5. Integration with nutritionix / USDA / Open Food Facts

---

*This prototype demonstrates how quick-commerce apps can improve health-focused product discovery by adding nutrition-aware ranking and filters.*
