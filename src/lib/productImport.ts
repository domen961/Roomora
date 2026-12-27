// Product import in the dashboard. The AI part is only for signed-in shops.

import { readPage, readProduct, type ExtractedProductData } from "./productReader";
import { authHeader } from "./session";

async function askServer(body: object): Promise<Response> {
  return fetch("/api/claude-text", {
    method:  "POST",
    headers: { "Content-Type": "application/json", ...await authHeader() },
    body:    JSON.stringify(body),
  });
}

/** Fetches a product page through our server and reads it. */
export async function extractProductData(pageUrl: string): Promise<ExtractedProductData> {
  const res = await fetch(`/api/scrape?url=${encodeURIComponent(pageUrl)}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(err.error ?? `Scrape failed: ${res.status}`);
  }
  const { html } = await res.json() as { html: string };
  return extractProductDataFromHtml(html, pageUrl);
}

/**
 * Picks the main photo and extra angles from the photos found on a page, main photo first.
 * The server looks at the photos themselves. Falls back to the first photo of the page.
 */
export async function chooseProductPhotos(data: ExtractedProductData, pageUrl: string): Promise<string[]> {
  try {
    const res = await askServer({ photos: { ...data, pageUrl } });
    const { chosen } = res.ok ? await res.json() as { chosen?: string[] } : {};
    if (chosen?.length) return chosen;
  } catch (err) {
    console.warn("[Vistoom] photo choice failed:", err);
  }
  return data.imageUrls.slice(0, 1);
}

/**
 * Reads product-page HTML that is already here: after a successful fetch, or when the merchant
 * pasted the page source because the site blocks our server. pageUrl resolves relative photo
 * addresses.
 */
export async function extractProductDataFromHtml(html: string, pageUrl: string): Promise<ExtractedProductData> {
  return readProduct(readPage(html, pageUrl), async (prompt) => {
    const ask = () => askServer({ prompt });

    let res = await ask();
    if ([429, 503, 529].includes(res.status)) {   // busy: try once more
      await new Promise((r) => setTimeout(r, 2000));
      res = await ask();
    }
    if (!res.ok) throw new Error(`Extraction ${res.status}: ${await res.text()}`);
    return (await res.json() as { text?: string } | null)?.text ?? "{}";
  });
}
