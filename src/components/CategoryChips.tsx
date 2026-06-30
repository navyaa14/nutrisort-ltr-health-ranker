import { ALL_CATEGORIES, CATEGORY_EMOJI, CATEGORY_LABELS } from "../lib/constants";
import type { ProductCategory } from "../types/product";

interface CategoryChipsProps {
  activeCategory: ProductCategory | null;
  onSelect: (category: ProductCategory | null) => void;
}

export function CategoryChips({ activeCategory, onSelect }: CategoryChipsProps) {
  return (
    <div className="bg-white px-4 py-3 sm:px-6">
      <div className="chip-scroll flex gap-2 overflow-x-auto pb-0.5">
        <button
          onClick={() => onSelect(null)}
          className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition ${
            activeCategory === null
              ? "bg-purple-600 text-white"
              : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}
        >
          All
        </button>
        {ALL_CATEGORIES.map((cat) => (
          <button
            key={cat}
            onClick={() => onSelect(activeCategory === cat ? null : cat)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              activeCategory === cat
                ? "bg-purple-600 text-white"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            <span>{CATEGORY_EMOJI[cat]}</span>
            {CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>
    </div>
  );
}
