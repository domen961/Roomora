import { useState, type ReactNode } from "react";
import { MoveHorizontal } from "lucide-react";
import { tr } from "@/lib/i18n";

/** Two pictures of the same room, one over the other. Drag, tap or use the arrow keys. */
export default function BeforeAfter({ before, after }: { before: ReactNode; after: ReactNode }) {
  const [at, setAt] = useState(50);
  return (
    <div className="relative aspect-[4/3] sm:aspect-[3/2] w-full overflow-hidden rounded-lg select-none [&_img]:h-full [&_img]:w-full [&_img]:object-cover">
      <div className="absolute inset-0">{after}</div>
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }}>{before}</div>

      <span className={`absolute left-3 bottom-3 rounded bg-black/70 px-2.5 py-1 text-sm text-white transition-opacity ${at < 16 ? "opacity-0" : ""}`}>{tr("Before", "Przed")}</span>
      <span className={`absolute right-3 bottom-3 rounded bg-primary px-2.5 py-1 text-sm font-medium text-primary-foreground transition-opacity ${at > 86 ? "opacity-0" : ""}`}>{tr("After", "Po")}</span>

      <input
        type="range" min={0} max={100} value={at}
        onChange={(e) => setAt(Number(e.target.value))}
        aria-label={tr("Compare before and after", "Porównaj przed i po")}
        className="peer absolute inset-0 z-10 h-full w-full cursor-ew-resize opacity-0 [touch-action:pan-y]"
      />
      <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white peer-focus-visible:[&>span]:ring-4 peer-focus-visible:[&>span]:ring-primary" style={{ left: `${at}%` }}>
        <span className="absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-black shadow-lg">
          <MoveHorizontal className="h-5 w-5" />
        </span>
      </div>
    </div>
  );
}
