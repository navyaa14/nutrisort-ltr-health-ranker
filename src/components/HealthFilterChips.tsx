import { HEALTH_FILTER_OPTIONS } from "../lib/constants";
import type { HealthFilter } from "../types/product";

interface HealthFilterChipsProps {
  activeFilters: HealthFilter[];
  onToggle: (filter: HealthFilter) => void;
}

export function HealthFilterChips({ activeFilters, onToggle }: HealthFilterChipsProps) {
  return (
    <div className="px-4 pb-4 sm:px-6">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink/40">Health goals</p>
      <div className="flex flex-wrap gap-1.5">
        {HEALTH_FILTER_OPTIONS.map((opt) => {
          const active = activeFilters.includes(opt.value);
          return (
            <button
              key={opt.value}
              onClick={() => onToggle(opt.value)}
              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                active
                  ? "border-spinach-500 bg-spinach-500 text-white"
                  : "border-spinach-100 bg-white text-ink/60 hover:border-spinach-200"
              }`}
            >
              <span>{opt.emoji}</span>
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
