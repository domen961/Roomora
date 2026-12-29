/* eslint-disable @typescript-eslint/no-explicit-any */

// Adds a product to a shop from the page a visitor is looking at.
//
// The page arrives from the visitor's browser, because large shops block our server. That makes
// it untrusted: anyone can send anything. So a product is only added for the shop's own website,
// our own copy of the page wins whenever the shop lets us open it, existing products are never
// changed, and there are limits per day and per page.

import { readPage, readProduct, type ExtractedProductData } from "../src/lib/productReader.js";
import { PHOTO_FILES } from "../src/lib/productPhotos.js";
import { autoProductId, normalizePageUrl } from "../src/lib/autoProductId.js";
import { askClaudeForJson } from "./_claude.js";
import {
  fetchPhoto, isPrivateHost, isUsablePhoto, MAX_PHOTO_BYTES, pickPhotos, USER_AGENT,
  type Photo, type PhotoContext,
} from "./_photos.js";

const MAX_PER_DAY      = 200;   // new pages per shop
const MAX_ATTEMPTS     = 5;     // per page and day
const MAX_HTML         = 1_500_000;
const DAY_MS           = 24 * 60 * 60 * 1000;

type Reply = { status: number; body: Record<string, unknown> };
const fail = (status: number, error: string): Reply => ({ status, body: { error } });

const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, "");

// ── Database ─────────────────────────────────────────────────────────────────

async function db(path: string, init: RequestInit = {}): Promise<Response> {
  const base = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key  = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("Supabase env not set");
  const res = await fetch(base + path, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init.headers as any) },
  });
  if (!res.ok) throw new Error(`Supabase ${res.status} on ${path.split("?")[0]}: ${(await res.text()).slice(0, 300)}`);
  return res;
}
const enc = encodeURIComponent;

/** True if this website may add products to the shop. The first website to ask becomes the shop's. */
async function siteAllowed(shopId: string, pageHost: string, ownHost: string): Promise<boolean | null> {
  const [shop] = await (await db(`/rest/v1/merchants?id=eq.${enc(shopId)}&select=site_domain`)).json() as any[];
  if (!shop) return null;
  const host = bareHost(pageHost);

  // Our own test pages, never on the live app.
  if (host === bareHost(ownHost).split(":")[0]) return process.env.VERCEL_ENV !== "production";

  let domain = shop.site_domain ? bareHost(shop.site_domain) : "";
  if (!domain) {
    if (isPrivateHost(host)) return false;
    // "is.null" keeps two first visitors from overwriting each other.
    const saved = await (await db(`/rest/v1/merchants?id=eq.${enc(shopId)}&site_domain=is.null`, {
      method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ site_domain: host }),
    })).json() as any[];
    domain = saved.length ? host : bareHost(
      (await (await db(`/rest/v1/merchants?id=eq.${enc(shopId)}&select=site_domain`)).json() as any[])[0]?.site_domain ?? "");
  }
  return !!domain && (host === domain || host.endsWith("." + domain));
}

// ── Page and photos ──────────────────────────────────────────────────────────

/** Our own copy of the page: the HTML, "gone" if the shop has no such page, or null if we can't open it. */
async function fetchPage(url: string): Promise<string | "gone" | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(6_000),
      headers: { "User-Agent": USER_AGENT, Accept: "text/html", "Accept-Language": "pl,en;q=0.8" },
    });
    if (res.status === 404 || res.status === 410) return "gone";
    // Sent somewhere else (another country's shop, the home page): not this product's page.
    if (!res.ok || normalizePageUrl(res.url)?.replace(/^https?:\/\/(www\.)?/, "") !== url.replace(/^https?:\/\/(www\.)?/, "")) return null;
    return (await res.text()).slice(0, 3_000_000);
  } catch {
    return null;
  }
}

/** Saves the photos, which is what makes a product visible to visitors and to the shop. */
async function finish(shopId: string, id: string, product: PhotoContext, photos: Photo[]) {
  const picked = (await pickPhotos(photos, product)).map((i) => photos[i]);
  const base = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const urls = await Promise.all(picked.map(async (p, i) => {
    const path = `/product-images/${shopId}/${id}/${PHOTO_FILES[i]}.jpg`;
    await db(`/storage/v1/object${path}`, {
      method: "POST", headers: { "Content-Type": p.mimeType, "x-upsert": "true" }, body: new Uint8Array(p.bytes),
    });
    return `${base}/storage/v1/object/public${path}?v=${Date.now()}`;
  }));
  await db(`/rest/v1/products?merchant_id=eq.${enc(shopId)}&id=eq.${id}&image_0=is.null`, {
    method: "PATCH",
    body: JSON.stringify({ image_0: urls[0], image_1: urls[1] ?? null, image_2: urls[2] ?? null, image_3: urls[3] ?? null }),
  });
}

// ── The request ──────────────────────────────────────────────────────────────

/**
 * { shopId, url, html }    reads the page. Answers { productId } when the product is ready, or
 *                          { productId, photos } when the visitor's browser must fetch the photos.
 * { shopId, url, photos }  those photos, as data URLs.
 */
export async function addAutoProduct(input: any, ownHost: string): Promise<Reply> {
  const shopId = String(input?.shopId ?? "");
  const url    = normalizePageUrl(String(input?.url ?? ""));
  if (!/^[0-9a-f-]{36}$/i.test(shopId) || !url) return fail(400, "bad_request");

  const allowed = await siteAllowed(shopId, new URL(url).hostname, ownHost);
  if (allowed === null) return fail(404, "unknown_shop");
  if (!allowed) return fail(403, "wrong_site");

  const id = await autoProductId(shopId, url);
  const [known] = await (await db(`/rest/v1/products?merchant_id=eq.${enc(shopId)}&id=eq.${id}&select=name,description,category,length_cm,width_cm,height_cm,image_0,source_read_at,source_attempts`)).json() as any[];
  if (known?.image_0) return { status: 200, body: { productId: id } };   // never changed from here
  const today = !!known && Date.now() - Date.parse(known.source_read_at) < DAY_MS;

  if (Array.isArray(input.photos)) {
    if (!today || !known.name) return fail(409, "read_page_first");
    const photos = input.photos.slice(0, 4).map((p: unknown): Photo | null => {
      const m = String(p).match(/^data:([\w/]+);base64,([A-Za-z0-9+/=]+)$/);
      return m && isUsablePhoto(m[1]) ? { mimeType: m[1], bytes: Buffer.from(m[2], "base64") } : null;
    }).filter((p: Photo | null): p is Photo => !!p && p.bytes.length <= MAX_PHOTO_BYTES);
    if (!photos.length) return fail(422, "no_photos");
    await finish(shopId, id, known, photos);
    return { status: 200, body: { productId: id } };
  }

  // Limits. The row is written before the page is read, so failed attempts count too.
  if (today && known.source_attempts >= MAX_ATTEMPTS) return fail(429, "too_many_attempts");
  if (!today) {
    const since = new Date(Date.now() - DAY_MS).toISOString();
    const count = await db(`/rest/v1/products?merchant_id=eq.${enc(shopId)}&source_read_at=gte.${enc(since)}&select=id&limit=1`,
      { headers: { Prefer: "count=exact" } });
    if (Number(count.headers.get("content-range")?.split("/")[1]) >= MAX_PER_DAY) return fail(429, "daily_limit");
  }
  const attempt = {
    source_read_at:  today ? known.source_read_at : new Date().toISOString(),
    source_attempts: today ? known.source_attempts + 1 : 1,
  };
  if (known) {
    await db(`/rest/v1/products?merchant_id=eq.${enc(shopId)}&id=eq.${id}`, { method: "PATCH", body: JSON.stringify(attempt) });
  } else {
    // Two visitors can arrive at once; the second one's row is ignored.
    await db("/rest/v1/products", {
      method: "POST", headers: { Prefer: "resolution=ignore-duplicates" },
      body: JSON.stringify({ id, merchant_id: shopId, name: "", description: "", source_url: url, ...attempt }),
    });
  }

  const own = await fetchPage(url);
  if (own === "gone") return fail(422, "not_a_product");
  // Shops that build their pages in the browser give our server a page without a title.
  const trusted = !!own && /<h1[\s>]/i.test(own);
  const html = trusted ? own : String(input.html ?? "").slice(0, MAX_HTML);
  if (!html) return fail(422, "not_a_product");

  let data: ExtractedProductData;
  try {
    data = await readProduct(readPage(html, url), askClaudeForJson);
  } catch (err) {
    // Claude is down or out of credit. That isn't the page's fault, so it doesn't use up an attempt.
    await db(`/rest/v1/products?merchant_id=eq.${enc(shopId)}&id=eq.${id}`, {
      method: "PATCH", body: JSON.stringify({ source_attempts: attempt.source_attempts - 1 }),
    });
    throw err;
  }
  if (!data.furniture || !data.name || !data.category || !data.imageUrls.length) return fail(422, "not_a_product");

  const checks = [
    ...(trusted ? [] : ["Your website doesn't let our server open this page, so these details came from a visitor's browser. Please confirm they are right."]),
    ...(data.withdrawn ? ["The shop page says this product is no longer sold."] : []),
    ...data.checks,
  ];
  await db(`/rest/v1/products?merchant_id=eq.${enc(shopId)}&id=eq.${id}&image_0=is.null`, {
    method: "PATCH",
    body: JSON.stringify({
      name: data.name.slice(0, 200), description: (data.description || data.name).slice(0, 1000), category: data.category,
      length_cm: data.length_cm, width_cm: data.width_cm, height_cm: data.height_cm, source_checks: checks,
    }),
  });

  const loaded = await Promise.all(data.imageUrls.map((u) => fetchPhoto(u, url)));
  const found  = data.imageUrls.flatMap((u, i) => loaded[i] ? [{ url: u, photo: loaded[i] }] : []);
  if (!found.length) return { status: 200, body: { productId: id, photos: data.imageUrls.slice(0, 4) } };
  await finish(shopId, id, { ...data, photoUrls: found.map((f) => f.url) }, found.map((f) => f.photo));
  return { status: 200, body: { productId: id } };
}
