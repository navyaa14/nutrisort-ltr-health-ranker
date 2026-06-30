import { useEffect, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import productsData from "./data/products.json";
import { DeliveryHeader } from "./components/DeliveryHeader";
import { SearchBar } from "./components/SearchBar";
import { CategoryChips } from "./components/CategoryChips";
import { SortControls } from "./components/SortControls";
import { ProductGrid } from "./components/ProductGrid";
import { NutriSortModal } from "./components/NutriSortModal";
import {
  caloriesLowToHigh, explainSort, healthScore,
  preloadMlScores, proteinCalorieRatio, proteinHighToLow,
  proteinPerRupee, smartRank, sugarLowToHigh,
} from "./lib/ranking";
import { applyHealthFilters, searchProducts } from "./lib/search";
import { parseQuery } from "./lib/queryParser";
import type {
  HealthFilter, HealthGoal, Product, ProductCategory, RankedProduct, SortOption,
} from "./types/product";

const PRODUCTS = productsData as Product[];

function App() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ProductCategory | null>(null);
  const [sort, setSort] = useState<SortOption>("smart-rank");
  const [goal, setGoal] = useState<HealthGoal>("muscle_gain");
  const [activeFilters] = useState<HealthFilter[]>([]);
  const [mlReady, setMlReady] = useState(false);
  const [nutriSortOpen, setNutriSortOpen] = useState(true); // open on first load

  useEffect(() => {
    preloadMlScores().then(() => setMlReady(true));
  }, []);

  const parsedQuery = useMemo(() => parseQuery(query), [query]);

  const { displayedProducts, ranked, explanationsById } = useMemo(() => {
    const { products: searched } = searchProducts(PRODUCTS, query);
    const byCategory = category ? searched.filter((p) => p.category === category) : searched;
    const filtered = applyHealthFilters(byCategory, activeFilters);

    const priceCapped = parsedQuery.maxPrice
      ? filtered.filter((p) => p.price <= parsedQuery.maxPrice!)
      : filtered;

    const isExplicitGoalMode = sort === "smart-rank" || sort === "health-score";
    const effectiveGoal: HealthGoal =
      !isExplicitGoalMode && parsedQuery.healthGoal && parsedQuery.healthGoal !== "diabetic_friendly"
        ? (parsedQuery.healthGoal as HealthGoal)
        : goal;

    if (sort === "smart-rank") {
      const rankedResults = smartRank(priceCapped, query, effectiveGoal);
      return { displayedProducts: rankedResults.map((r) => r.product), ranked: rankedResults, explanationsById: undefined };
    }

    if (sort === "health-score") {
      const rankedResults: RankedProduct[] = healthScore(priceCapped, effectiveGoal);
      return { displayedProducts: rankedResults.map((r) => r.product), ranked: rankedResults, explanationsById: undefined };
    }

    let sorted: Product[];
    let explainKey: "protein-high-to-low" | "calories-low-to-high" | "sugar-low-to-high" | "protein-calorie-ratio" | "protein-per-rupee" | null = null;

    switch (sort) {
      case "protein-high-to-low":   sorted = proteinHighToLow(priceCapped);    explainKey = "protein-high-to-low"; break;
      case "calories-low-to-high":  sorted = caloriesLowToHigh(priceCapped);   explainKey = "calories-low-to-high"; break;
      case "sugar-low-to-high":     sorted = sugarLowToHigh(priceCapped);      explainKey = "sugar-low-to-high"; break;
      case "protein-calorie-ratio": sorted = proteinCalorieRatio(priceCapped); explainKey = "protein-calorie-ratio"; break;
      case "protein-per-rupee":     sorted = proteinPerRupee(priceCapped);     explainKey = "protein-per-rupee"; break;
      default: sorted = priceCapped;
    }

    const explanations = explainKey
      ? Object.fromEntries(sorted.slice(0, 8).map((p) => [p.id, explainSort(p, explainKey!)]))
      : undefined;

    return { displayedProducts: sorted, ranked: undefined, explanationsById: explanations };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, category, sort, goal, activeFilters, parsedQuery, mlReady]);

  return (
    <div className="min-h-screen bg-gray-100">
      <div className="mx-auto max-w-2xl bg-white shadow-sm min-h-screen">

        {/* 1. Purple header */}
        <DeliveryHeader />

        {/* 2. Search bar */}
        <div className="bg-white px-4 pt-3 pb-2 sm:px-6">
          <SearchBar query={query} onQueryChange={setQuery} />
        </div>

        {/* 3. NutriSort AI banner — shown when not in smart rank, or as a re-trigger */}
        <div className="px-4 pb-3 sm:px-6">
          <button
            onClick={() => setNutriSortOpen(true)}
            className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-white transition active:scale-[0.99]"
            style={{ background: "linear-gradient(135deg, #5b21b6 0%, #7c3aed 60%, #a855f7 100%)" }}
          >
            <span className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20">
                <Sparkles size={18} className="animate-pulse-ring text-yellow-300" />
              </span>
              <span>
                <span className="flex items-center gap-2">
                  <span className="text-sm font-extrabold">NutriSort AI</span>
                  <span className="rounded bg-yellow-400 px-1.5 py-0.5 text-[9px] font-black text-yellow-900 leading-none">SMART</span>
                </span>
                <span className="block text-[11px] text-purple-200 mt-0.5">
                  Tell us your goal — every product re-ranks instantly
                </span>
              </span>
            </span>
            <span className="shrink-0 rounded-full bg-white/20 px-3 py-1.5 text-xs font-bold">
              Pick goal →
            </span>
          </button>
        </div>

        {/* 4. Category chips — horizontally scrollable */}
        <div className="border-t border-gray-100">
          <CategoryChips activeCategory={category} onSelect={setCategory} />
        </div>

        {/* 5. Count + sort row — sticky */}
        <div className="sticky top-0 z-20 border-y border-gray-100 bg-white/95 backdrop-blur">
          <SortControls
            sort={sort}
            onSortChange={setSort}
            goal={goal}
            onGoalChange={setGoal}
            resultCount={displayedProducts.length}
            resultLabel={
              sort === "smart-rank"
                ? "ML + nutrition + relevance + business signals"
                : undefined
            }
          />
        </div>

        {/* 6. Query parser hint */}
        {query && (parsedQuery.healthGoal || parsedQuery.maxPrice) && (
          <div className="flex flex-wrap items-center gap-2 px-4 pt-3 text-xs sm:px-6">
            <span className="text-ink/50">Detected:</span>
            {parsedQuery.healthGoal && (
              <span className="rounded-full bg-purple-100 px-2.5 py-0.5 font-medium text-purple-700">
                Goal: {parsedQuery.healthGoal.replace(/_/g, " ")}
              </span>
            )}
            {parsedQuery.maxPrice && (
              <span className="rounded-full bg-yellow-100 px-2.5 py-0.5 font-medium text-yellow-700">
                Under ₹{parsedQuery.maxPrice}
              </span>
            )}
          </div>
        )}

        {/* 7. Product grid */}
        <div className="pt-2">
          <ProductGrid
            products={displayedProducts}
            ranked={ranked}
            explanationsById={explanationsById}
            isSmartRank={sort === "smart-rank"}
          />
        </div>

        <footer className="border-t border-gray-100 px-4 py-6 text-center text-[11px] text-gray-400 sm:px-6">
          NutriSort is an independent, nutrition-focused ML ranking prototype. Not affiliated with any
          quick-commerce company. Product and nutrition data is manually curated for demo purposes only.
        </footer>
      </div>

      <NutriSortModal
        open={nutriSortOpen}
        onClose={() => setNutriSortOpen(false)}
        products={PRODUCTS}
        initialGoal={goal}
        onApply={(chosenGoal) => {
          setGoal(chosenGoal);
          setSort("smart-rank");
          setNutriSortOpen(false);
        }}
      />
    </div>
  );
}

export default App;
