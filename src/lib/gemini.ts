// All image generation runs on OpenAI (server proxy /api/openai-image). Gemini was
// fully removed — no client-exposed key, no Google dependency.
import { MAX_PHOTOS, withoutCopies } from "./productPhotos";
import { computePlacement, drawPlacementGuide, drawSolidTable, EDGE_STEP, type ProductLook, type PlacementSpot, type Seam, type TableDetails } from "./placementGuide";
import { computeSofaPlacement, drawSofaGuide, type SofaShape, type SofaSpot } from "./sofaGuide";
import { keepRoom, type ProductInPlace } from "./keepRoom";
import { PhotoProblem } from "./photoProblem";
import { NoPicture, refusalIn } from "./refusal";
import { authHeader } from "./session";
import { fetchPicture, patientFetch } from "./patientFetch";


function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      // Force a full decode before resolving. Without this, the FIRST time a
      // freshly-loaded image is drawn to a canvas the bitmap can still be
      // undecoded, yielding blank/partial pixel data — which made the very first
      // generation of a session silently fail (erase no-op → "nothing changed"),
      // while every later run worked because the image was decoded & cached.
      // decode() may reject for some valid images, so resolve regardless.
      if (img.decode) img.decode().then(() => resolve(img), () => resolve(img));
      else resolve(img);
    };
    img.onerror = reject;
    img.src = src;
  });
}

/**
 * Ensures an image is a data URL.
 * - Data URLs are returned as-is.
 * - HTTP(S) URLs: first tries a direct browser fetch (works for Supabase Storage
 *   and other CORS-accessible CDNs); falls back to the /api/scrape proxy for
 *   URLs that block cross-origin requests.
 */
async function toDataUrl(src: string): Promise<string> {
  if (src.startsWith("data:")) return src;

  // 1. Try direct fetch — works for Supabase Storage public URLs and most CDNs
  try {
    const direct = await fetch(src);
    if (direct.ok) {
      const blob = await direct.blob();
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload  = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }
  } catch {
    // CORS blocked or network error — fall through to proxy
  }

  // 2. Proxy fallback for CORS-blocked URLs (e.g. retailer product pages)
  const res = await patientFetch(`/api/scrape?url=${encodeURIComponent(src)}&type=image`);
  if (!res.ok) throw new Error(`Failed to fetch image (${res.status}): ${src}`);
  const { data, mimeType } = await res.json();
  if (!data) throw new Error(`Empty image data from proxy: ${src}`);
  return `data:${mimeType};base64,${data}`;
}



/**
 * Crops `src` from the center to match targetW:targetH aspect ratio, then scales
 * to fit within targetW×targetH — but NEVER scales up (avoids zoom-in artifacts).
 */
async function cropToRatio(src: string, targetW: number, targetH: number): Promise<string> {
  try {
    const img = await loadImage(src);
    const srcRatio = img.width / img.height;
    const tgtRatio = targetW / targetH;
    let sx = 0, sy = 0, sw = img.width, sh = img.height;
    if (srcRatio > tgtRatio) {         // too wide — trim sides
      sw = Math.round(img.height * tgtRatio);
      sx = Math.round((img.width - sw) / 2);
    } else if (srcRatio < tgtRatio) {  // too tall — trim top/bottom
      sh = Math.round(img.width / tgtRatio);
      sy = Math.round((img.height - sh) / 2);
    }
    // Scale DOWN to fit inside targetW×targetH; never scale UP
    const scale = Math.min(targetW / sw, targetH / sh, 1);
    const outW = Math.round(sw * scale);
    const outH = Math.round(sh * scale);
    const canvas = document.createElement("canvas");
    canvas.width = outW; canvas.height = outH;
    canvas.getContext("2d")!.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
    return canvas.toDataURL("image/jpeg", 0.92);
  } catch {
    return src;
  }
}

async function resizeImage(src: string, maxW: number, maxH: number, quality = 0.8, background?: string): Promise<string> {
  try {
    const img = await loadImage(src);
    const scale = Math.min(maxW / img.width, maxH / img.height, 1);
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", quality);
  } catch {
    return src;
  }
}

/**
 * A close-up of the product's material, cut from the shop's photo at full size. Shrunk to the size
 * the image model gets, fine fabric turns into a smooth blur, and the model invents a pattern.
 * Null when the photo has no large enough piece of plain material, or isn't bigger than what is sent.
 */
async function materialCloseUp(src: string, sentSize: number): Promise<string | null> {
  try {
    const img = await loadImage(src), W = img.width, H = img.height;
    if (Math.max(W, H) < sentSize * 0.9) return null;
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, W, H).data;
    const grey = (x: number, y: number) => { const i = (y * W + x) * 4; return 0.3 * px[i] + 0.6 * px[i + 1] + 0.1 * px[i + 2]; };
    for (const side of [Math.round(Math.max(W, H) * 0.09), Math.round(Math.max(W, H) * 0.06)]) {
      let best = 0, at: [number, number] | null = null;
      const step = Math.round(side / 4);
      for (let y = 0; y + side < H; y += step) for (let x = 0; x + side < W; x += step) {
        let blank = 0, count = 0, fine = 0;
        const part = new Float64Array(25), size = new Float64Array(25);
        for (let j = 1; j < side; j += 3) for (let i = 1; i < side; i += 3) {
          const v = grey(x + i, y + j);
          if (v > 236) blank++;
          const k = Math.floor((j * 5) / side) * 5 + Math.floor((i * 5) / side);
          count++; part[k] += v; size[k]++;
          fine += Math.min(20, Math.abs(v - grey(x + i - 1, y + j)) + Math.abs(v - grey(x + i, y + j - 1)));
        }
        const means = part.map((v, k) => v / size[k]), uneven = Math.max(...means) - Math.min(...means);
        // Lots of fine detail, no background, and every part equally light: that rules out seams.
        const score = blank ? 0 : (fine / count + 1) / (uneven + 5);
        if (score > best) { best = score; at = [x, y]; }
      }
      if (!at) continue;
      const out = document.createElement("canvas");
      out.width = out.height = 768;
      const o = out.getContext("2d")!;
      o.imageSmoothingQuality = "high";
      o.drawImage(canvas, at[0], at[1], side, side, 0, 0, 768, 768);
      return out.toDataURL("image/jpeg", 0.92);
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Prepares a product reference image for Gemini:
 * 1. Composites onto white (handles transparency)
 * 2. Auto-crops the white margins so the product fills the frame
 * 3. Resizes to maxW × maxH
 *
 * Tight framing gives Gemini better visual fidelity and avoids the
 * "flat paste-in" look caused by excessive white border area.
 */
async function prepareProductImage(src: string, maxW: number, maxH: number, quality = 0.92): Promise<string> {
  try {
    const img = await loadImage(src);

    // Step 1: composite onto white at full resolution
    const full = document.createElement("canvas");
    full.width = img.width; full.height = img.height;
    const fCtx = full.getContext("2d")!;
    fCtx.fillStyle = "#ffffff";
    fCtx.fillRect(0, 0, img.width, img.height);
    fCtx.drawImage(img, 0, 0);

    // Step 2: find bounding box of non-white pixels (threshold < 242 on any channel)
    const pixels = fCtx.getImageData(0, 0, img.width, img.height).data;
    let minX = img.width, minY = img.height, maxX = 0, maxY = 0;
    const T = 242;
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const i = (y * img.width + x) * 4;
        if (pixels[i] < T || pixels[i + 1] < T || pixels[i + 2] < T) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const cropW = maxX - minX + 1;
    const cropH = maxY - minY + 1;

    // Fallback: image is all-white or trivially small
    if (cropW < 10 || cropH < 10) return resizeImage(src, maxW, maxH, quality, "#ffffff");

    // Step 3: add ~6% padding around the detected object
    const padX = Math.round(cropW * 0.06);
    const padY = Math.round(cropH * 0.06);
    const sx = Math.max(0, minX - padX);
    const sy = Math.max(0, minY - padY);
    const sw = Math.min(img.width  - sx, cropW + padX * 2);
    const sh = Math.min(img.height - sy, cropH + padY * 2);

    // Step 4: scale cropped region to target size
    const scale = Math.min(maxW / sw, maxH / sh, 1);
    const outW  = Math.round(sw * scale);
    const outH  = Math.round(sh * scale);

    const out = document.createElement("canvas");
    out.width = outW; out.height = outH;
    const oCtx = out.getContext("2d")!;
    oCtx.fillStyle = "#ffffff";
    oCtx.fillRect(0, 0, outW, outH);
    oCtx.drawImage(full, sx, sy, sw, sh, 0, 0, outW, outH);
    return out.toDataURL("image/jpeg", quality);
  } catch {
    return resizeImage(src, maxW, maxH, quality, "#ffffff");
  }
}

/** Calls the OpenAI image-edit proxy (gpt-image-2). Returns a data URL. */
type ImageQuality = "low" | "medium" | "high";

async function callOpenAIImage(
  promptText: string, images: string[], size: string, quality: ImageQuality,
  extra: { model?: string; markup?: string; ticket?: string } = {},
): Promise<string> {
  // A shopper's picture is paid for with a ticket (quota.ts); a signed-in shop needs none.
  const signIn = extra.ticket ? {} : await authHeader();
  const res = await fetchPicture("/api/openai-image", { prompt: promptText, images, size, quality, ...extra }, signIn);
  if (!res.ok) {
    const refusal = await refusalIn(res);
    if (refusal) throw refusal;
    const t = await res.text().catch(() => "");
    throw new Error(`OpenAI image failed (${res.status}): ${t.slice(0, 200)}`);
  }
  const data = await res.json();
  if (!data?.image) throw new Error("OpenAI image: empty response");
  return data.image as string;
}

/**
 * Single-image edit: one prompt + ordered images (room first, then product references).
 * Default quality "low" ≈ 27s (the fast preview); "high" is the on-demand HD render.
 */
async function generateImage(
  promptText: string, images: string[], size: string, quality: ImageQuality = "low",
  extra?: { model?: string; markup?: string; ticket?: string },
): Promise<string> {
  return callOpenAIImage(promptText, images, size, quality, extra);
}

/** Model for putting a product into a room. The server only accepts models it knows. */
const PLACEMENT_MODEL = "gpt-image-2.6-sunburst";
const RENDER_LONG_SIDE = 1536;
const MAIN_PHOTO_SIZE = 1536;   // enough to see the weave of a fabric

// Upholstery is drawn larger and shrunk afterwards: at the normal size the model turns fine
// fabric into little squiggles. The pixel limit keeps the answer within what the server can send.
const FABRIC_LONG_SIDE = 2560;
const FABRIC_PIXELS = 2560 * 1920;

/** Output size with the photo's proportions; the API needs multiples of 16. */
function renderSize(w: number, h: number, upholstered: boolean): string {
  const k = upholstered
    ? Math.min(FABRIC_LONG_SIDE / Math.max(w, h), Math.sqrt(FABRIC_PIXELS / (w * h)))
    : RENDER_LONG_SIDE / Math.max(w, h);
  const snap = (n: number) => Math.max(16, Math.round((n * k) / 16) * 16);
  return `${snap(w)}x${snap(h)}`;
}

/** Furniture that gets a measured position, size and angle instead of one the model picks. */
type GuidedKind = "table" | "chair";
// Usual size of a chair in cm, for products without measurements. Position and angle matter most.
const USUAL_CHAIR = { across: 58, deep: 60, height: 85 };

// Positions in recent photos, so trying again (or another product) keeps the same spot.
const knownSpots = new Map<string, PlacementSpot>();

async function findSpot(roomResized: string, kind: GuidedKind): Promise<PlacementSpot | null> {
  const cacheKey = kind + roomResized;
  const known = knownSpots.get(cacheKey);
  if (known) return known;
  const room = await loadImage(roomResized);
  const sent = await loadImage(await resizeImage(roomResized, 1536, 1536, 0.9));
  const res = await patientFetch("/api/claude-place", {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body:    JSON.stringify({ imageDataUrl: sent.src, width: sent.width, height: sent.height, kind }),
  });
  const found = res.ok ? (await res.json()) as PlacementSpot | null : null;
  if (!found) return null;
  // Positions come back in pixels of the photo that was sent; convert to the full-size one.
  const k = room.width / sent.width;
  const up = (p: { x: number; y: number }) => ({ x: p.x * k, y: p.y * k });
  const spot: PlacementSpot = {
    floor_visible: found.floor_visible,
    spot: up(found.spot), edge_start: up(found.edge_start), edge_end: up(found.edge_end),
    refs: found.refs.map((r) => ({ ...r, base: up(r.base), top: up(r.top) })),
    edge_from: found.edge_from, old_top: found.old_top?.map(up), old_top_height_cm: found.old_top_height_cm,
    free_floor: found.free_floor?.map(up),
  };
  if (knownSpots.size >= 3) knownSpots.delete(knownSpots.keys().next().value!);
  knownSpots.set(cacheKey, spot);
  return spot;
}

/** Photos of the closed table, and what they show of it (null when that was not read). */
interface ClosedPhotos { photos: string[]; details: TableDetails | null }
interface ClosedAnswer {
  photos: Array<{ photo: number; state: string; seams?: Seam[] }>;
  base?: { kind: string; length_percent: number; width_percent: number };
  top?: { shape: string; corner_percent: number };
}

// Which photos show the table closed, remembered so trying again asks only once.
const knownClosed = new Map<string, { keep: number[]; details: TableDetails | null }>();

/**
 * Extendable tables are always shown closed, so photos of the extended table are left out.
 * Returns the photos unchanged when they all show the same length or can't be judged.
 */
async function closedPhotosOnly(photos: string[]): Promise<ClosedPhotos> {
  if (photos.length < 2) return { photos, details: null };
  const cacheKey = photos.join("|");
  let known = knownClosed.get(cacheKey);
  if (!known) {
    try {
      const res = await patientFetch("/api/claude-place", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ photos }),
      });
      const found = res.ok ? (await res.json()) as ClosedAnswer | null : null;
      if (!found) return { photos, details: null };
      const closed = found.photos.filter((p) => p.state === "closed").map((p) => p.photo - 1);
      const extended = found.photos.some((p) => p.state === "extended");
      const keep = photos.map((_, i) => i).filter((i) => !extended || !closed.length || closed.includes(i));
      if (knownClosed.size >= 5) knownClosed.delete(knownClosed.keys().next().value!);
      // The first closed photo decides. More than three seams would be a misreading.
      const seams = found.photos.find((p) => p.photo - 1 === closed[0])?.seams
        ?.filter((s) => s.position > 5 && s.position < 95) ?? [];
      const t = found.top, b = found.base, sensible = (percent: number) => percent >= 10 && percent <= 100;
      known = { keep, details: {
        seams: seams.length <= 3 ? seams : [],
        base: b?.kind === "pedestal" && sensible(b.length_percent) && sensible(b.width_percent)
          ? { length: b.length_percent, width: b.width_percent } : null,
        top: t?.shape === "oval" ? { oval: true, corner: 0 }
          : t?.shape === "straight" && t.corner_percent >= 4 && t.corner_percent <= 50 ? { oval: false, corner: t.corner_percent } : null,
      } };
      knownClosed.set(cacheKey, known);
    } catch (err) {
      console.warn("[Vistoom] closed/extended check failed:", err);
      return { photos, details: null };
    }
  }
  const { keep, details } = known;
  console.log(`[Vistoom] product photos used: ${keep.map((i) => i + 1).join(", ")} of ${photos.length}`);
  return { photos: photos.filter((_, i) => keep.includes(i)), details };
}

/** The drawn box, and the part of the photo it covers. `adds`: nothing in the room is replaced. `tight`: it doesn't fit. */
interface Guide { gone?: Array<{ x: number; y: number }>; adds: boolean; tight: boolean; markup: string; area: Omit<ProductInPlace, "photo">; lengthArrow: boolean; seamCount: number; seamsAcross: boolean; base: boolean; shaped: boolean; solid: ((look: ProductLook) => string | null) | null }

/** Draws where the furniture goes, or returns null when the room couldn't be measured well enough. */
async function buildGuide(
  roomResized: string, kind: GuidedKind, dims?: ProductDimensions, details?: Promise<TableDetails | null>,
): Promise<Guide | null> {
  if (kind === "table" && (!dims?.length_cm || !dims.width_cm || !dims.height_cm)) return null;
  try {
    const spot = await findSpot(roomResized, kind);
    if (!spot) return null;
    const room = await loadImage(roomResized);
    const l = dims?.length_cm, w = dims?.width_cm, h = dims?.height_cm;
    const box = computePlacement(spot, room.width, room.height, kind === "chair"
      ? { lengthCm: w || l || USUAL_CHAIR.across, widthCm: (w && l) || USUAL_CHAIR.deep, heightCm: h || USUAL_CHAIR.height }
      : { lengthCm: Math.max(l!, w!), widthCm: Math.min(l!, w!), heightCm: h! }, kind, await details);
    if (!box) return null;
    // A little room around the box: armrests and legs may stick out.
    const xs = [...box.top, ...box.floor].map((p) => p.x / room.width), ys = [...box.top, ...box.floor].map((p) => p.y / room.height);
    const l0 = Math.min(...xs), r0 = Math.max(...xs), t0 = Math.min(...ys), b0 = Math.max(...ys), dx = (r0 - l0) * 0.08, dy = (b0 - t0) * 0.08;
    return {
      // The old table has no outline when there is none, or when the edge of the photo cuts it off.
      adds: kind === "table" && (spot.old_top?.length ?? 0) < 3,
      gone: box.gone?.map((p) => ({ x: p.x / room.width, y: p.y / room.height })),
      tight: !!box.tight,
      markup: drawPlacementGuide(box, room.width, room.height),
      area: { left: l0 - dx, right: r0 + dx, top: t0 - dy, bottom: b0 + dy },
      lengthArrow: !!box.length,
      seamCount: box.seams?.length ?? 0,
      base: !!box.base,
      seamsAcross: !!(await details)?.seams.every((s) => s.runs === "across"),
      shaped: !!box.shape,
      solid: box.solid ? (look) => drawSolidTable(room, box, look) : null,
    };
  } catch {
    return null;
  }
}

/** Typical colour of a table, and how its base narrows or widens, from a photo on a light background. */
async function tableLook(photo: string): Promise<ProductLook> {
  const img = await loadImage(photo), canvas = document.createElement("canvas");
  const w = canvas.width = 400, h = canvas.height = Math.max(1, Math.round((400 * img.height) / img.width));
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data, seen: number[][] = [[], [], []], widths: number[] = [];
  for (let y = 0; y < h; y++) {
    let first = w, last = -1;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (Math.min(d[i], d[i + 1], d[i + 2]) >= 215) continue;
      seen.forEach((s, k) => s.push(d[i + k]));
      first = Math.min(first, x);
      last = x;
    }
    widths.push(last - first + 1);
  }
  const middle = (s: number[]) => s.sort((a, b) => a - b)[s.length >> 1] ?? 150;
  return { colour: [middle(seen[0]), middle(seen[1]), middle(seen[2])], profile: baseProfile(widths, w), edge: edgeSlope(img) };
}

/** Measured at the left and right end of the top, where a straight edge runs straight down in the photo. */
function edgeSlope(img: HTMLImageElement): number[] {
  const canvas = document.createElement("canvas");
  const w = canvas.width = Math.min(1200, img.width), h = canvas.height = Math.max(1, Math.round((w * img.height) / img.width));
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const rows = Array.from({ length: h }, (_, y) => {
    let first = w, last = -1;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (Math.min(d[i], d[i + 1], d[i + 2]) < 215) { first = Math.min(first, x); last = x; }
    }
    return { y, first, last };
  });
  const used = rows.filter((r) => r.last >= r.first);
  // Without a plain background around the table there is nothing to measure.
  if (used.length < 100 || used.some((r) => r.first === 0 || r.last === w - 1)) return [];
  const ends = [(r: typeof rows[0]) => r.first, (r: typeof rows[0]) => -r.last].map((at) => {
    const far = Math.min(...used.map(at)), tip = used.find((r) => at(r) <= far)!.y;
    const high = used[used.length - 1].y - tip;
    return Array.from({ length: 10 }, (_, i) => {
      const row = rows[Math.round(tip + (i + 1) * EDGE_STEP * high)];
      return high > 100 && row.last >= row.first ? (at(row) - far) / high : 0;
    });
  });
  // The smaller of the two: on a round end the outline itself also turns inwards.
  return ends[0].map((n, i) => Math.min(n, ends[1][i]));
}

/** `widths`: how wide the table is in each row of the photo, from the top. Empty when the base can't be told apart. */
function baseProfile(widths: number[], across: number): number[] {
  const rows = [...widths].reverse(), start = rows.findIndex((n) => n > across * 0.05);
  const up = rows.slice(Math.max(0, start)), end = up.findIndex((n) => n <= 0), table = end < 0 ? up : up.slice(0, end);
  const widest = Math.max(...table, 0);
  // Rounded corners make the lowest rows narrower: the floor width is the widest of the lowest part.
  const floor = Math.max(...table.slice(0, Math.ceil(table.length * 0.2)), 0);
  if (start < 0 || floor < across * 0.08 || floor > widest * 0.75) return [];
  // The frame or the top begins where it suddenly gets much wider.
  const top = table.findIndex((n) => n > floor * 1.15);
  if (top < table.length * 0.3) return [];
  const low = table.findIndex((n) => n >= floor * 0.97);
  const base = table.slice(low, top - 1).map((n) => Math.min(1, n / floor));
  return base.length >= 10 && Math.min(...base) >= 0.35 ? base : [];
}

const knownSofaSpots = new Map<string, SofaSpot>();
const knownShapes = new Map<string, SofaShape>();
const remember = <T,>(known: Map<string, T>, key: string, value: T, most: number) => {
  if (known.size >= most) known.delete(known.keys().next().value!);
  known.set(key, value);
};

async function askPlace<T>(body: object): Promise<T | null> {
  const res = await patientFetch("/api/claude-place", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  return res.ok ? (await res.json()) as T | null : null;
}

async function findSofaSpot(roomResized: string): Promise<SofaSpot | null> {
  const known = knownSofaSpots.get(roomResized);
  if (known) return known;
  const room = await loadImage(roomResized);
  const sent = await loadImage(await resizeImage(roomResized, 1536, 1536, 0.9));
  const m = await askPlace<SofaSpot>({ imageDataUrl: sent.src, width: sent.width, height: sent.height, kind: "sofa" });
  if (!m) return null;
  const k = room.width / sent.width, up = (p: { x: number; y: number }) => ({ x: p.x * k, y: p.y * k });
  const spot: SofaSpot = {
    floor_visible: m.floor_visible,
    edges: m.edges.map((e) => ({ ...e, start: up(e.start), end: up(e.end) })),
    uprights: m.uprights.map((u) => ({ start: up(u.start), end: up(u.end) })),
    wall_marks: (m.wall_marks ?? []).map((w) => ({ ...w, at: up(w.at) })),
    wall_base: (m.wall_base ?? []).map((w) => ({ ...w, at: up(w.at) })),
    refs: m.refs.map((r) => ({ ...r, base: up(r.base), top: up(r.top) })),
    corner: up(m.corner), corner_left: up(m.corner_left), corner_right: up(m.corner_right),
    back_left: up(m.back_left), back_right: up(m.back_right),
  };
  remember(knownSofaSpots, roomResized, spot, 3);
  return spot;
}

async function findSofaShape(photos: string[], length: number, width: number): Promise<SofaShape | null> {
  if (!photos.length) return null;
  const key = [length, width, ...photos].join("|"), known = knownShapes.get(key);
  if (known) return known;
  const shape = await askPlace<SofaShape>({ photos: photos.slice(0, 4), kind: "sofa", width: length, height: width });
  if (shape) remember(knownShapes, key, shape, 5);
  return shape;
}

/** Like buildGuide, for sofas: along the walls of the room, and L-shaped for a corner sofa. */
async function buildSofaGuide(roomResized: string, photos: Promise<string[]>, dims?: ProductDimensions): Promise<string | null> {
  if (!dims?.length_cm || !dims.width_cm) return null;
  const lengthCm = Math.max(dims.length_cm, dims.width_cm), widthCm = Math.min(dims.length_cm, dims.width_cm);
  try {
    const [spot, shape] = await Promise.all([findSofaSpot(roomResized), photos.then((p) => findSofaShape(p, lengthCm, widthCm))]);
    if (!spot || !shape) return null;
    const room = await loadImage(roomResized);
    // Shops often leave the height out; then the photo's proportions decide.
    const heightCm = dims.height_cm || Math.min(Math.max(shape.height_cm || 85, 60), 115);
    const box = computeSofaPlacement(spot, room.width, room.height, { lengthCm, widthCm, heightCm }, shape);
    return box && drawSofaGuide(box, room.width, room.height);
  } catch (err) {
    console.warn("[Vistoom] sofa position failed:", err);
    return null;
  }
}

export type RefineMode = "straighten" | "floor" | "hd";

/**
 * Result-image passes for the "Fix" buttons and the HD render. Operates on the RESULT image
 * alone (no original room), so it can never reintroduce the old furniture.
 *  - straighten/floor: targeted correction at "low" quality (fast, matches the preview).
 *  - hd: re-render the whole thing at "medium" quality for a crisp, downloadable version.
 */
export async function refinePlacement(
  resultImage: string, category: string | null | undefined, mode: RefineMode, ticket: string,
): Promise<string> {
  const img = await loadImage(resultImage);
  const w = img.width, h = img.height;
  const resized = await resizeImage(resultImage, 2048, 2048, 0.92);
  const label = (category ?? "furniture").toLowerCase();

  const prompt = mode === "straighten"
    ? `The ${label} in this photo is CROOKED — it is angled/rotated relative to the wall behind it. ` +
      `Rotate the ${label} so it sits STRAIGHT: its back flush and PARALLEL to the wall directly behind it, squared to the room and aligned with the floor and wall lines, its front facing straight out into the room. ` +
      `This is the ONLY change — keep the ${label}'s exact appearance, colour, size and floor position, and keep the room, camera angle, framing, lighting and every other object identical. Output only the corrected photo.`
    : mode === "floor"
    ? `The floor in this photo is inconsistent — the wood planks / tiles do not all run in the same direction, or there is a visible seam where furniture was changed. ` +
      `Re-render ONLY the floor so every plank/tile runs in ONE straight, consistent direction that matches the room's perspective, with no mismatched seams or patches. ` +
      `Keep the ${label}, the walls, and every other object exactly the same — change nothing but the floor. Output only the corrected photo.`
    : `Re-render this exact photo at maximum detail, resolution and photorealism. Keep the composition, colours, every object, the ${label}, the camera angle and framing 100% identical — do NOT move, add, remove, recolour or restyle anything. Make the ${label} read as a REAL photograph, not a 3D/CGI render: bring out true material texture and micro-detail (stone veining, metal, wood grain, fabric weave), natural reflections and highlights, and match the photographic grain and lighting of the rest of the room. Output only the enhanced photo.`;

  const quality: ImageQuality = mode === "hd" ? "medium" : "low";
  const raw = await generateImage(prompt, [resized], "auto", quality, { ticket });
  return cropToRatio(raw, w, h);
}

export interface ProductDimensions {
  length_cm?: number | null;
  width_cm?:  number | null;
  height_cm?: number | null;
}

export interface RoomMeasurement {
  photo?:             "room" | "no_floor" | "not_a_room";
  ceiling_height_cm:  number | null;
  floor_width_cm:     number | null;
  reference_objects:  string[];
  confidence:         "low" | "medium" | "high";
  detected_furniture: string[];   // furniture types Claude can see in the room
  camera_height_cm:   number | null;
  horizon_pct:        number | null;
  camera_angle:       "looking_down" | "level" | "looking_up" | null;
  camera_tilt_deg:    number | null;  // degrees camera looks down from horizontal (0=level, 90=straight down)
  visible_refs:       Array<{ name: string; height_cm: number | null; width_cm?: number | null }>;  // visible furniture with estimated height + width (width = footprint yardstick)
}

// Recent answers, so trying the same photo again can't suddenly be refused.
const knownRooms = new Map<string, RoomMeasurement>();

/** Throws when the photo shows no room to put furniture in. Without an answer the photo is let through. */
async function measureUsableRoom(roomDataUrl: string): Promise<RoomMeasurement | null> {
  const measured = knownRooms.get(roomDataUrl) ?? await measureRoom(roomDataUrl);
  if (measured) remember(knownRooms, roomDataUrl, measured, 3);
  if (measured?.photo === "not_a_room" || measured?.photo === "no_floor") throw new PhotoProblem(measured.photo);
  return measured;
}

/** Calls /api/claude-measure to estimate room dimensions from a photo. */
async function measureRoom(roomDataUrl: string): Promise<RoomMeasurement | null> {
  try {
    const res = await patientFetch("/api/claude-measure", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ imageDataUrl: roomDataUrl }),
    });
    const refusal = await refusalIn(res);
    if (refusal) throw refusal;
    if (!res.ok) return null;
    const data = await res.json();
    return data ?? null;
  } catch (err) {
    if (err instanceof NoPicture) throw err;
    return null;
  }
}

/**
 * Estimates a typical footprint (longest horizontal side, cm) from the product category and
 * height, used as a FALLBACK when the merchant left length/width blank. Without this, a
 * product with only a height would get no footprint anchor at all and render far too small.
 * Returns null for categories with no reliable typical size.
 */
function estimateFootprintCm(category: string | null | undefined, heightCm: number | null): number | null {
  const c = (category ?? "").toLowerCase();
  const h = heightCm ?? 0;
  if (c.includes("table"))                          return h >= 65 ? 150 : 110;  // dining/console vs coffee/side
  if (c.includes("sofa") || c.includes("couch"))    return 200;                  // ~3-seat default
  if (c.includes("bed"))                            return 150;                  // double mattress width
  if (c.includes("wardrobe") || c.includes("cabinet")) return 100;
  if (c.includes("shelv") || c.includes("bookcase"))   return 90;
  if (c.includes("desk"))                           return 130;
  if (c.includes("chair"))                          return 65;
  return null;  // unknown category → no reliable estimate, skip the footprint anchor
}

/**
 * True when a measured room object (`refName`) is the SAME furniture type currently being
 * replaced (`category`). Such objects get ERASED before placement, so they must NOT be used
 * as a "still visible in the room" yardstick — the classic phantom-anchor bug where the note
 * says "80% as wide as the sofa in the room" but that sofa was just erased.
 */
function matchesReplacedType(refName: string, category?: string | null): boolean {
  const n = refName.toLowerCase();
  const c = (category ?? "").toLowerCase().trim();
  if (!c) return false;
  const groups: string[][] = [
    ["sofa", "couch", "sectional", "settee", "loveseat", "chaise"],
    ["table", "desk"],
    ["bed"],
    ["chair", "armchair"],
    ["wardrobe", "cabinet", "dresser", "sideboard"],
    ["shelv", "bookcase", "bookshelf"],
  ];
  for (const g of groups) {
    if (g.some((w) => c.includes(w))) return g.some((w) => n.includes(w));
  }
  const base = c.split(/\s+/)[0];
  return base.length > 2 && n.includes(base);
}

/**
 * Builds a scale hint with MULTIPLE concrete anchors Gemini can verify against objects
 * it can actually see in the room. Two anchors matter:
 *  - FOOTPRINT (longest horizontal side vs a visible object's width) — the dominant size
 *    cue for tables, beds, sofas and rugs, which Gemini otherwise renders too small. When
 *    length/width are missing it falls back to a category-typical estimate.
 *  - HEIGHT (vs the visible room object closest in height, falling back to a 200cm door).
 * Anchoring footprint is what fixes "the table looks smaller than its real dimensions":
 * height alone never constrains how much floor the piece covers.
 */
function buildScaleNote(m: RoomMeasurement | null, dims?: ProductDimensions, category?: string | null): string {
  if (!dims) return "";
  const height = dims.height_cm ?? null;

  // Real footprint from entered dims; fall back to a category-typical estimate if blank.
  let footprint = Math.max(dims.length_cm ?? 0, dims.width_cm ?? 0) || null;
  let footprintApprox = false;
  if (!footprint) {
    const est = estimateFootprintCm(category, height);
    if (est) { footprint = est; footprintApprox = true; }
  }

  const anchors: string[] = [];

  // Footprint anchor — the dominant scale cue for low/wide furniture (tables, beds, sofas).
  // Prefer a specific visible object (above all the sofa) as the yardstick: anchoring to a
  // real, known-width object in frame is far more reliable than an abstract floor-width
  // estimate. Confirmed in testing — scale is most accurate when a full sofa is visible to
  // compare against; the floor-width fallback is noisier from cluttered head-on angles.
  if (footprint) {
    const widthRefs = (m?.visible_refs ?? []).filter(
      (r): r is { name: string; height_cm: number | null; width_cm: number } =>
        typeof r.width_cm === "number" && r.width_cm > 0,
    );
    // CRITICAL: split refs into objects that SURVIVE into the empty room vs the piece being
    // replaced (which is erased). Anchoring to an erased object is the phantom-anchor bug —
    // Gemini can't measure against something no longer in the picture.
    const persistentWide = widthRefs.filter((r) => !matchesReplacedType(r.name, category));
    const replacedWide   = widthRefs.filter((r) =>  matchesReplacedType(r.name, category));
    // A flat rug/carpet is a poor footprint yardstick — the product sits ON it, so Gemini
    // reads it as floor rather than a discrete object to compare against. Prefer a real 3D
    // object that has a height; only fall back to a flat ref if nothing else.
    const solidRefs = persistentWide.filter((r) => typeof r.height_cm === "number" && r.height_cm > 0);
    const pool      = solidRefs.length ? solidRefs : persistentWide;
    const anchorObj = pool.length
      ? pool.reduce((a, b) => (b.width_cm > a.width_cm ? b : a))  // widest object that stays visible
      : null;
    // The object being replaced: no longer visible, but its footprint is the most RELEVANT
    // scale cue in a swap — the new piece goes exactly where it was.
    const replacedObj = replacedWide.length
      ? replacedWide.reduce((a, b) => (b.width_cm > a.width_cm ? b : a))
      : null;
    const floorW = (m && m.confidence !== "low") ? m.floor_width_cm : null;
    // When the footprint is an estimate (dims left blank), phrase it as typical, not exact.
    const sizePhrase = footprintApprox
      ? `a ${(category ?? "piece").toLowerCase()} like this is typically about ${footprint}cm across`
      : `its longest side measures ${footprint}cm`;
    if (anchorObj) {
      const pct = Math.round((footprint / anchorObj.width_cm) * 100);
      anchors.push(
        `${sizePhrase} — about ${pct}% as wide as the ${anchorObj.name} ` +
        `still visible in the room (~${anchorObj.width_cm}cm wide); use that object as your size yardstick`,
      );
    } else if (replacedObj) {
      const pct = Math.round((footprint / replacedObj.width_cm) * 100);
      anchors.push(
        `${sizePhrase}. The ${replacedObj.name} that previously stood in this exact spot was ` +
        `about ${replacedObj.width_cm}cm wide — size the new piece to roughly ${pct}% of that width, ` +
        `covering the same proportion of the cleared floor area`,
      );
    } else if (floorW) {
      const pct = Math.round((footprint / floorW) * 100);
      anchors.push(
        `${sizePhrase} — about ${pct}% of the visible floor width ` +
        `(~${floorW}cm across the room), so it should cover that much of the floor`,
      );
    } else {
      anchors.push(`${sizePhrase}`);
    }
  }

  // Height anchor — compared to a real object that REMAINS visible in the room (never the
  // erased piece being replaced, which would be another phantom anchor).
  if (height) {
    const refs = (m?.visible_refs ?? []).filter(
      (r): r is { name: string; height_cm: number; width_cm?: number | null } =>
        typeof r.height_cm === "number" && r.height_cm > 0 && !matchesReplacedType(r.name, category),
    );
    if (refs.length) {
      const best = refs.reduce((a, b) =>
        Math.abs(a.height_cm - height) < Math.abs(b.height_cm - height) ? a : b,
      );
      const word = height < best.height_cm * 0.85 ? "lower than"
                 : height > best.height_cm * 1.15 ? "taller than"
                 : "about the same height as";
      anchors.push(`it stands ${height}cm tall — ${word} the ${best.name} already in the room (~${best.height_cm}cm tall)`);
    } else {
      anchors.push(`it stands ${height}cm tall — ${Math.round((height / 200) * 100)}% the height of a standard 200cm door`);
    }
  }

  if (!anchors.length) return "";
  return (
    ` Real-world scale (critical — match precisely): ${anchors.join("; ")}.` +
    ` Furniture of this kind is very often rendered too small — size it to these real measurements,` +
    ` and if anything err slightly LARGER rather than smaller. If its edges reach or exceed the frame` +
    ` at the correct size, that is correct; never shrink it to fit the view.`
  );
}

/**
 * Renders a 200×200 solid-color JPEG swatch from a hex string.
 * Included in every color-variant Gemini call as an absolute visual anchor
 * so all 4 slots interpret the target color identically regardless of angle/lighting.
 */
function createColorSwatch(hexColor: string): string {
  try {
    const canvas = document.createElement("canvas");
    canvas.width  = 200;
    canvas.height = 200;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = hexColor.startsWith("#") ? hexColor : "#888888";
    ctx.fillRect(0, 0, 200, 200);
    return canvas.toDataURL("image/jpeg", 0.95);
  } catch {
    return "";
  }
}

/**
 * Generates a color or texture variant of a product.
 *
 * Strategy for color consistency:
 *   1. Generate the MASTER variant from the first available base image using the
 *      full modification prompt (hex / description / texture).
 *   2. Generate all remaining slots in parallel, passing the master result as a
 *      visual COLOR REFERENCE so Gemini matches the exact hue/material instead
 *      of re-interpreting the text description independently each time.
 *
 * This adds one sequential step (~8 s extra) but eliminates per-image color drift.
 *
 * @param baseImages    - Supabase storage URLs or data URLs for the product (up to 4)
 * @param furnitureType - e.g. "sofa", "chair", "table"
 * @param parts         - one or more { targetPart, modification } descriptors applied simultaneously
 * @param onSlotReady   - optional callback fired as each slot resolves (for progressive UI updates)
 */

export type VariantPart = {
  targetPart:   string;
  modification:
    | { type: "color"; hexColor: string; description?: string }
    | { type: "texture"; dataUrl: string };
};

export async function generateVariant(
  baseImages:    string[],
  furnitureType: string,
  parts:         VariantPart[],
  onSlotReady?:  (index: number, dataUrl: string | null) => void,
): Promise<(string | null)[]> {

  // ── Prepare all base images up front ────────────────────────────────────────
  const dataUrls = await Promise.all(
    baseImages.slice(0, 4).map((img, i) =>
      toDataUrl(img).catch((err) => {
        console.error(`generateVariant: toDataUrl slot ${i} failed:`, err instanceof Error ? err.message : err, "\nURL:", img?.slice(0, 120));
        return null;
      }),
    ),
  );

  // Pre-load all textures in parallel (one per texture part, keyed by index)
  const textures = await Promise.all(
    parts.map((p) =>
      p.modification.type === "texture"
        ? toDataUrl(p.modification.dataUrl).then((d) => resizeImage(d, 512, 512, 0.85)).catch(() => null)
        : Promise.resolve(null),
    ),
  );

  // Pre-build solid swatches for all color parts
  const swatches = parts.map((p) =>
    p.modification.type === "color" ? createColorSwatch(p.modification.hexColor) : null,
  );

  // Build one edit prompt + reference images (product photo + swatches/textures) for gpt-image-2.
  const refImages: string[] = [];
  parts.forEach((_, i) => {
    const img = swatches[i] ?? textures[i];
    if (img) refImages.push(img);
  });

  let imgSlot = 2; // image 1 = product photo; image 2+ = swatches/textures
  const changeLines = parts.map((p, i) => {
    const ref  = swatches[i] ?? textures[i];
    const desc = p.modification.type === "color"
      ? (p.modification.description?.trim()
          ? `${p.modification.description.trim()} — exact hex ${p.modification.hexColor}`
          : `color ${p.modification.hexColor}`)
      : "texture from the reference image";
    const swatchNote = ref
      ? ` (image ${imgSlot} = ${swatches[i] ? "exact solid-color swatch — match this color precisely" : "texture sample — apply this material"})`
      : "";
    if (ref) imgSlot++;
    return `• ${p.targetPart}: recolor to ${desc}${swatchNote}`;
  });
  const many = parts.length > 1;

  const prompt =
    `You are editing image 1, a product photo of a ${furnitureType}, for a furniture retailer. ` +
    `Apply the customer's colour/texture selections exactly.\n` +
    (refImages.length ? `Images 2–${1 + refImages.length} are colour swatches or texture samples for the changes below.\n` : "") +
    `\nSelections (apply ALL — none optional):\n${changeLines.join("\n")}\n\n` +
    `Requirements:\n` +
    `- Every listed part MUST change; leave none in the original colour. When a part means the whole piece (e.g. "whole sofa"), recolour EVERY visible surface — body, seat and back cushions, armrests, side panels, loose pieces.\n` +
    `- Recolour ONLY the listed part${many ? "s" : ""}; all other surfaces stay exactly as in image 1.\n` +
    `- Match the swatch hue and lightness exactly; fully replace the old colour (no ghosting), applied like a painted/lacquered finish — a brand-new hue, but the underlying grain, surface relief and original shading stay visible.\n` +
    `- Keep the original lighting, exposure, proportions, camera angle, framing and white background. Output only the edited product photo.`;

  // Only slots 0 and 1 are used by the app (revolver thumbnail + placement use the first two
  // images). Generate them via gpt-image-2; the old 75° overhead slots (2/3) are no longer made.
  const results: (string | null)[] = [null, null, null, null];
  for (const i of [0, 1]) {
    const img = dataUrls[i];
    if (!img) { onSlotReady?.(i, null); continue; }
    try {
      const prepared = await prepareProductImage(img, 1024, 1024, 0.92);
      results[i] = await generateImage(prompt, [prepared, ...refImages], "auto").catch((err) => {
        console.error(`generateVariant: slot ${i} failed:`, err instanceof Error ? err.message : err);
        return null;
      });
      onSlotReady?.(i, results[i]);
    } catch (err) {
      console.error(`generateVariant: slot ${i} unexpected error:`, err instanceof Error ? err.message : err);
      onSlotReady?.(i, null);
    }
  }
  // Settle the unused slots so callers tracking completion don't wait forever.
  onSlotReady?.(2, null);
  onSlotReady?.(3, null);

  return results;
}

export interface PlaceOptions {
  /** Show a table even though it doesn't seem to fit. */
  allowTight?: boolean;
  /**
   * Runs once the photo has passed all checks, just before the picture is made. Pays for it and
   * returns the ticket. Only a signed-in shop can do without.
   */
  beforePicture?: () => Promise<string>;
}

// Photos for which the shopper chose to see the table anyway, so trying again doesn't ask again.
const tightAccepted = new Map<string, true>();

/**
 * Places a product into a room photo using two sequential Gemini calls.
 *
 * Two-call flow (productImages provided):
 *   Call 1 — ERASE: removes all existing instances of the product type from the room
 *   Call 2 — PLACE: inserts the product using the reference images
 *
 * Single-call fallback (no productImages):
 *   Text description of the product only.
 */
export async function placeInRoom(
  productImages: string[],
  roomPhoto: string,
  productName: string,
  productDescription: string,
  dimensions?: ProductDimensions,
  category?: string | null,
  { allowTight = false, beforePicture }: PlaceOptions = {},
): Promise<string> {
  const origImg = await loadImage(roomPhoto);
  const origW = origImg.width;
  const origH = origImg.height;

  const roomResized = await resizeImage(roomPhoto, 2048, 2048, 0.92);

  // eraseLabel: derive the clearest possible single furniture-type word for Gemini.
  // Priority: (1) explicit category, (2) furniture keyword found in product name, (3) first word of name.
  const KNOWN_TYPES = ["sofa", "table", "chair", "bed", "wardrobe", "shelving", "desk", "tv stand"];
  function resolveEraseLabel(cat: string | null | undefined, name: string): string {
    if (cat && cat !== "other") return cat.toLowerCase();
    const lower = name.toLowerCase();
    const match = KNOWN_TYPES.find((t) => lower.includes(t));
    if (match) return match;
    return name.split(/[,.(]/)[0].trim().toLowerCase();
  }
  const eraseLabel   = resolveEraseLabel(category, productName);
  // placeLabel: always use product name for the placement prompt (more specific)
  const productLabel = productName
    ? productName.split(/[,.(]/)[0].trim().toUpperCase().slice(0, 40)
    : "PRODUCT";
  // All other furniture types Gemini must NOT touch during erase
  const otherTypes = KNOWN_TYPES.filter((t) => t !== eraseLabel).join(", ");

  const dimNote = (dimensions?.length_cm || dimensions?.width_cm || dimensions?.height_cm)
    ? ` Real-world dimensions:${dimensions?.length_cm ? ` L${dimensions.length_cm}cm` : ""}${dimensions?.width_cm ? ` W${dimensions.width_cm}cm` : ""}${dimensions?.height_cm ? ` H${dimensions.height_cm}cm` : ""}.`
    : "";

  // ── Room measurement (scale) + product prep, in parallel ─────────────────────
  const isSofa = eraseLabel === "sofa";
  const isChair = eraseLabel === "chair";

  const closedProducts = (async (): Promise<ClosedPhotos> => {
    const urls = await withoutCopies(await Promise.all(productImages.slice(0, MAX_PHOTOS).map(toDataUrl)));
    // The main photo sets the look; extra angles can be smaller.
    const prepared = await Promise.all(urls.map((img, i) =>
      i === 0 ? prepareProductImage(img, MAIN_PHOTO_SIZE, MAIN_PHOTO_SIZE, 0.92) : prepareProductImage(img, 768, 768, 0.9)));
    return eraseLabel === "table" ? closedPhotosOnly(prepared) : { photos: prepared, details: null };
  })();
  const products = closedProducts.then((p) => p.photos);
  const [measurement, productResized, areaGuide, sofaMarkup, closeUp] = await Promise.all([
    measureUsableRoom(roomResized),
    products,
    // Tables and chairs: decide position, angle and size here instead of leaving it to the model.
    eraseLabel === "table" || isChair ? buildGuide(roomResized, isChair ? "chair" : "table", dimensions, closedProducts.then((p) => p.details).catch(() => null)) : Promise.resolve(null),
    isSofa ? buildSofaGuide(roomResized, products, dimensions) : Promise.resolve(null),
    // Upholstery only: a table's grain and shape are clear enough from the photo itself.
    isSofa || isChair ? toDataUrl(productImages[0] ?? "").then((url) => materialCloseUp(url, 1024)).catch(() => null) : Promise.resolve(null),
  ]);

  if (allowTight) remember(tightAccepted, roomPhoto, true, 3);
  if (areaGuide?.tight && !tightAccepted.has(roomPhoto)) {
    const long = Math.max(dimensions!.length_cm!, dimensions!.width_cm!), short = Math.min(dimensions!.length_cm!, dimensions!.width_cm!);
    throw new PhotoProblem("too_big", `${long} × ${short} cm`);
  }

  // A table on a central column is drawn into the photo as a solid shape; others get an outline.
  const drawnIn = areaGuide?.solid && productResized[0]
    ? await tableLook(productResized[0]).then(areaGuide.solid).catch(() => null) : null;
  const markup = drawnIn ? undefined : areaGuide?.markup ?? sofaMarkup;
  // Then every hint at removing something must go: the model took it as leave to clear away a chair
  // and a placemat beside the new table.
  const adds = (guided: boolean) => guided && !!areaGuide?.adds;

  const scaleNote = buildScaleNote(measurement, dimensions, category ?? eraseLabel);
  console.log(`[Vistoom] scale: refs=${JSON.stringify(measurement?.visible_refs ?? null)} ·${scaleNote || " (none)"}`);


  // ── SINGLE COMBINED EDIT — swap the furniture in the ORIGINAL room, keep the camera.
  // One prompt + ordered images (room first, then product references). Routed to the active
  // image provider (gpt-image-1 by default — it preserves the room's camera as a true editor).
  const sectionalClause = isSofa
    ? ` This includes any L-shaped, corner, chaise or sectional section, anything draped over it (blankets, throws, pillows), and any part looming in the foreground or cut off by the frame edge — remove ALL of it.`
    : "";
  // When placing a NON-sofa item (e.g. a table), any sofa/couch/bed in the room is NOT the
  // piece being replaced — the model tends to grab the biggest clear wall and erase the sofa
  // sitting there. Force it to keep the sofa and put the new piece on open floor in front.
  const keepSofaClause = (guided: boolean) => !isSofa
    ? ` IMPORTANT — the room may already contain a sofa, couch, daybed or bed: it is NOT being replaced and MUST stay exactly where it is, fully visible and unchanged in the result. Place the ${productLabel} on open floor IN FRONT OF it — never on top of it, never against the wall behind it, and NEVER erase, shrink, hide or move the sofa/bed to make room.${isChair || adds(guided) ? "" : ` (You may move or remove small chairs only if the ${productLabel} would directly overlap them.)`}`
    : "";
  const refCount = productResized.length;

  console.log(`[Vistoom] position guide: ${drawnIn ? "solid" : markup ? "outline" : "no"}`);

  // A chair copied straight from a front-on shop photo looks pasted in, so it always gets a turn.
  const turnText = `The reference photo may show the ${productLabel} straight from the front: do not copy that view. Turn the real object and draw it as this room's camera sees it: from slightly above, in a three-quarter view with its front, one side and the depth of the seat visible, and all legs standing on the floor in the room's perspective.`;
  const chairText = (guided: boolean) => (guided
    ? `Place the ${productLabel} exactly inside the box drawn over the first image. The BLUE outline is the area of floor it stands on: its feet stand at the corners of that outline. The RED lines are the sides and top of the box: the highest point of the ${productLabel} touches the top. The GREEN arrow lies on the floor and points where the FRONT of the seat faces; the backrest is on the opposite side. Position, angle and size are measured and final. If a chair already stands inside the box, erase it completely and restore the floor behind it. The coloured lines are instructions only: none of them may be visible in the finished photo.`
    : `Place the ${productLabel} on the open floor nearest to the centre of the photo, standing free with clear floor around it, turned about 35 degrees away from the camera. If a full-size chair already stands there, erase it completely and restore the floor behind it.`)
    + ` Every other chair in the room, including children's chairs, stays untouched. ${turnText}`;
  const sofaText =
    `Erase the old ${eraseLabel} completely${sectionalClause} Restore the floor and walls behind it. Then place the ${productLabel} exactly where the outline drawn over the first image shows. The BLUE outline is the area of floor it covers: its outer edges at floor level run along the blue lines on every side and fill the outline from end to end. The RED panels stand upright on the outer back edge of that area: the back of the ${productLabel} stands against them, and its highest point reaches their top edge. A side that has no backrest in the reference photo stays without one. ` +
    `PERSPECTIVE: the outline follows the room's walls and floorboards exactly. Every long straight line of the ${productLabel} (front edge, base, seat seams, top of the back) runs parallel to the blue lines on its own side, so it shares the vanishing points of the walls; do not carry over the perspective of the reference photo. Where furniture or objects in the room stand in front of the outline, they stay and hide that part of the ${productLabel}: do not shorten, shift or turn it to avoid them. Position, angle and size are measured and final, even where the old ${eraseLabel} was larger or smaller. The coloured lines are instructions only: none of them may be visible in the finished photo.`;
  // Shop photos show most tables from the front. The model turns the shape of the table to fit the
  // outline, but left the grain, seams and base the way they are in that photo.
  const seamCount = areaGuide?.seamCount ?? 0;
  const lengthText = (areaGuide?.lengthArrow
    ? ` LENGTH: the GREEN double arrow beside the outline shows which way the LENGTH of the ${productLabel} runs in this room, from one end to the other. Wood grain is fixed to the table and turns with it: grain that runs along the length in the reference photo(s) runs PARALLEL to the green arrow here. Do not copy the direction it has on the page of the reference photo(s).`
    : "") + (seamCount
    ? ` JOINT: the thin MAGENTA ${seamCount === 1 ? "line" : "lines"} inside the red outline ${seamCount === 1 ? "marks the one place" : `mark the ${seamCount} places`} where the top of the ${productLabel} is divided. Draw its real joint, as fine and dark as in the reference photo(s), exactly on ${seamCount === 1 ? "that line, from edge to edge. The top has no other joint" : "those lines, from edge to edge. The top has no other joints"}, whatever direction it has on the page of the reference photo(s).${areaGuide?.seamsAcross ? ` It runs ACROSS the table, so the top consists of exactly ${["two", "three", "four"][seamCount - 1] ?? seamCount + 1} pieces. NO line runs along the LENGTH, in the direction of the green arrow: between the joints and the ends the surface is one unbroken sheet of wood grain.` : ``}`
    : "");
  const baseText = areaGuide?.base
    ? ` BASE: the CYAN outline on the floor, inside the blue one, is the exact area the base of the ${productLabel} covers where it meets the floor. The base is turned together with the top: at floor level it touches all four sides of the cyan outline and nowhere goes beyond it. Draw the side of the base that faces this camera only as wide as the cyan outline is there, even if the reference photo(s) show a wider side of it. Its shape, slant and rounded corners stay as in the reference photo(s).`
    : "";
  // The green arrow and magenta line belong to the outline and are not in the solid drawing.
  const solidText = !drawnIn ? "" :
    `A plain, single-coloured stand-in for the ${productLabel} is already drawn into the first image, exactly where it will stand. Turn this stand-in into the real, photographed ${productLabel} from the reference photo(s). SIZE AND PLACE are measured and final: the edge of the finished top runs exactly along the edge of the drawn top all the way round, also at the end nearest to the camera, and the base stands on exactly the same area of floor. Do not move, turn, enlarge, shrink, lengthen or shorten it. The stand-in only shows size, place, angle and the outline of the top: its flat colour and missing details are not part of the design. Materials, thickness and profile of the edge, the frame under the top, and the exact slant and rounding of the base come from the reference photo(s). Nothing of the flat drawing may remain visible. ` +
    `EDGE: the edge of the top looks the way the reference photo(s) show it, all the way round. Where they show a single edge, it stays single: no second layer below it, and no groove, gap or dark line along it. ` +
    `The SECOND image is the same room before the stand-in was drawn. Use it to see what the drawing covers. ` +
    (adds(true)
      ? `Nothing in this room is removed or replaced: every other piece of furniture stays exactly where it is with everything on it. Anything nearer to the camera than the ${productLabel}, such as a shelf or a plant at the edge of the photo, stays in front of it and hides part of it. `
      : `The ${eraseLabel} that stands in the same place there is replaced: remove it completely with everything on it, also every part that sticks out beside, behind or below the drawing (corners and edges of its top, drawers, frame, legs), and restore the wall, floor and furniture behind it. A ${eraseLabel} standing elsewhere, or cut off by the edge of the photo, stays untouched with everything on it. `) +
    `GRAIN: the faint parallel stripes on the drawn top only show which way its LENGTH runs, from one rounded or short end to the other; they are not lines of the design. Wood grain is fixed to the table and turns with it: grain that runs along the length in the reference photo(s) runs parallel to these stripes here, whatever direction it has on the page there. A top without grain, such as stone or glass, gets none. ` +
    (seamCount ? `JOINTS: the ${seamCount === 1 ? "dark line" : `${seamCount} dark lines`} across the drawn top ${seamCount === 1 ? "is the place of its one real joint" : "are the places of its real joints"}. The finished top has exactly ${seamCount === 1 ? "that one" : "those"} and no other line, above all none along its length.` : `The top has no joint lines.`);
  const positionText = (guided: boolean) => guided && drawnIn ? solidText : isChair ? chairText(guided) : guided && isSofa ? sofaText : guided
    ? (adds(true)
      ? `The ${productLabel} is ADDED to this room: NOTHING is removed or replaced. Any ${eraseLabel} that is already in the photo stays exactly where it is, complete with its legs and frame, everything lying on it and every chair around it, including chairs cut off by the edge of the photo. Where the outline comes close to them or crosses them, the pieces simply stand close together: the new one hides only what is directly behind it, and nothing is moved, shortened or cleared to make room. Anything nearer to the camera than the ${productLabel}, such as a shelf or a plant at the edge of the photo, stays in front of it and hides part of it. `
      : `If a ${eraseLabel} already stands where the outline is, erase it completely, together with everything on it, and restore the floor and furniture behind it. A ${eraseLabel} standing elsewhere, or cut off by the edge of the photo, stays untouched with everything on it. `) +
      `Place the ${productLabel} exactly where the outline drawn over the first image shows. ${areaGuide?.shaped ? `The RED outline is the exact edge of its top surface, at its real height and in its real shape, already drawn in this room's perspective: the edge of the top runs exactly along it all the way round, at the end nearest to the camera too. That end looks much larger than the far one; do not cut it short.` : `The RED outline is the rectangle its top surface fills, at its real height. The top touches all four sides of it.`} The BLUE outline is the area of floor directly below it. Its long side runs along the long sides of the outline, and its base stands centered inside the blue outline. Position, angle and size are measured and final: do not move, rotate, enlarge or shrink it.${baseText}${lengthText} The coloured lines are instructions only: none of them may be visible in the finished photo.`
    : `Replace the existing ${eraseLabel} in the room with the ${productLabel}. Erase the old ${eraseLabel} completely${sectionalClause} and place the ${productLabel} in the same spot — against the same wall, centered on the footprint the old ${eraseLabel} occupied. ORIENTATION: rotate it to match the old ${eraseLabel} exactly — its back flush and parallel to the wall behind it, squared to the room so it runs parallel to that wall and perpendicular to the side walls, aligned with the floorboards and the floor/wall lines. Do NOT angle or twist it out into the room.`;
  const sizeText = (guided: boolean) => guided ? "" : `${dimNote}${scaleNote}`;
  // Customers want to see the product itself, so nothing from the old furniture moves onto it.
  const emptyText = (guided: boolean) => adds(guided)
    ? `EMPTY: show the ${productLabel} clean and empty, as sold, with nothing on it, even if a reference photo shows decorations. Every other piece of furniture keeps everything that is on it, exactly as in the photo.`
    : `EMPTY: show the ${productLabel} clean and empty, as sold. Things that lay or stood directly on the ${eraseLabel} it replaces${isSofa ? " (cushions, blankets, clothes, bags)" : " (vases, cloths, phones, papers, dishes)"} disappear together with it: do not put them on the ${productLabel} or move them anywhere else. This applies ONLY to that one piece: every other piece of furniture keeps everything that is on it, exactly as in the photo${isSofa ? " — for example, a coffee table in front of the sofa keeps its flowers, cloth and small items" : ""}.` +
    (isSofa ? `` : ` If a reference photo shows decorations on the ${productLabel}, leave them out too.`);

  // The model tends to copy the outline of the old sofa (e.g. adds a third side to an L-shape).
  const shapeText = isSofa
    ? ` SHAPE: before drawing, count the sides, seats, back cushions and armrests of the ${productLabel} in the reference photo(s) and note where each one is. The result has exactly those: a straight sofa stays straight, an L-shape keeps exactly two sides and one corner. Never add a chaise, footstool or extra section at either end. The old sofa's shape and size say nothing about the new one: where the old one had a section that the ${productLabel} lacks, show bare floor and wall.`
    : "";

  const closedText = (guided: boolean) => eraseLabel === "table"
    ? ` If this ${productLabel} can be extended, show it CLOSED, at its shortest: no inserted extension panels.` +
      // Turned away from the camera, the model tends to add a second seam along the table.
      (guided && seamCount ? `` : ` SEAMS: before drawing, count the joint lines across the top in the reference photo(s) and note whether each runs across the table (from one long side to the other) or along it (from one end to the other). The result has exactly those lines, in the same place and direction relative to the table itself, however the table is turned in the room. Never add a line, and never divide the top into more panels than the reference photo(s) show; a top without seams stays one unbroken surface.`)
    : "";

  const promptText = (guided: boolean) =>
    `You are editing the FIRST image, a photo of a real room.` +
    (refCount ? ` ${guided && drawnIn ? `The second image is the same room without the drawing.` : ``} The other ${refCount === 1 ? "image is a reference photo" : "images are reference photos"} of a ${productLabel} to place into that room.` : ``) +
    (refCount > 1 ? ` The ${guided && drawnIn ? "third" : "second"} image is its main photo; the ones after it only show the same piece from other angles. Where they differ, follow the main photo.` : ``) +
    (closeUp ? ` The LAST image is not a piece of furniture but a strongly enlarged close-up of the ${productLabel}'s surface, cut from its main photo.` : ``) + `\n\n` +
    positionText(guided) +
    // The photo alone decides how the product looks: descriptions can name the wrong colour, or
    // the original one after the customer picked another. Text is used only without any photo.
    (refCount
      ? ` The reference photo(s) are the ONLY source for the ${productLabel}'s appearance: every part (top, edge, base, legs, upholstery) has exactly the material, colour, shape and proportions seen there, even if its name suggests otherwise. The room's light may tint it, but must not turn it into a different wood or colour. Ignore the background, lighting and camera angle of the reference photo(s). MATERIAL: copy the surface that is really there and never invent one: no squiggles, worm-like marks, curls, embossing or pattern that the reference photo(s) don't show.${closeUp ? ` The close-up shows what it is made of (kind of weave, speckles, grain, sheen, colour). It is much enlarged: in the room the same structure is many times finer, as fine as in the main photo, and only just visible close to the camera. Where it is too fine to see, show an even surface.` : ``}`
      : productDescription ? ` (${productDescription})` : ``) + `\n\n` +
    `${emptyText(guided)}\n\n` +
    `CRITICAL: keep the original room photo as it is otherwise — the SAME camera angle, perspective and framing, the SAME flooring (identical wood-plank/tile DIRECTION, pattern and joints — do not rotate, re-lay or re-render the floor${adds(guided) ? `` : `; where you remove the old ${eraseLabel}, fill with floor that continues the existing planks in the same direction`}), and every other object (walls, window, curtains, artwork, rug, tables, lamps). Keep ${otherTypes} untouched.${keepSofaClause(guided)} Do NOT straighten, zoom or reframe. Things standing next to, in front of or behind the ${productLabel} keep their exact outline, size and position, to the pixel: never shrink, shift, bend or trim them to make room for it; let them overlap it, or let it overlap them, as they would in reality. The one thing that MUST change around the ${productLabel} is light: the floor, rug, walls and furniture near it have to show the shadows and reflections it really causes, as described under LIGHTING.\n\n` +
    `Place exactly ONE ${productLabel} with the same shape and configuration as the reference. STRUCTURE: assemble it correctly with its parts properly stacked and aligned exactly as in the reference — a top or surface must sit CENTERED, level and symmetric directly over its base, pedestal or legs (never shifted, tilted or offset to one side, never floating). Do not duplicate, extend, or reshape it into a larger/L-shaped/sectional arrangement${adds(guided) ? `` : ` even if the old ${eraseLabel} was bigger. If it is smaller than the old furniture, leave the extra as empty floor`}. It stands with its full weight flat on the floor.${shapeText}${closedText(guided)}${sizeText(guided)}\n\n` +
    `LIGHTING: the result must look as if the ${productLabel} was physically standing in the room when this photo was taken — never like a cut-out pasted on top. First work out where the room's light comes from (windows, lamps, ceiling light), how strong and how warm or cool each source is, and which way existing objects cast their shadows. Then light the ${productLabel} with exactly that light: surfaces facing a source are brighter and take on its colour, surfaces facing away and undersides fall into shade. ` +
    `It must cast shadows consistent with the other objects in the photo: a tight dark contact shadow where it touches the floor, a broader soft shadow spreading away from the light, and clearly darker floor underneath it. If the floor is glossy, show its faint blurred reflection there and let it block reflections of the window or lamps behind it. Nearby surfaces pick up a subtle tint of its colour.${adds(guided) ? `` : ` Remove the shadows and reflections of the old ${eraseLabel}.`}\n\n` +
    `PHOTOREALISM: a REAL photograph, not a 3D/CGI render. Reproduce the true materials of the reference photo(s) at their real, fine scale, with natural highlights. Match this photo's own exposure, contrast, white balance, focus softness, lens character and sensor noise, so its edges are exactly as soft as those of the furniture beside it.`;

  const images = [roomResized, ...productResized, ...(closeUp ? [closeUp] : [])];
  // Same proportions as the photo, so nothing is reframed. cropToRatio then trims to exact.
  const size = renderSize(origW, origH, isSofa || isChair);

  const ticket = await beforePicture?.();

  // OpenAI now and then answers "No actionable edit annotations were found" to a perfectly good
  // outline. Try once more, then place without it: a less exact picture beats an error.
  const render = async (): Promise<string> => {
    if (drawnIn) {
      const [room, plain] = await Promise.all([resizeImage(drawnIn, 1536, 1536, 0.92), resizeImage(roomResized, 1024, 1024, 0.88)]);
      return generateImage(promptText(true), [room, plain, ...productResized], size, "medium", { model: PLACEMENT_MODEL, ticket });
    }
    for (let attempt = 1; markup && attempt <= 2; attempt++) {
      try {
        return await generateImage(promptText(true), images, size, "medium", { model: PLACEMENT_MODEL, markup, ticket });
      } catch (err) {
        if (!/edit annotations/i.test(String(err))) throw err;
        console.warn(`[Vistoom] outline not recognised (attempt ${attempt})`);
      }
    }
    return generateImage(promptText(false), images, size, "medium", { model: PLACEMENT_MODEL, ticket });
  };

  // One retry when the furniture can't be found: nothing changed, or it is a different room.
  // Colours are matched for chairs only: a table's wood is too easily confused with the floor.
  const product = isChair && areaGuide && productResized[0]
    ? { photo: await loadImage(productResized[0]), ...areaGuide.area } : undefined;
  let raw = await render();
  let restored = await restoreRoom(raw, origImg, product, areaGuide?.gone);
  if (!restored) {
    console.warn(`[Vistoom] no new furniture found in the picture — retrying once`);
    raw = await render().catch(() => raw);
    restored = await restoreRoom(raw, origImg, product, areaGuide?.gone);
  }

  // Keep the rendered resolution even when the uploaded photo was smaller.
  const keep = Math.max(1, RENDER_LONG_SIDE / Math.max(origW, origH));
  // Sofas: the model's whole picture as it is. A sofa covers so much of the room, often behind other
  // things, that the border with the original photo showed. The comparison above only makes sure
  // there is a new sofa in the picture at all.
  return cropToRatio(isSofa ? raw : restored ?? raw, Math.round(origW * keep), Math.round(origH * keep));
}

/** Puts the original photo back around the furniture. Null when no furniture was found. */
async function restoreRoom(picture: string, original: HTMLImageElement, product?: ProductInPlace, gone?: Guide["gone"]): Promise<string | null> {
  try {
    // Never wider than the picture shown in the end: more would only cost time on a phone.
    const widest = Math.round(original.width * Math.max(1, RENDER_LONG_SIDE / Math.max(original.width, original.height)));
    const canvas = keepRoom(original, await loadImage(picture), product, widest, gone);
    console.log(`[Vistoom] original room restored: ${canvas ? "yes" : "no"}`);
    return canvas ? canvas.toDataURL("image/jpeg", 0.95) : null;
  } catch (err) {
    console.warn("[Vistoom] could not restore the original room", err);
    return picture;
  }
}
