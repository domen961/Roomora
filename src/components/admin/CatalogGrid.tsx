import { useState } from "react";
import { Trash2, Copy, Check, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Product } from "@/lib/products";
import { tr } from "@/lib/i18n";

interface Props {
  products: Product[];
  onDelete: (id: string) => void;
  onEdit:   (product: Product) => void;
}

export default function CatalogGrid({ products, onDelete, onEdit }: Props) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyId = (id: string) => {
    navigator.clipboard.writeText(`<button data-vistoom-product="${id}">See in your room</button>`);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  if (products.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border p-12 text-center">
        <p className="text-sm text-muted-foreground">{tr("No products yet. Add your first product above.", "Nie masz jeszcze produktów. Dodaj pierwszy przyciskiem powyżej.")}</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {products.map((product) => {
        const isOwned = !product.id.startsWith("sharon_");
        return (
          <div
            key={product.id}
            className="rounded-lg border border-border bg-card overflow-hidden flex flex-col"
          >
            {/* Thumbnail — click to edit */}
            <button
              onClick={() => isOwned ? onEdit(product) : undefined}
              disabled={!isOwned}
              className={cn(
                "aspect-[4/3] bg-secondary flex items-center justify-center overflow-hidden relative group",
                isOwned && "cursor-pointer"
              )}
            >
              {product.images[0] ? (
                <img
                  src={product.images[0]}
                  alt={product.name}
                  className="w-full h-full object-cover"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                />
              ) : (
                <span className="text-xs text-muted-foreground px-2 text-center">{product.name}</span>
              )}
              {!!product.checks?.length && (
                <span className="absolute top-1.5 left-1.5 z-10 rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold text-black">
                  {tr("Please check", "Do sprawdzenia")}
                </span>
              )}
              {isOwned && (
                <div className="absolute inset-0 bg-amber-500/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <div className="bg-amber-500 rounded-full p-2 shadow-lg">
                    <Pencil className="h-4 w-4 text-black" />
                  </div>
                </div>
              )}
            </button>

            {/* Card footer */}
            <div className="p-2.5 flex flex-col gap-2 flex-1">
              <p className="text-xs font-medium leading-tight">{product.name}</p>
              <div className="flex gap-1.5 mt-auto">
                <button
                  onClick={() => copyId(product.id)}
                  title={tr("Copy embed snippet", "Skopiuj kod przycisku")}
                  className={cn(
                    "flex-1 flex items-center justify-center gap-1 rounded text-xs px-2 py-1 transition-colors border",
                    copiedId === product.id
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border hover:border-primary/40 text-muted-foreground hover:text-foreground"
                  )}
                >
                  {copiedId === product.id
                    ? <><Check className="h-3 w-3" />{tr("Copied", "Skopiowano")}</>
                    : <><Copy className="h-3 w-3" />ID</>
                  }
                </button>

                {isOwned && (
                  <button
                    onClick={() => onDelete(product.id)}
                    title={tr("Delete product", "Usuń produkt")}
                    className="flex items-center justify-center rounded border border-border hover:border-destructive/50 hover:text-destructive px-2 py-1 text-muted-foreground transition-colors"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
