/**
 * Gets a product ready from the shop page the visitor is on. This page runs in a frame that
 * public/embed.js opened, so the shop page is one message away: it hands over its contents, and
 * its photos if our server isn't allowed to download them.
 */

import { getProduct } from "@/lib/db";
import { autoProductId, normalizePageUrl } from "@/lib/autoProductId";
import type { Product } from "@/lib/products";

const bareHost = (url: string) => new URL(url).host.replace(/^www\./, "");

/** Asks the shop page for something and waits for its answer. */
function askShopPage(request: { type: string; urls?: string[] }, answerType: string, pageUrl: string, timeoutMs: number) {
  return new Promise<{ html?: string; photos?: string[] }>((resolve, reject) => {
    const stop = () => { clearTimeout(timer); window.removeEventListener("message", onMessage); };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window.parent || e.data?.type !== answerType) return;
      stop();
      // The browser vouches for e.origin, so one website can't hand in a page of another.
      if (bareHost(e.origin) === bareHost(pageUrl)) resolve(e.data);
      else reject(new Error("The page belongs to another website"));
    };
    const timer = setTimeout(() => { stop(); reject(new Error("The shop page didn't answer")); }, timeoutMs);
    window.addEventListener("message", onMessage);
    window.parent.postMessage(request, "*");
  });
}

export async function sendAutoProduct(body: object): Promise<{ productId: string; photos?: string[] }> {
  const res = await fetch("/api/claude-text", {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body:    JSON.stringify({ auto: body }),
  });
  const reply = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`Automatic product: ${reply.error ?? res.status}`), { reason: reply.error as string | undefined });
  return reply;
}

export async function getAutoProduct(shopId: string, rawUrl: string, onPreparing: () => void): Promise<Product> {
  const url = normalizePageUrl(rawUrl);
  if (!url) throw new Error("Not a page address");

  const known = await getProduct(shopId, await autoProductId(shopId, url));
  if (known) return known;
  if (window.parent === window) throw new Error("A new product can only be read from its shop page");

  onPreparing();
  const { html } = await askShopPage({ type: "vistoom:need-page" }, "vistoom:page", url, 10_000);
  let reply = await sendAutoProduct({ shopId, url, html });
  if (reply.photos) {
    const { photos } = await askShopPage({ type: "vistoom:need-photos", urls: reply.photos }, "vistoom:photos", url, 20_000);
    reply = await sendAutoProduct({ shopId, url, photos });
  }
  const product = await getProduct(shopId, reply.productId);
  if (!product) throw new Error("The product was read but can't be found");
  return product;
}
