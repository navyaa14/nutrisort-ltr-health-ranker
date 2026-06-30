import { useEffect, useMemo, useState } from "react";
import { Sparkles, X, ArrowRight } from "lucide-react";
import type { HealthGoal, Product } from "../types/product";
import { HEALTH_GOAL_OPTIONS } from "../lib/constants";
import { smartRank } from "../lib/ranking";
import { ProductCard } from "./ProductCard";

interface NutriSortModalProps {
  open: boolean;
  onClose: () => void;
  products: Product[];
  initialGoal: HealthGoal;
  onApply: (goal: HealthGoal) => void;
}

const GOAL_BLURB: Record<HealthGoal, string> = {
  muscle_gain:    "We'll prioritise high-protein picks with the best protein-to-calorie ratio.",
  weight_loss:    "We'll surface low-calorie, low-sugar options that keep you full.",
  low_sugar:      "Ranked hard on sugar content first — great for diabetic-friendly shopping.",
  balanced_snack: "A well-rounded mix of protein, fibre and moderate sugar.",
  budget_protein:    "Best protein-per-rupee picks — gains that don't cost a fortune.",
  diabetic_friendly: "Low-sugar, low-carb picks ranked by the health ranker for blood sugar management.",
};

export function NutriSortModal({ open, onClose, products, initialGoal, onApply }: NutriSortModalProps) {
  const [goal, setGoal] = useState<HealthGoal>(initialGoal);

  useEffect(() => {
    if (open) setGoal(initialGoal);
  }, [open, initialGoal]);

  const topPicks = useMemo(() => {
    if (!open) return [];
    return smartRank(products, "", goal).slice(0, 3);
  }, [open, products, goal]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="animate-pop-in flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-pop sm:max-w-xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Purple gradient header */}
        <div className="relative shrink-0 px-5 py-6 sm:px-7 sm:py-8"
          style={{ background: "linear-gradient(135deg, #5b21b6 0%, #7c3aed 50%, #a855f7 100%)" }}>
          <button
            onClick={onClose}
            aria-label="Close"
            className="absolute right-4 top-4 rounded-full bg-white/20 p-1.5 text-white transition hover:bg-white/30"
          >
            <X size={16} />
          </button>

          <div className="flex items-center gap-2 text-purple-200 mb-2">
            <Sparkles size={15} />
            <span className="text-[11px] font-bold uppercase tracking-widest">Welcome to NutriSort</span>
          </div>

          <h2 className="text-2xl font-extrabold text-white leading-tight sm:text-3xl">
            A quick &amp; <span className="text-yellow-300">healthy</span> way<br />
            to shop groceries.
          </h2>
          <p className="mt-2 text-sm text-purple-100">
            Pick your goal — every product is instantly re-ranked using nutrition + ML signals.
          </p>
          <p className="mt-0.5 text-xs text-purple-200/80">
            No hardcoded lists. Each goal works with every sort option.
          </p>
        </div>

        {/* Goal buttons */}
        <div className="shrink-0 bg-white px-5 py-4 sm:px-7">
          <div className="flex gap-2 overflow-x-auto pb-1 chip-scroll">
            {HEALTH_GOAL_OPTIONS.map((opt) => {
              const active = goal === opt.value;
              return (
                <button
                  key={opt.value}
                  onClick={() => setGoal(opt.value)}
                  className={`shrink-0 rounded-2xl border-2 px-4 py-2.5 text-sm font-bold transition ${
                    active
                      ? "border-purple-600 bg-purple-600 text-white shadow-md"
                      : "border-gray-200 bg-gray-50 text-gray-700 hover:border-purple-300"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-gray-500 leading-snug">{GOAL_BLURB[goal]}</p>
        </div>

        {/* Live top picks */}
        <div className="min-h-0 flex-1 overflow-y-auto bg-gray-50 px-5 py-4 sm:px-7">
          <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-gray-400">
            <Sparkles size={11} className="text-yellow-500" />
            Top picks for this goal · Live ML ranking
          </p>
          <div className="grid grid-cols-3 gap-3">
            {topPicks.map((r) => (
              <ProductCard key={r.product.id} product={r.product} ranked={r} isSmartRank />
            ))}
          </div>
          {topPicks.length === 0 && (
            <p className="py-8 text-center text-sm text-gray-400">No products to rank yet.</p>
          )}
        </div>

        {/* CTA */}
        <div className="shrink-0 bg-white px-5 pb-5 pt-4 sm:px-7">
          <button
            onClick={() => onApply(goal)}
            className="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold text-white shadow-lg transition active:scale-[0.98]"
            style={{ background: "linear-gradient(135deg, #5b21b6 0%, #7c3aed 100%)" }}
          >
            Start Shopping Healthy
            <ArrowRight size={16} />
          </button>
          <button
            onClick={onClose}
            className="mt-2.5 w-full py-2 text-xs font-semibold text-gray-400 hover:text-gray-600 transition"
          >
            Skip for now
          </button>
        </div>
      </div>
    </div>
  );
}
