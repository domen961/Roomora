/**
 * Reads a shop's product page: name, category, real size, materials and photos.
 *
 * The page is cleaned first, because shop pages run to 600,000+ characters of menus and scripts
 * with the product itself anywhere in between. Claude then reads the text, and the sizes it
 * returns are checked here: a wrong size makes the furniture look wrong in the customer's room,
 * so anything doubtful ends up in `checks` for the merchant to confirm.
 */

export interface ExtractedProductData {
  name:        string;
  description: string;
  category:    string | null;
  length_cm:   number | null;
  width_cm:    number | null;
  height_cm:   number | null;
  imageUrls:   string[];
  pageText:    string;     // for choosing the photos
  withdrawn:   boolean;    // the shop no longer sells it
  checks:      string[];   // what the merchant should confirm, in plain words
}

/** Most dining tables are 74 to 77 cm high, and shops often leave the height out. */
const DINING_TABLE_HEIGHT_CM = 76;

/** Believable heights per category, to catch a sofa side or a bed length read as a height. */
const HEIGHT_RANGE: Record<string, [number, number]> = {
  table: [25, 115], sofa: [55, 125], chair: [60, 150], bed: [25, 190], wardrobe: [60, 300], other: [10, 300],
};

const MAX_TEXT   = 30_000;
const MAX_IMAGES = 50;

const ENTITIES: Record<string, string> = {
  nbsp: " ", amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", times: "×", ndash: "–", mdash: "—",
  shy: "", oacute: "ó", Oacute: "Ó", hellip: "…", bdquo: "„", rdquo: "”", ldquo: "“", deg: "°", Oslash: "Ø", oslash: "ø",
};

function decodeEntities(s: string): string {
  const fromCode = (n: number) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "");
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => fromCode(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => fromCode(parseInt(n, 10)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n] ?? m)
    .replace(/\u00ad/g, "");
}

const toText = (html: string) =>
  decodeEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

/** Every schema.org Product in the page's JSON-LD blocks. */
function findJsonLdProducts(html: string): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== "object") return;
    const obj = node as Record<string, unknown>;
    if ([obj["@type"]].flat().includes("Product")) { found.push(obj); return; }
    walk(obj["@graph"]);
    walk(obj.mainEntity);
  };
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walk(JSON.parse(m[1])); } catch { /* broken JSON-LD is common; the page text covers it */ }
  }
  return found;
}

/** Photo addresses, best sources first. */
function findImages(html: string, body: string, products: Record<string, unknown>[], pageUrl: string): string[] {
  // Keyed by file, so the same photo in several sizes counts once.
  const byFile = new Map<string, string>();
  const resized = /-\d{2,4}x\d{2,4}(?=\.\w+$)/;   // WordPress copies: photo-600x400.jpg
  const add = (raw: unknown) => {
    if (typeof raw !== "string") return;
    let url: string;
    try { url = new URL(decodeEntities(raw.trim()), pageUrl).href; } catch { return; }
    if (!url.startsWith("http") || /logo|icon|banner|sprite|placeholder|\.svg|\.gif/i.test(url)) return;
    // Thumbnails are too small to use, and are often fabric samples.
    const askedWidth = Number(url.match(/[?&/,](?:width|w)=(\d+)/i)?.[1] ?? url.match(/-(\d{2,4})x\d{2,4}\.\w+$/)?.[1]);
    if (askedWidth < 300) return;
    const path = new URL(url).pathname;
    const file = path.split("/").slice(-2).join("/").replace(resized, "");
    const known = byFile.get(file);
    if (!known || (resized.test(new URL(known).pathname) && !resized.test(path))) byFile.set(file, url);
  };

  for (const p of products)
    for (const img of [p.image].flat())
      add(typeof img === "object" && img ? (img as Record<string, unknown>).url : img);

  for (const m of html.matchAll(/<meta[^>]+>/gi))
    if (/property=["']og:image["']/i.test(m[0])) add(m[0].match(/content=["']([^"']+)/i)?.[1]);

  for (const m of body.matchAll(/data-large_image=["']([^"']+)/gi)) add(m[1]);
  // The last candidate of a srcset is normally the largest. Split on ", " because addresses
  // of image services contain commas themselves.
  for (const m of body.matchAll(/\ssrcset=["']([^"']+)/gi))
    add(m[1].split(/,\s+/).pop()?.trim().split(/\s+/)[0]);
  for (const m of body.matchAll(/\s(?:src|data-src|data-lazy-src|data-original|href)=["']([^"']+\.(?:jpe?g|png|webp)(?:\?[^"']*)?)["']/gi))
    add(m[1]);

  return [...byFile.values()].slice(0, MAX_IMAGES);
}

/** The parts of a page that describe the product. Exported for tests. */
export function readPage(html: string, pageUrl: string) {
  const products = findJsonLdProducts(html);
  const body = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|svg|noscript|nav|footer|header|template)\b[\s\S]*?<\/\1>/gi, " ");

  let text = toText(body);
  const title = toText(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "") ||
                toText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");

  if (text.length > MAX_TEXT) {
    // Keep the start plus the surroundings of every size, in page order.
    const windows = [...text.matchAll(/\d\s*(?:cm|mm)\b|wymiar|dimension/gi)]
      .map((m) => [Math.max(0, m.index - 300), m.index + 300]);
    const kept: string[] = [];
    let end = MAX_TEXT / 2;
    for (const [from, to] of windows) {
      if (to <= end) continue;
      kept.push(text.slice(Math.max(from, end), to));
      end = to;
    }
    text = (text.slice(0, MAX_TEXT / 2) + " … " + kept.join(" … ")).slice(0, MAX_TEXT);
  }

  // Some shops only have the sizes inside scripts.
  if (!/\d\s*(?:cm|mm)\b/i.test(text)) {
    const inScripts = [...html.matchAll(/\d{2,4}(?:[.,]\d)?\s*(?:cm|mm)\b/gi)]
      .slice(0, 10)
      .map((m) => toText(html.slice(Math.max(0, m.index - 150), m.index + 80)));
    if (inScripts.length) text += `\nFound in the page's code:\n${[...new Set(inScripts)].join("\n")}`;
  }

  const structured = products.slice(0, 1).map(({ name, description, category, width, height, depth, additionalProperty }) =>
    JSON.stringify({ name, description, category, width, height, depth, additionalProperty }).slice(0, 4_000)).join("");

  return { title, text, structured, images: findImages(html, body, products, pageUrl) };
}

const buildPrompt = (page: ReturnType<typeof readPage>) =>
  `Read this furniture shop's product page and return JSON:
{
  "name": "full product name, without prices or discounts",
  "description": "one English sentence naming the material of each part and its finish (glossy, matte, velvet, bouclé, lacquered…). No colours, shapes, sizes or marketing. Skip what the page doesn't say.",
  "category": "table | sofa | chair | bed | wardrobe | other",
  "dining_table": true or false,
  "corner_sofa": true or false,
  "length_cm": number or null,
  "width_cm": number or null,
  "height_cm": number or null,
  "conflict": "short English text" or null,
  "other_sizes": ["other sizes of this product that a customer can choose on this page"],
  "withdrawn": true or false,
  "images": [numbers of up to 8 photos]
}

Category: "table" is any table, coffee tables included; "chair" includes armchairs, stools and benches; "sofa" includes corner sofas. dining_table is false for coffee, side and console tables and for desks.

Sizes: the outer size of the assembled product, converted to cm.
- length_cm is the longest horizontal side and width_cm the other one (usually the depth). For chairs and armchairs only, width_cm is side to side (szerokość) and length_cm is front to back (głębokość).
- height_cm is the total height (wysokość, wys.), never the height of the seat, the backrest or the legs. Use null when the page doesn't give it.
- Corner and U-shaped sofas written as A x B x C: these are the sides seen from above, so C is not a height.
- Extendable tables: the CLOSED size without the inserts, e.g. "180/90 + 2x40 cm" is 180 by 90.
- Folding sofas: the size when used as a sofa, never the sleeping area (powierzchnia spania).
- Beds: the outer frame, not the mattress. If only the mattress size is given, return null.
- Round tops (śr., średnica, fi, Ø): the diameter is both length and width.
- Ignore parcel sizes (wymiary paczek) and the sizes of other products.
- If several sizes are sold, use the one in the title, otherwise the smallest. The extended size of a table is not another size. Left and right versions, colours and other shapes are not other sizes either.
- conflict: only when the page gives two different numbers for the same measurement of this product, such as title and description disagreeing. Say which numbers.

withdrawn: true only if the page says this product is no longer sold (e.g. "produkt wycofany").
images: photos of this product, judged by the file names and by the order; earlier ones come from better sources. No other products, no two sizes of the same photo.

Title: ${page.title}
${page.structured ? `Structured data: ${page.structured}\n` : ""}Photos:
${page.images.map((u, i) => `${i + 1}. ${u}`).join("\n") || "none"}

Page text:
${page.text}`;

/** Does the page itself call this number a height, or list it third in "A x B x C"? */
function heightIsBacked(n: number, text: string, allowThird: boolean): boolean {
  const forms = [n, n * 10].map((v) => String(v).replace(".", "[.,]")).join("|");
  const label = "(?:wys\\p{L}*|height|high|h)";
  if (new RegExp(`(?<!\\p{L})${label}(?!\\p{L})[^\\d]{0,40}(?:${forms})(?!\\d)`, "iu").test(text)) return true;
  if (new RegExp(`(?<!\\d)(?:${forms})\\s*(?:cm|mm)?\\s*(?:\\(\\s*)?${label}(?!\\p{L})`, "iu").test(text)) return true;
  return allowThird &&
    new RegExp(`\\d\\s*(?:cm|mm)?\\s*[x×/]\\s*\\d+(?:[.,]\\d)?\\s*(?:cm|mm)?\\s*[x×/]\\s*(?:${forms})(?!\\d)`, "iu").test(text);
}

/** Turns Claude's answer into product data, checking the sizes on the way. Exported for tests. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function checkAnswer(json: any, page: ReturnType<typeof readPage>): ExtractedProductData {
  const num = (v: unknown) => {
    const n = typeof v === "string" ? parseFloat(v.replace(",", ".")) : v;
    return typeof n === "number" && n >= 10 && n <= 1000 ? n : null;
  };
  const checks: string[] = [];
  const category = typeof json.category === "string" && json.category in HEIGHT_RANGE ? json.category as string : null;

  let length = num(json.length_cm);
  let width  = num(json.width_cm);
  let height = num(json.height_cm);

  if (category !== "chair" && length && width && width > length) [length, width] = [width, length];

  if (height) {
    const [min, max] = HEIGHT_RANGE[category ?? "other"];
    if (height < min || height > max || !heightIsBacked(height, `${page.title} ${page.structured} ${page.text}`, !json.corner_sofa)) height = null;
  }

  if (typeof json.conflict === "string" && json.conflict.trim())
    checks.push(`The page gives different sizes: ${json.conflict.trim()}`);
  // Entries without a number are left/right versions, not sizes.
  const otherSizes = (Array.isArray(json.other_sizes) ? json.other_sizes : []).filter((x: unknown) => /\d/.test(String(x)));
  if (otherSizes.length)
    checks.push(`Sold in several sizes (also ${otherSizes.slice(0, 5).join(", ")}). Check that the size below matches the photos.`);
  if (category && (!length || !width))
    checks.push("The page doesn't give the full length and width. Please add them.");
  if (category && !height) {
    if (category === "table" && json.dining_table === true) {
      height = DINING_TABLE_HEIGHT_CM;
      checks.push(`The page doesn't give the height, so we used ${height} cm, the usual height of a dining table.`);
    } else {
      checks.push("The page doesn't give the height. Please add it if you know it.");
    }
  }

  const images = (Array.isArray(json.images) ? json.images : [])
    .map((i: unknown) => page.images[Number(i) - 1])
    .filter((u: string | undefined): u is string => !!u);

  return {
    name:        typeof json.name === "string" ? json.name : "",
    description: typeof json.description === "string" ? json.description : "",
    category,
    length_cm:   length,
    width_cm:    width,
    height_cm:   height,
    imageUrls:   [...new Set<string>(images)].slice(0, 8),
    pageText:    page.text,
    withdrawn:   json.withdrawn === true,
    checks,
  };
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
    const res = await fetch("/api/claude-text", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ photos: { ...data, pageUrl } }),
    });
    const { chosen } = res.ok ? await res.json() as { chosen?: string[] } : {};
    if (chosen?.length) return chosen;
  } catch (err) {
    console.warn("[Furora] photo choice failed:", err);
  }
  return data.imageUrls.slice(0, 1);
}

/** Reads a prepared page. `ask` sends the prompt to Claude and returns its raw answer. */
export async function readProduct(
  page: ReturnType<typeof readPage>,
  ask:  (prompt: string) => Promise<string>,
): Promise<ExtractedProductData> {
  const raw = await ask(buildPrompt(page));
  let json = {};
  try { json = JSON.parse(raw.match(/\{[\s\S]*\}/)?.[0] ?? raw); } catch { /* treated as an empty answer */ }
  return checkAnswer(json, page);
}

/**
 * Reads product-page HTML that is already here: after a successful fetch, or when the merchant
 * pasted the page source because the site blocks our server. pageUrl resolves relative photo
 * addresses.
 */
export async function extractProductDataFromHtml(html: string, pageUrl: string): Promise<ExtractedProductData> {
  return readProduct(readPage(html, pageUrl), async (prompt) => {
    const ask = () => fetch("/api/claude-text", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ prompt }),
    });

    let res = await ask();
    if ([429, 503, 529].includes(res.status)) {   // busy: try once more
      await new Promise((r) => setTimeout(r, 2000));
      res = await ask();
    }
    if (!res.ok) throw new Error(`Extraction ${res.status}: ${await res.text()}`);
    return (await res.json() as { text?: string } | null)?.text ?? "{}";
  });
}
