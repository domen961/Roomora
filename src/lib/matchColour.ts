/**
 * Brings the new furniture's colours back to those in the shop's photo. The image model gets them
 * nearly right, but drifts a little towards yellow, or paler, from room to room.
 *
 * Works in Lab, where lightness is separate from colour: only the colour part is moved, so the
 * light, shadows and highlights of the room stay. Each material (leather, wood) is matched to its
 * own colour in the photo, and compared at equal lightness, because shaded parts look duller.
 */

const toLinear = Float32Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
const linear = (v: number) => toLinear[v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v)];
const gamma = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * Math.max(0, v) : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);
const root = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const cube = (t: number) => (t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787);

type Triple = [number, number, number];

export function toLab(r: number, g: number, b: number): Triple {
  const R = linear(r), G = linear(g), B = linear(b);
  const x = root((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = root(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = root((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function toRgb(L: number, a: number, b: number): Triple {
  const fy = (L + 16) / 116;
  const X = 0.95047 * cube(fy + a / 500), Y = cube(fy), Z = 1.08883 * cube(fy - b / 200);
  return [
    gamma(3.2406 * X - 1.5372 * Y - 0.4986 * Z),
    gamma(-0.9689 * X + 1.8758 * Y + 0.0415 * Z),
    gamma(0.0557 * X - 0.204 * Y + 1.057 * Z),
  ];
}

const NEAR = 16;        // how far a colour may be off and still be the same material
const MOST = 9;         // never move a colour further than this; more would mean a wrong match
const STRENGTH = 0.85;  // the rest is the room's own light
const BANDS = 10;       // lightness steps of 10

interface Colours { a: number; b: number; bands: Array<{ a: number; b: number; n: number }> }

const median = (v: number[]) => v.sort((p, q) => p - q)[v.length >> 1];

/** Typical colour per lightness band. */
function bandsOf(points: Triple[]) {
  return Array.from({ length: BANDS }, (_, k) => {
    const own = points.filter((p) => Math.min(BANDS - 1, Math.floor(p[0] / 10)) === k);
    return { a: own.length ? median(own.map((p) => p[1])) : 0, b: own.length ? median(own.map((p) => p[2])) : 0, n: own.length };
  });
}

/** Main colours of a product photo on a white background. Empty for any other kind of photo. */
export function productColours(rgb: Float32Array, w: number, h: number): Colours[] {
  const white = (i: number) => Math.min(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]) > 232;
  let edge = 0, blank = 0;
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { edge++; if (white(y * w + x)) blank++; }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { edge++; if (white(y * w + x)) blank++; }
  if (blank < edge * 0.8) return [];

  const points: Triple[] = [];
  for (let i = 0; i < w * h; i++) {
    if (white(i)) continue;
    const p = toLab(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
    if (p[0] > 78 && Math.hypot(p[1], p[2]) < 6) continue;   // soft shadow on the white background
    points.push(p);
  }
  const found: Colours[] = [];
  let rest = points;
  while (found.length < 3 && rest.length > points.length * 0.1 && rest.length > 200) {
    const count = new Map<string, number>();
    for (const p of rest) { const k = `${Math.round(p[1] / 5)},${Math.round(p[2] / 5)}`; count.set(k, (count.get(k) ?? 0) + 1); }
    const [a0, b0] = [...count].reduce((m, c) => (c[1] > m[1] ? c : m))[0].split(",").map((v) => +v * 5);
    const own = rest.filter((p) => Math.hypot(p[1] - a0, p[2] - b0) < NEAR);
    rest = rest.filter((p) => Math.hypot(p[1] - a0, p[2] - b0) >= NEAR);
    if (own.length < points.length * 0.1) break;
    found.push({ a: median(own.map((p) => p[1])), b: median(own.map((p) => p[2])), bands: bandsOf(own) });
  }
  return found;
}

/**
 * How far to move each pixel's colour: two numbers per pixel. `room` is the customer's photo,
 * `picture` the generated one in matching tones, `inside` the area of the new furniture.
 */
export function colourShift(
  colours: Colours[], room: Float32Array, picture: Float32Array, inside: Float32Array,
): Float32Array | null {
  const n = inside.length, shift = new Float32Array(n * 2), which = new Int8Array(n).fill(-1);
  const groups: Triple[][] = colours.map(() => []);
  for (let i = 0; i < n; i++) {
    if (inside[i] < 0.9) continue;
    const p = toLab(picture[i * 3], picture[i * 3 + 1], picture[i * 3 + 2]);
    const o = toLab(room[i * 3], room[i * 3 + 1], room[i * 3 + 2]);
    // Same colour as before, only darker: that is the furniture's shadow on the room.
    if (p[0] <= o[0] + 2 && Math.hypot(p[1] - o[1] * (p[0] / Math.max(1, o[0])), p[2] - o[2] * (p[0] / Math.max(1, o[0]))) < 7) continue;
    let best = NEAR;
    colours.forEach((c, k) => {
      const d = Math.hypot(p[1] - c.a, p[2] - c.b);
      if (d < best) { best = d; which[i] = k; }
    });
    if (which[i] >= 0) groups[which[i]].push(p);
  }
  const all = groups.reduce((s, g) => s + g.length, 0);
  const moves = colours.map((c, k) => {
    if (groups[k].length < 150 || groups[k].length < all * 0.1) return [0, 0];
    const bands = bandsOf(groups[k]);
    let a = 0, b = 0, sum = 0;
    bands.forEach((band, j) => {
      const weight = Math.min(band.n / groups[k].length, 0.4) * (c.bands[j].n > 40 ? 1 : 0);
      a += weight * (c.bands[j].a - band.a); b += weight * (c.bands[j].b - band.b); sum += weight;
    });
    if (sum < 0.3) return [0, 0];
    const scale = STRENGTH * Math.min(1, MOST / Math.max(1e-6, Math.hypot(a / sum, b / sum))) / sum;
    return [a * scale, b * scale];
  });
  if (moves.every(([a, b]) => Math.hypot(a, b) < 1)) return null;
  console.log(`[Vistoom] colour correction: ${moves.map(([a, b]) => `${a.toFixed(1)}/${b.toFixed(1)}`).join(", ")}`);
  for (let i = 0; i < n; i++) if (which[i] >= 0) {
    shift[i * 2] = moves[which[i]][0];
    shift[i * 2 + 1] = moves[which[i]][1];
  }
  return shift;
}
