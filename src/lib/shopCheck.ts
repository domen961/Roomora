/** Checks one product page for a shop that is setting Vistoom up, and adds that product. */

import { getProduct } from "@/lib/db";
import { normalizePageUrl } from "@/lib/autoProductId";
import { sendAutoProduct } from "@/lib/autoProduct";
import type { Product } from "@/lib/products";

export interface ShopCheck {
  script:   "found" | "missing" | "other" | "unknown";   // unknown: we couldn't open the page
  product?: Product;
  problem?: string;   // the server's reason, or "blocked"
}

/** Is our script in this page, and does it carry this shop's ID? Exported for tests. */
export function findScript(html: string, shopId: string): "found" | "missing" | "other" {
  const tags = (html.match(/<script\b[^>]*>/gi) ?? []).filter((tag) => /\/embed\.js/i.test(tag) && /data-shop/i.test(tag));
  if (!tags.length) return "missing";
  return tags.some((tag) => tag.toLowerCase().includes(shopId.toLowerCase())) ? "found" : "other";
}

export async function checkShopPage(shopId: string, rawLink: string): Promise<ShopCheck> {
  const url = normalizePageUrl(/^https?:\/\//i.test(rawLink) ? rawLink : `https://${rawLink}`);
  if (!url) return { script: "unknown", problem: "bad_request" };

  const html = await fetch(`/api/scrape?url=${encodeURIComponent(url)}`)
    .then((r) => (r.ok ? r.json() : null)).then((a) => (typeof a?.html === "string" ? a.html as string : null)).catch(() => null);
  if (!html) return { script: "unknown", problem: "blocked" };

  const script = findScript(html, shopId);
  try {
    const reply   = await sendAutoProduct({ shopId, url, html: html.slice(0, 1_500_000) });
    const product = reply.photos ? null : await getProduct(shopId, reply.productId);
    return product ? { script, product } : { script, problem: "blocked" };   // the photos need a visitor's browser
  } catch (err) {
    return { script, problem: (err as { reason?: string }).reason ?? "failed" };
  }
}
