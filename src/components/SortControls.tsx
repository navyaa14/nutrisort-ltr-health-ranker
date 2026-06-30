import { HEALTH_GOAL_OPTIONS, SORT_OPTIONS } from "../lib/constants";
import type { HealthGoal, SortOption } from "../types/product";

interface SortControlsProps {
  sort: SortOption;
  onSortChange: (sort: SortOption) => void;
  goal: HealthGoal;
  onGoalChange: (goal: HealthGoal) => void;
  resultCount: number;
  resultLabel?: string;
}

// Only show these sort options — matches screenshot dropdown exactly
const DISPLAY_SORT_OPTIONS = SORT_OPTIONS.filter((o) =>
  ["smart-rank", "protein-high-to-low", "calories-low-to-high", "sugar-low-to-high", "protein-calorie-ratio"].includes(o.value)
);

const SORT_LABELS: Partial<Record<SortOption, string>> = {
  "smart-rank":            "ML Health Ranking",
  "protein-high-to-low":  "Protein (High → Low)",
  "calories-low-to-high": "Calories (Low → High)",
  "sugar-low-to-high":    "Sugar (Low → High)",
  "protein-calorie-ratio":"Protein : Calorie Ratio",
};

export function SortControls({ sort, onSortChange, goal, onGoalChange, resultCount, resultLabel }: SortControlsProps) {
  const isSmartRank = sort === "smart-rank";
  const effectiveSort = DISPLAY_SORT_OPTIONS.some((o) => o.value === sort) ? sort : "smart-rank";

  return (
    <div className="px-4 py-2.5 sm:px-6">
      <div className="flex items-center justify-between gap-2">

        {/* Left: count */}
        <span className="text-sm font-bold text-ink/70">
          {resultCount} <span className="font-normal text-ink/40 text-xs">products</span>
        </span>

        <div className="flex items-center gap-2">
          {/* Goal pill — only when smart-rank active */}
          {isSmartRank && (
            <div className="flex items-center gap-1.5 rounded-full border border-purple-200 bg-purple-50 px-3 py-1.5 animate-badge-pop">
              <span className="text-[11px] font-semibold text-purple-600">GOAL</span>
              <select
                value={goal}
                onChange={(e) => onGoalChange(e.target.value as HealthGoal)}
                className="bg-transparent text-[11px] font-bold text-purple-700 focus:outline-none cursor-pointer"
              >
                {HEALTH_GOAL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          )}

          {/* Sort dropdown */}
          <div className="flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 py-1.5 shadow-sm">
            <span className="text-[11px] font-semibold text-gray-500">SORT</span>
            <select
              value={effectiveSort}
              onChange={(e) => onSortChange(e.target.value as SortOption)}
              className="bg-transparent text-[11px] font-bold text-gray-800 focus:outline-none cursor-pointer max-w-[130px]"
            >
              {DISPLAY_SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {SORT_LABELS[opt.value] ?? opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* ML signal line */}
      {isSmartRank && resultLabel && (
        <p className="mt-1.5 text-[11px] text-ink/40">{resultLabel}</p>
      )}
    </div>
  );
}
