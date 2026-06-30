import { Clock, MapPin, ChevronDown } from "lucide-react";

export function DeliveryHeader() {
  return (
    <div className="flex items-center justify-between px-4 py-3 sm:px-6"
      style={{ background: "linear-gradient(135deg, #5b21b6 0%, #7c3aed 100%)" }}>
      {/* Left: logo + location */}
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/20">
          <span className="text-sm">🛒</span>
        </div>
        <div>
          <div className="flex items-center gap-1">
            <span className="text-sm font-extrabold text-white tracking-tight">NUTRISORT</span>
            <span className="rounded bg-yellow-400 px-1 py-0.5 text-[9px] font-black text-yellow-900 leading-none">AI</span>
          </div>
          <button className="flex items-center gap-0.5 text-[11px] text-purple-200 hover:text-white transition">
            <MapPin size={10} />
            <span className="font-medium">Connaught Place, Delhi</span>
            <ChevronDown size={10} />
          </button>
        </div>
      </div>

      {/* Right: delivery time */}
      <div className="flex items-center gap-1.5 rounded-full bg-yellow-400 px-3 py-1.5">
        <Clock size={12} className="text-yellow-900" />
        <span className="text-[11px] font-bold text-yellow-900">11 min</span>
      </div>
    </div>
  );
}
