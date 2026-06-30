import { Leaf } from "lucide-react";
import { ProductCard } from "./ProductCard";
import type { Product, RankedProduct } from "../types/product";

interface ProductGridProps {
  products: Product[];
  ranked?: RankedProduct[];
  explanationsById?: Record<string, string>;
  isSmartRank?: boolean;
}

export function ProductGrid({ products, ranked, explanationsById, isSmartRank }: ProductGridProps) {
  if (products.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
        <Leaf size={40} className="text-spinach-300" />
        <p className="text-sm font-semibold text-ink/50">No products match your filters</p>
        <p className="text-xs text-ink/30">Try a different search or remove some filters</p>
      </div>
    );
  }
  const rankedById = ranked ? Object.fromEntries(ranked.map((r) => [r.product.id, r])) : undefined;
  return (
    <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 sm:p-6 lg:grid-cols-4">
      {products.map((p) => (
        <ProductCard
          key={p.id}
          product={p}
          ranked={rankedById?.[p.id]}
          explanation={explanationsById?.[p.id]}
          isSmartRank={isSmartRank}
        />
      ))}
    </div>
  );
}
