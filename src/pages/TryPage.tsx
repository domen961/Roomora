import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import RoomStep from "@/components/steps/RoomStep";
import ResultStep from "@/components/steps/ResultStep";
import { getProduct } from "@/lib/db";
import { getAutoProduct } from "@/lib/autoProduct";
import { t } from "@/lib/i18n";
import type { Product } from "@/lib/products";

type Phase = "loading" | "preparing" | "room" | "result" | "error";

export default function TryPage() {
  const { shopId, productId } = useParams<{ shopId: string; productId: string }>();
  // /try/:shopId/auto?page=… is a button without a product ID: the product is the page it's on.
  const [params]  = useSearchParams();
  const pageUrl   = productId === "auto" ? params.get("page") : null;
  const openAfter = params.has("open");   // phones: the shop page then opens the product full-screen

  const [phase,         setPhase]         = useState<Phase>("loading");
  const [product,       setProduct]       = useState<{ id: string; images: string[]; description: string; name: string; category: string | null; length_cm: number | null; width_cm: number | null; height_cm: number | null } | null>(null);
  const [result,        setResult]        = useState<string | null>(null);
  const [error,         setError]         = useState("");
  const [lastRoomPhoto, setLastRoomPhoto] = useState<string>("");
  const [regenerating,  setRegenerating]  = useState(false);
  const [regenCount,    setRegenCount]    = useState(0);   // regenerations of the current photo (1st is free)

  // Auto-resize the embed iframe by reporting content height to parent window
  useEffect(() => {
    if (window.parent === window) return;
    const send = () =>
      window.parent.postMessage(
        { type: "vistoom:resize", height: document.documentElement.scrollHeight },
        "*",
      );
    const ro = new ResizeObserver(send);
    ro.observe(document.documentElement);
    send();
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!shopId || !productId) { setError(t("productUnavailable")); setPhase("error"); return; }

    let stale = false;
    const load: Promise<Product | null> = pageUrl
      ? getAutoProduct(shopId, pageUrl, () => { if (!stale) setPhase("preparing"); })
      : getProduct(shopId, productId);
    load
      .then((found) => {
        if (stale) return;
        if (!found) throw new Error(`Product "${productId}" not found in shop ${shopId}`);
        if (openAfter && window.parent !== window) {
          window.parent.postMessage({ type: "vistoom:open", productId: found.id }, "*");
          return;
        }
        setProduct({ id: found.id, images: found.images, description: found.description, name: found.name, category: found.category, length_cm: found.length_cm, width_cm: found.width_cm, height_cm: found.height_cm });
        setPhase("room");
      })
      .catch((err: Error) => {
        if (stale) return;
        console.error("[Vistoom]", err);   // for the shop; visitors get a plain sentence
        setError(t("productUnavailable"));
        setPhase("error");
      });
    return () => { stale = true; };
  }, [shopId, productId, pageUrl, openAfter]);

  const handleClose = () => {
    // Send close message to the embed parent page
    if (window.parent !== window) {
      window.parent.postMessage("vistoom:close", "*");
    } else {
      window.history.back();
    }
  };

  if (phase === "loading") {
    return (
      <div className="h-64 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (phase === "preparing") {
    return (
      <div className="h-64 flex flex-col items-center justify-center gap-4 px-6 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="font-serif text-xl text-primary">{t("preparingProduct")}</p>
        <p className="text-sm text-muted-foreground max-w-xs">{t("preparingHint")}</p>
        <button onClick={handleClose} className="text-xs text-muted-foreground underline">{t("close")}</button>
      </div>
    );
  }

  if (phase === "error") {
    return (
      <div className="h-64 flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="font-serif text-xl text-primary">{t("oops")}</p>
        <p className="text-sm text-muted-foreground max-w-xs">{error}</p>
        <button onClick={handleClose} className="text-xs text-muted-foreground underline">{t("close")}</button>
      </div>
    );
  }

  if (phase === "result" && result && product) {
    return (
      <ResultStep
        result={result}
        productName={product.name}
        category={product.category}
        merchantId={shopId!}
        freeRegenAvailable={regenCount === 0}
        onReset={() => { setResult(null); setLastRoomPhoto(""); setRegenerating(false); setRegenCount(0); setPhase("room"); }}
        onRegenerate={lastRoomPhoto ? () => { setResult(null); setRegenerating(true); setRegenCount((c) => c + 1); setPhase("room"); } : undefined}
      />
    );
  }

  if (phase === "room" && product) {
    return (
      <RoomStep
        product={product}
        merchantId={shopId!}
        onPhotoReady={(photo) => setLastRoomPhoto(photo)}
        autoProcessPhoto={regenerating ? lastRoomPhoto : undefined}
        skipQuota={regenerating && regenCount === 1}   // 1st regeneration is free
        onResult={(r) => { setRegenerating(false); setResult(r); setPhase("result"); }}
        onBack={handleClose}
      />
    );
  }

  return null;
}
