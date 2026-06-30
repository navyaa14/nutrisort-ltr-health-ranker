import { Plus, Zap } from "lucide-react";
import { useState } from "react";
import type { Product, RankedProduct } from "../types/product";
import { CATEGORY_FALLBACK_IMAGES } from "../lib/constants";

interface ProductCardProps {
  product: Product;
  ranked?: RankedProduct;
  explanation?: string;
  isSmartRank?: boolean;
}

function NutriBadge({ label, value, unit, color }: { label: string; value: number; unit: string; color: "green" | "red" | "amber" }) {
  const colorMap = { green: "bg-spinach-50 text-spinach-700", red: "bg-berry-100 text-berry-500", amber: "bg-mango-100 text-mango-600" };
  return (
    <div className={`rounded-md px-1.5 py-0.5 text-center ${colorMap[color]}`}>
      <div className="text-[11px] font-bold leading-none">{value}<span className="text-[9px] font-medium">{unit}</span></div>
      <div className="text-[9px] uppercase tracking-wide opacity-70">{label}</div>
    </div>
  );
}

export function ProductCard({ product: p, ranked, explanation, isSmartRank }: ProductCardProps) {
  const [added, setAdded] = useState(false);
  const isTopPick = ranked && ranked.score >= 65;

  function handleAdd() {
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
  }

  return (
    <div className={`relative flex flex-col overflow-hidden rounded-2xl border bg-white transition hover:shadow-md ${isTopPick ? (isSmartRank ? "border-spinach-400 shadow-sm" : "border-mango-400 shadow-sm") : "border-spinach-100"}`}>

      {/* Top-pick ribbon */}
      {isTopPick && isSmartRank && (
        <div className="absolute left-0 right-0 top-0 flex items-center justify-center gap-1 bg-spinach-600 py-0.5 text-[10px] font-bold text-white">
          <Zap size={10} fill="white" />Smart Pick · {ranked.score}/100
        </div>
      )}
      {isTopPick && !isSmartRank && (
        <div className="absolute left-0 right-0 top-0 flex items-center justify-center gap-1 bg-mango-500 py-0.5 text-[10px] font-bold text-white">
          <Zap size={10} fill="white" />Top pick · {ranked.score}/100
        </div>
      )}

      {/* Out of stock overlay */}
      {p.inStock === false && (
        <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-white/70">
          <span className="rounded-full bg-ink/80 px-3 py-1 text-xs font-bold text-white">Out of Stock</span>
        </div>
      )}

      {/* Product image */}
      <div className={`relative overflow-hidden bg-spinach-50 ${isTopPick ? "pt-5" : ""}`}>
        <img
          src={p.imageUrl}
          alt={p.name}
          loading="lazy"
          className="h-36 w-full object-cover"
          onError={(e) => {
            const fallback = CATEGORY_FALLBACK_IMAGES[p.category];
            const img = e.target as HTMLImageElement;
            if (img.src !== fallback) img.src = fallback;
          }}
        />
        {(p.discountPercent ?? 0) > 0 && (
          <span className="absolute right-2 top-2 rounded-full bg-berry-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
            {p.discountPercent}% OFF
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3">
        {/* Brand + name + meta */}
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-spinach-500">{p.brand}</p>
          <p className="line-clamp-2 text-sm font-semibold leading-tight text-ink">{p.name}</p>
          <div className="mt-0.5 flex items-center gap-2">
            <span className="text-[11px] text-ink/50">{p.quantity}</span>
            {p.rating && <span className="text-[11px] text-mango-600">★ {p.rating}</span>}
            {p.deliveryMinutes && <span className="text-[11px] text-ink/40">{p.deliveryMinutes} min</span>}
          </div>
        </div>

        {/* Nutrition badges */}
        <div className="flex gap-1.5">
          <NutriBadge label="Protein" value={p.proteinPer100g} unit="g" color="green" />
          <NutriBadge label="Kcal" value={p.caloriesPer100g} unit="" color="amber" />
          <NutriBadge label="Sugar" value={p.sugarPer100g} unit="g" color={p.sugarPer100g <= 5 ? "green" : "red"} />
        </div>

        {(ranked?.reason || explanation) && (
          <p className="rounded-lg bg-mango-50 px-2 py-1.5 text-[10px] leading-snug text-mango-700">
            💡 {ranked?.reason ?? explanation}
          </p>
        )}

        {/* Price + Add button */}
        <div className="mt-auto flex items-center justify-between pt-1">
          <div>
            <span className="text-base font-bold text-ink">₹{p.price}</span>
            {(p.discountPercent ?? 0) > 0 && (
              <span className="ml-1 text-[11px] text-ink/40 line-through">
                ₹{Math.round(p.price / (1 - (p.discountPercent ?? 0) / 100))}
              </span>
            )}
          </div>
          <button
            onClick={handleAdd}
            disabled={p.inStock === false}
            className={`flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              p.inStock === false
                ? "cursor-not-allowed bg-spinach-100 text-ink/30"
                : added
                ? "bg-spinach-500 text-white"
                : "bg-spinach-600 text-white hover:bg-spinach-700 active:scale-95"
            }`}
          >
            {added ? "Added ✓" : <><Plus size={13} strokeWidth={2.5} />Add</>}
          </button>
        </div>
      </div>
    </div>
  );
}
