/**
 * Puts the customer's own photo back everywhere except around the new furniture.
 *
 * The image model redraws the whole picture, so other things in the room change a little each
 * time: a sofa's armrest gets narrower, small items disappear. Its masks are only hints. So the
 * result is compared with the original photo, the area that belongs to the furniture (the new
 * piece, the place of the old one, and shadows) is kept, and every other pixel is the original.
 *
 * Known limit: a thing touching the furniture that the model changed too counts as part of it.
 */

import { colourShift, productColours, toLab, toRgb } from "./matchColour";

/** Colours as 0–255 numbers, three per pixel. */
export interface Pixels { width: number; height: number; rgb: Float32Array }

export interface RoomMask {
  width: number;
  height: number;
  alpha: Float32Array;   // 1 = generated picture, 0 = original photo
  tone:  Float32Array;   // what to add to the generated colours to match the original's, 3 per pixel
}

/** Averages over a square, three times, which is close to a Gaussian blur. */
function blur(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  let a = src, b = new Float32Array(src.length);
  const pass = (from: Float32Array, to: Float32Array, lines: number, len: number, step: number, lineStep: number) => {
    for (let l = 0; l < lines; l++) {
      const at = l * lineStep;
      let sum = 0;
      for (let i = -radius; i <= radius; i++) sum += from[at + Math.min(len - 1, Math.max(0, i)) * step];
      for (let i = 0; i < len; i++) {
        to[at + i * step] = sum / (2 * radius + 1);
        sum += from[at + Math.min(len - 1, i + radius + 1) * step] - from[at + Math.max(0, i - radius) * step];
      }
    }
  };
  for (let k = 0; k < 3; k++) {
    pass(a, b, h, w, 1, w);
    const c = k === 0 ? new Float32Array(src.length) : a;
    pass(b, c, w, h, w, 1);
    a = c;
    b = k === 0 ? new Float32Array(src.length) : b;
  }
  return a;
}

/** Largest (or smallest) value within `radius` pixels. */
function spread(src: Uint8Array, w: number, h: number, radius: number, grow: boolean): Uint8Array {
  const f = new Float32Array(src.length);
  // Distance by two sweeps is exact enough here and does not depend on the radius.
  const far = 1e6, hit = grow ? 1 : 0;
  for (let i = 0; i < src.length; i++) f[i] = src[i] === hit ? 0 : far;
  const relax = (i: number, j: number, d: number) => { if (f[j] + d < f[i]) f[i] = f[j] + d; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (x) relax(i, i - 1, 1);
    if (y) { relax(i, i - w, 1); if (x) relax(i, i - w - 1, 1.41); if (x < w - 1) relax(i, i - w + 1, 1.41); }
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    if (x < w - 1) relax(i, i + 1, 1);
    if (y < h - 1) { relax(i, i + w, 1); if (x < w - 1) relax(i, i + w + 1, 1.41); if (x) relax(i, i + w - 1, 1.41); }
  }
  const out = new Uint8Array(src.length);
  for (let i = 0; i < out.length; i++) out[i] = (f[i] <= radius) === grow ? 1 : 0;
  return out;
}

/** Numbers the connected areas. Returns the number per pixel (0 = none) and a weight per area. */
function areas(on: Uint8Array, w: number, weight: Float32Array) {
  const label = new Int32Array(on.length), weights = [0], sizes = [0], stack: number[] = [];
  for (let s = 0; s < on.length; s++) {
    if (!on[s] || label[s]) continue;
    const n = weights.length;
    let sum = 0, size = 0;
    label[s] = n; stack.push(s);
    while (stack.length) {
      const i = stack.pop()!, x = i % w;
      sum += weight[i]; size++;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (j >= 0 && j < on.length && on[j] && !label[j]) { label[j] = n; stack.push(j); }
    }
    weights.push(sum); sizes.push(size);
  }
  return { label, weights, sizes };
}

/** Fills gaps smaller than this share of the picture. */
function fillHoles(on: Uint8Array, w: number, h: number, share: number): Uint8Array {
  const gaps = areas(Uint8Array.from(on, (v) => (v ? 0 : 1)), w, new Float32Array(on.length));
  return Uint8Array.from(on, (v, i) => (v || gaps.sizes[gaps.label[i]] < w * h * share ? 1 : 0));
}

/**
 * The overall tint of the generated picture: per colour an offset that may drift slowly from side
 * to side and top to bottom. Deliberately simple; a finer match would hide real changes, such as
 * a grey sofa in the place of a dark green one.
 */
function overallTone(a: Pixels, b: Pixels, same: Float32Array): Float32Array {
  const { width: w, height: h } = a, tone = new Float32Array(w * h * 3);
  for (let k = 0; k < 3; k++) {
    // Least squares for offset, x and y: a small system, solved directly.
    const m = [[1e-3, 0, 0, 0], [0, 1e-3, 0, 0], [0, 0, 1e-3, 0]];
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      const i = y * w + x;
      if (!same[i]) continue;
      const v = [1, x / w - 0.5, y / h - 0.5], d = a.rgb[i * 3 + k] - b.rgb[i * 3 + k];
      for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) m[r][c] += v[r] * v[c]; m[r][3] += v[r] * d; }
    }
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let j = c; j < 4; j++) m[r][j] -= f * m[c][j];
    }
    const [o, sx, sy] = [0, 1, 2].map((r) => m[r][3] / m[r][r]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
      tone[(y * w + x) * 3 + k] = o + sx * (x / w - 0.5) + sy * (y / h - 0.5);
  }
  return tone;
}

/** How the colours differ around the furniture, judged by what didn't change there. */
function localTone(a: Pixels, b: Pixels, same: Float32Array): Float32Array {
  const { width: w, height: h } = a, n = w * h, tone = new Float32Array(n * 3);
  const near = Math.round(w * 0.03), wide = Math.round(w * 0.15);
  const wNear = blur(same, w, h, near), wWide = blur(same, w, h, wide);
  for (let k = 0; k < 3; k++) {
    const diff = new Float32Array(n);
    let total = 0, count = 0;
    for (let i = 0; i < n; i++) {
      diff[i] = same[i] * (a.rgb[i * 3 + k] - b.rgb[i * 3 + k]);
      total += diff[i]; count += same[i];
    }
    const mean = count ? total / count : 0;
    const dNear = blur(diff, w, h, near), dWide = blur(diff, w, h, wide);
    for (let i = 0; i < n; i++) {
      const far = (dWide[i] + 0.02 * mean) / (wWide[i] + 0.02);
      tone[i * 3 + k] = (dNear[i] + 0.1 * far) / (wNear[i] + 0.1);
    }
  }
  return tone;
}

/** Difference per pixel. Looks one step around, because edges move by a pixel in every render. */
function differences(a: Pixels, b: Pixels, tone: Float32Array): Float32Array {
  const { width: w, height: h } = a, out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let best = 255;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const j = Math.min(h - 1, Math.max(0, y + dy)) * w + Math.min(w - 1, Math.max(0, x + dx));
      let d = 0;
      for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(a.rgb[j * 3 + k] - b.rgb[i * 3 + k] - tone[i * 3 + k]));
      if (d < best) best = d;
    }
    // A small difference between two dark colours is as visible as a big one between bright ones.
    const light = Math.max(a.rgb[i * 3], a.rgb[i * 3 + 1], a.rgb[i * 3 + 2]);
    out[i] = best * (1 + Math.max(0, 1 - light / 110));
  }
  return out;
}

/** Where both pictures have a clear pattern, but not the same one. */
function patternChanged(a: Pixels, b: Pixels): Uint8Array {
  const { width: w, height: h } = a, n = w * h, r = 4;
  const grey = (p: Pixels) => {
    const v = new Float32Array(n);
    for (let i = 0; i < n; i++) v[i] = 0.3 * p.rgb[i * 3] + 0.6 * p.rgb[i * 3 + 1] + 0.1 * p.rgb[i * 3 + 2];
    const smooth = blur(v, w, h, 1), base = blur(v, w, h, r);
    return v.map((_, i) => smooth[i] - base[i]);
  };
  const A = grey(a), B = grey(b);
  const aa = blur(A.map((v) => v * v), w, h, r), bb = blur(B.map((v) => v * v), w, h, r), ab = blur(A.map((v, i) => v * B[i]), w, h, r);
  return Uint8Array.from(ab, (v, i) => (aa[i] > 1 && bb[i] > 1 && v < 0.45 * Math.sqrt(aa[i] * bb[i]) ? 1 : 0));
}

const CHANGED = 24;   // clearly different
const TINTED  = 13;   // soft edge of a shadow, only next to something clearly different
const FAINT   = 8;    // hardly visible, only where the old furniture was

const within = (outline: Array<{ x: number; y: number }>, x: number, y: number) => {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i], b = outline[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};

/**
 * Finds the area that belongs to the furniture. Both pictures must have the same size; about
 * 768 px wide is enough. Null when nothing, or nearly everything, changed. `ownColour`: the
 * furniture's colour is set separately, so inside only the brightness is matched. `gone`: where the
 * old furniture was, as shares of the picture.
 */
export function findFurniture(original: Pixels, generated: Pixels, ownColour = false, gone?: Array<{ x: number; y: number }>): RoomMask | null {
  const { width: w, height: h } = original, n = w * h;

  // Colours first: what looks changed depends on the overall tint, and the other way round.
  let same: Float32Array = new Float32Array(n).fill(1), tone = overallTone(original, generated, same), diff = differences(original, generated, tone);
  for (let k = 0; k < 4; k++) {
    same = Float32Array.from(diff, (d) => (d < CHANGED ? 1 : 0));
    tone = overallTone(original, generated, same);
    diff = differences(original, generated, tone);
  }
  const smooth = blur(diff, w, h, 1);

  // Clearly changed areas; gaps inside the furniture are closed first.
  const gap = Math.round(w * 0.012);
  let on: Uint8Array = Uint8Array.from(smooth, (d) => (d > CHANGED ? 1 : 0));
  on = spread(spread(on, w, h, gap, true), w, h, gap, false);
  on = fillHoles(on, w, h, 0.02);
  const { label, weights } = areas(on, w, smooth);
  if (weights.length < 2) return null;

  // The biggest change is the furniture. Other big ones are parts of it, cut off by something
  // standing in front (54% in a test with a sofa behind a table). The rest is damage to the room,
  // which stayed below 9% in the same tests.
  const least = Math.max(...weights) * 0.25;
  let mine: Uint8Array = Uint8Array.from(label, (l) => (l && weights[l] >= least ? 1 : 0));

  // Add the soft edge of its shadow, but not far: weak differences run through the whole room.
  const reach = spread(mine, w, h, Math.round(w * 0.05), true);
  const soft  = blur(diff, w, h, 3);
  const weak  = Uint8Array.from(soft, (d, i) => (mine[i] || (reach[i] && d > TINTED) ? 1 : 0));
  const joined = areas(weak, w, smooth);
  const own = new Set(joined.label.filter((l, i) => l && mine[i]));
  mine = Uint8Array.from(joined.label, (l) => (own.has(l) ? 1 : 0));

  mine = fillHoles(mine, w, h, 0.02);

  // Where old and new have nearly the same colour (a dark blanket, a dark sofa) the change leaves a
  // bay in the shape. There the pattern gives it away: it no longer matches the original.
  let size = 0;
  for (let i = 0; i < n; i++) size += mine[i];
  const bay = Math.round(0.15 * Math.sqrt(size));
  const closed = spread(spread(mine, w, h, bay, true), w, h, bay, false);
  const other = patternChanged(original, generated);
  mine = Uint8Array.from(mine, (m, i) => (m || (closed[i] && other[i]) ? 1 : 0));
  mine = fillHoles(spread(spread(mine, w, h, 4, true), w, h, 4, false), w, h, 0.02);

  // Thin scraps right beside it, such as a twig of a removed bouquet, go as well.
  const beside = spread(mine, w, h, Math.round(w * 0.025), true);
  const scraps = spread(Uint8Array.from(mine, (m, i) => {
    if (m || !beside[i]) return 0;
    // Compared spot by spot: looking one step around, as above, would miss anything this thin.
    let d = 0;
    for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(original.rgb[i * 3 + k] - generated.rgb[i * 3 + k] - tone[i * 3 + k]));
    return d > TINTED ? 1 : 0;
  }), w, h, 3, true);
  mine = Uint8Array.from(mine, (m, i) => (m || scraps[i] ? 1 : 0));

  // The old furniture must not come back. Where it had nearly the colour of what is behind it, such
  // as a cream table before a cream wall, the comparison above took its edges for unchanged.
  if (gone && gone.length > 2) {
    const left = Uint8Array.from(mine, (m, i) => (m || (diff[i] > FAINT && within(gone, ((i % w) + 0.5) / w, (Math.floor(i / w) + 0.5) / h)) ? 1 : 0));
    const shut = spread(spread(left, w, h, 4, true), w, h, 4, false);
    mine = fillHoles(Uint8Array.from(left, (l, i) => (l || shut[i] ? 1 : 0)), w, h, 0.02);
  }

  let count = 0;
  for (let i = 0; i < n; i++) count += mine[i];
  if (count < n * 0.003 || count > n * 0.75) return null;

  const feather = Math.max(2, Math.round(w * 0.004));
  const wider = spread(mine, w, h, feather * 2, true);
  const alpha = blur(Float32Array.from(wider), w, h, feather);
  // Colour match again, now ignoring everything that belongs to the furniture.
  // At the edge it follows the spots nearby, so no seam shows. Further inside it is the average of
  // the whole picture: a warmer picture has a warmer floor under the table too, which would stand
  // out as a patch against the original floor.
  const same2 = Float32Array.from(diff, (d, i) => (mine[i] || d > CHANGED ? 0 : 1));
  const local = localTone(original, generated, same2), rim = blur(Float32Array.from(mine), w, h, Math.round(w * 0.012));
  const mean = [0, 0, 0];
  let known = 0;
  for (let i = 0; i < n; i++) if (same2[i]) { known++; for (let k = 0; k < 3; k++) mean[k] += original.rgb[i * 3 + k] - generated.rgb[i * 3 + k]; }
  const lighter = known ? (0.3 * mean[0] + 0.6 * mean[1] + 0.1 * mean[2]) / known : 0;
  tone = local.map((v, i) => {
    const deep = Math.min(1, Math.max(0, rim[(i / 3) | 0] * 2 - 1));   // 0 at the edge, 1 inside
    return v * (1 - deep) + (ownColour || !known ? lighter : mean[i % 3] / known) * deep;
  });
  return { width: w, height: h, alpha, tone };
}

const WORK_WIDTH = 768;

function readPixels(img: CanvasImageSource, w: number, h: number): Pixels {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data, rgb = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) rgb[i * 3 + k] = data[i * 4 + k];
  return { width: w, height: h, rgb };
}

/** The furniture as one piece: loose patches (floor of a similar colour) go, gaps are closed. */
function solidShape(on: Uint8Array, w: number, h: number): Uint8Array {
  const thin = Math.max(2, Math.round(w * 0.005)), one = new Float32Array(on.length).fill(1);
  const core = spread(spread(on, w, h, 1, true), w, h, 1 + thin, false);
  const { label, weights } = areas(core, w, one);
  if (weights.length < 2) return on;
  const main = weights.indexOf(Math.max(...weights));
  const body = Uint8Array.from(label, (l) => (l === main ? 1 : 0));
  // Grow back over what was there before, so that legs and edges return.
  const reach = spread(body, w, h, Math.round(w * 0.03), true);
  const joined = areas(Uint8Array.from(on, (v, i) => (body[i] || (v && reach[i]) ? 1 : 0)), w, one);
  const keep = joined.label[body.indexOf(1)];
  const shape = Uint8Array.from(joined.label, (l) => (l === keep ? 1 : 0));
  return fillHoles(spread(spread(shape, w, h, thin, true), w, h, thin, false), w, h, 0.02);
}

/** The shop's photo, and where the furniture stands as shares of the picture's width and height. */
export interface ProductInPlace { photo: HTMLImageElement; left: number; top: number; right: number; bottom: number }

/** Colour correction for the furniture, evened out so that no single pixels stand out. */
function furnitureShift(room: Pixels, picture: Pixels, mask: RoomMask, product: ProductInPlace) {
  const { width: w, height: h } = room, n = w * h;
  const pw = Math.min(400, product.photo.width), ph = Math.max(1, Math.round((pw * product.photo.height) / product.photo.width));
  const colours = productColours(readPixels(product.photo, pw, ph).rgb, pw, ph);
  if (!colours.length) return null;
  const toned = picture.rgb.map((v, i) => v + mask.tone[i]);
  const inside = mask.alpha.map((v, i) => {
    const x = (i % w) / w, y = Math.floor(i / w) / h;
    return x >= product.left && x <= product.right && y >= product.top && y <= product.bottom ? v : 0;
  });
  const shift = colourShift(colours, room.rgb, toned, inside);
  if (!shift) return null;
  const own = solidShape(Uint8Array.from(mask.alpha, (_, i) => (shift[i * 2] || shift[i * 2 + 1] ? 1 : 0)), w, h);
  const known = new Float32Array(n), a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) if (own[i] && (shift[i * 2] || shift[i * 2 + 1])) {
    a[i] = shift[i * 2]; b[i] = shift[i * 2 + 1]; known[i] = 1;
  }
  // Gaps inside the shape take the correction of the parts around them.
  const wide = Math.round(w * 0.02), A = blur(a, w, h, wide), B = blur(b, w, h, wide), K = blur(known, w, h, wide);
  const edge = blur(Float32Array.from(own), w, h, 1);
  for (let i = 0; i < n; i++) {
    const near = known[i] ? [a[i], b[i]] : K[i] > 0.02 ? [A[i] / K[i], B[i] / K[i]] : [0, 0];
    a[i] = near[0] * edge[i]; b[i] = near[1] * edge[i];
  }
  return { a, b };
}

/**
 * The generated picture with the original photo restored around the furniture, or null. With the
 * shop's photo, the furniture's colours are matched to it too.
 */
export function keepRoom(
  original: HTMLImageElement, generated: HTMLImageElement, product?: ProductInPlace, widest = Infinity,
  gone?: Array<{ x: number; y: number }>,
): HTMLCanvasElement | null {
  // The photo's exact proportions; the generated picture can be off by a few pixels.
  const W = Math.min(generated.width, widest), H = Math.round((W * original.height) / original.width);
  const w = Math.min(WORK_WIDTH, W), h = Math.round((w * H) / W);
  const room = readPixels(original, w, h), picture = readPixels(generated, w, h);
  const mask = findFurniture(room, picture, !!product, gone);
  if (!mask) return null;
  const shift = product ? furnitureShift(room, picture, mask, product) : null;

  const a = readPixels(original, W, H), b = readPixels(generated, W, H);
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!, out = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const fy = Math.max(0, Math.min(h - 1.001, ((y + 0.5) * h) / H - 0.5)), y0 = Math.floor(fy), ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(w - 1.001, ((x + 0.5) * w) / W - 0.5)), x0 = Math.floor(fx), tx = fx - x0;
      const i = y0 * w + x0, p = y * W + x;
      const mix = (v: Float32Array, step: number, k: number) =>
        (v[i * step + k] * (1 - tx) + v[(i + 1) * step + k] * tx) * (1 - ty) +
        (v[(i + w) * step + k] * (1 - tx) + v[(i + w + 1) * step + k] * tx) * ty;
      const alpha = mix(mask.alpha, 1, 0);
      if (alpha < 0.004) {
        for (let k = 0; k < 3; k++) out.data[p * 4 + k] = a.rgb[p * 3 + k];
      } else {
        let made = [0, 1, 2].map((k) => b.rgb[p * 3 + k] + mix(mask.tone, 3, k));
        const da = shift ? mix(shift.a, 1, 0) : 0, db = shift ? mix(shift.b, 1, 0) : 0;
        if (Math.abs(da) + Math.abs(db) > 0.2) {
          const [L, ca, cb] = toLab(made[0], made[1], made[2]);
          // Very dark and very bright spots hardly show the material's own colour.
          const part = Math.min(1, L / 25, Math.max(0, (100 - L) / 30));
          made = toRgb(L, ca + da * part, cb + db * part);
        }
        for (let k = 0; k < 3; k++) out.data[p * 4 + k] = a.rgb[p * 3 + k] * (1 - alpha) + made[k] * alpha;
      }
      out.data[p * 4 + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return canvas;
}
