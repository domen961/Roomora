/* eslint-disable @typescript-eslint/no-explicit-any */

// Adds a product to a shop from the page a visitor is looking at.
//
// The page arrives from the visitor's browser, because large shops block our server. That makes
// it untrusted: anyone can send anything. So a product is only added for the shop's own website,
// our own copy of the page wins whenever the shop lets us open it, existing products are never
// changed, and there are limits per day and per page.

import { readPage, readProduct, type ExtractedProductData } from "../src/lib/productReader.js";
import { autoProductId, normalizePageUrl } from "../src/lib/autoProductId.js";
import { askClaudeForJson } from "./_claude.js";

const MAX_PER_DAY      = 200;   // new pages per shop
const MAX_ATTEMPTS     = 5;     // per page and day
const MAX_HTML         = 1_500_000;
const MAX_PHOTO_BYTES  = 3_500_000;   // Claude accepts 5 MB after base64
const DAY_MS           = 24 * 60 * 60 * 1000;
const USER_AGENT       = "Mozilla/5.0 (compatible; Furora product import)";

type Photo = { mimeType: string; bytes: Buffer };
type Reply = { status: number; body: Record<string, unknown> };
const fail = (status: number, error: string): Reply => ({ status, body: { error } });

const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** Addresses that can't be a public website. */
const isPrivateHost = (host: string) =>
  !host.includes(".") || host.includes(":") || /^[\d.]+$/.test(host) || /(^|\.)(localhost|local|internal|test)$/i.test(host);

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

const isUsablePhoto = (type: string) => /^image\/(jpeg|png|webp)$/.test(type);

async function fetchPhoto(url: string, pageUrl: string): Promise<Photo | null> {
  try {
    if (isPrivateHost(new URL(url).hostname)) return null;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(8_000),
      headers: { "User-Agent": USER_AGENT, Accept: "image/webp,image/jpeg,image/png", Referer: pageUrl },
    });
    const mimeType = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!res.ok || !isUsablePhoto(mimeType) || Number(res.headers.get("content-length")) > MAX_PHOTO_BYTES) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    return bytes.length > 5_000 && bytes.length <= MAX_PHOTO_BYTES ? { mimeType, bytes } : null;
  } catch {
    return null;
  }
}

const showPhotos = (photos: Photo[]) => photos.flatMap((p, i) => [
  { type: "text", text: `Photo ${i + 1}:` },
  { type: "image", source: { type: "base64", media_type: p.mimeType, data: p.bytes.toString("base64") } },
]);

/** Looks at two photos on their own; among five, a different colour is sometimes overlooked. */
async function sameItem(a: Photo, b: Photo): Promise<boolean> {
  const text = await askClaudeForJson([
    ...showPhotos([a, b]),
    { type: "text", text:
      `Both photos show the same model of furniture, usually from different angles. Is it also the same colour, with the same parts?
Return {"colour_1": "colour of the upholstery or top, and of the legs or base", "colour_2": "the same for photo 2", "same_colour": true or false, "armrests_1": true or false, "armrests_2": true or false}
Slightly different lighting is still the same colour.` },
  ]);
  const answer = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? "{}");
  return answer.same_colour === true && answer.armrests_1 === answer.armrests_2;
}

/** The best photo for placing the product in a room, and a second one of exactly the same item if there is one. */
async function pickPhotos(photos: Photo[], name: string, description: string): Promise<Photo[]> {
  if (photos.length < 2) return photos;
  try {
    const text = await askClaudeForJson([
      ...showPhotos(photos),
      { type: "text", text:
        `These photos are from the shop page of "${name}" (${description}), in page order. Pages also contain photos of other colours, other versions and completely different products. The first photo is nearly always the product itself. First describe every photo, then choose.
Return {
  "photos": [{"photo": number, "colour": "exact colour of each main part", "version": "what tells versions apart: armrests or none, shape of the headboard, legs and base, number of seats", "opened": true if anything is extended, lifted, reclined or folded out, "this_product": false if the material or design doesn't fit the name, the description and the first photo, "whole": true if the entire product is in view, "clear": true if nothing stands in front of it}],
  "best": number of the photo that best shows the product the name describes,
  "same_item": [numbers of the other photos where colour AND version are identical to the best photo]
}
Best: the whole product, seen from the front or slightly from the side, not covered, preferably on a plain background instead of in a furnished room. The furniture must look the way it normally stands in a room: tables not extended, footrests in, sofa beds folded up, bed storage shut. An opened one is still better than another product. Never a close-up, material sample, drawing or size chart.
same_item: compare your own descriptions. A different colour, or armrests in one photo and none in the other, is not the same item. When unsure leave it out.` },
    ]);
    const answer = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? "{}");
    const usable = (n: number) => !!answer.photos?.find((p: any) => p.photo === n && p.whole !== false && p.this_product !== false);
    // One right photo beats two that disagree, so the second is only used when it's the same item.
    const second = (answer.same_item ?? []).find((n: number) => n !== answer.best && usable(n) && !answer.photos.some((p: any) => p.photo === n && p.opened === true));
    const best = photos[(usable(answer.best) ? answer.best : 1) - 1], other = photos[second - 1];
    if (best) return other && await sameItem(best, other).catch(() => false) ? [best, other] : [best];
  } catch (err) {
    console.error("auto-product: photo choice failed, using the first photo", err);
  }
  return photos.slice(0, 1);
}

/** Saves the photos, which is what makes a product visible to visitors and to the shop. */
async function finish(shopId: string, id: string, name: string, description: string, photos: Photo[]) {
  const picked = await pickPhotos(photos, name, description);
  const base = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const urls = await Promise.all(picked.map(async (p, i) => {
    // Same places as photos saved from the admin, so editing and deleting work the same.
    const path = `/product-images/${shopId}/${id}/${["perspective", "front"][i]}.jpg`;
    await db(`/storage/v1/object${path}`, {
      method: "POST", headers: { "Content-Type": p.mimeType, "x-upsert": "true" }, body: new Uint8Array(p.bytes),
    });
    return `${base}/storage/v1/object/public${path}?v=${Date.now()}`;
  }));
  await db(`/rest/v1/products?merchant_id=eq.${enc(shopId)}&id=eq.${id}&image_0=is.null`, {
    method: "PATCH", body: JSON.stringify({ image_0: urls[0], image_1: urls[1] ?? urls[0] }),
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
  const [known] = await (await db(`/rest/v1/products?merchant_id=eq.${enc(shopId)}&id=eq.${id}&select=name,description,image_0,source_read_at,source_attempts`)).json() as any[];
  if (known?.image_0) return { status: 200, body: { productId: id } };   // never changed from here
  const today = !!known && Date.now() - Date.parse(known.source_read_at) < DAY_MS;

  if (Array.isArray(input.photos)) {
    if (!today || !known.name) return fail(409, "read_page_first");
    const photos = input.photos.slice(0, 4).map((p: unknown): Photo | null => {
      const m = String(p).match(/^data:([\w/]+);base64,([A-Za-z0-9+/=]+)$/);
      return m && isUsablePhoto(m[1]) ? { mimeType: m[1], bytes: Buffer.from(m[2], "base64") } : null;
    }).filter((p: Photo | null): p is Photo => !!p && p.bytes.length <= MAX_PHOTO_BYTES);
    if (!photos.length) return fail(422, "no_photos");
    await finish(shopId, id, known.name, known.description, photos);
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
  if (!data.name || !data.category || !data.imageUrls.length) return fail(422, "not_a_product");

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

  const photos = (await Promise.all(data.imageUrls.map((u) => fetchPhoto(u, url)))).filter((p): p is Photo => !!p);
  if (!photos.length) return { status: 200, body: { productId: id, photos: data.imageUrls.slice(0, 4) } };
  await finish(shopId, id, data.name, data.description, photos);
  return { status: 200, body: { productId: id } };
}
