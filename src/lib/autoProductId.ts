/**
 * Which product a shop page belongs to. Used by the visitor page and by the server, so both
 * reach the same product from the same address without looking anything up.
 */

const TRACKING = /^(utm_|mc_|pk_|hsa_|_)|^(gclid|gbraid|wbraid|fbclid|msclkid|ttclid|srsltid|yclid|ref|variant)$/i;

/** The page address without tracking parameters and anchors. Null if it isn't a web address. */
export function normalizePageUrl(raw: string): string | null {
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key);
  url.searchParams.sort();
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
  return url.href.length <= 1000 ? url.href : null;
}

export async function autoProductId(shopId: string, pageUrl: string): Promise<string> {
  // www and http variants are the same page.
  const key = `${shopId}|${pageUrl.replace(/^https?:\/\/(www\.)?/, "")}`;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
  return "auto_" + [...hash.slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
