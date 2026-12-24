/**
 * Keeps things that stand in front of the furniture (a coffee table, a child's chair, slippers)
 * exactly as they are in the customer's photo.
 *
 * The image model can't leave such things alone: it redraws them slightly moved or changed. So it
 * draws the room without them, and here they are cut out of the original photo and put back on
 * top. Their rough outlines come from an AI reading. Each side is moved onto the real edge as one
 * straight line, and round parts as one smooth curve, so the cut is as clean as with a pen tool.
 */

import { areas, blur, spread, type Pixels } from "./keepRoom";
import type { Point } from "./placementGuide";

/** Positions are shares (0–1) of the photo's width and height. */
export interface FrontPart {
  name: string; see_through: boolean;
  /** Around the whole thing. */
  outline: Point[];
  /** Gaps inside the outline that show what is behind, such as between the legs of a table. */
  openings?: Point[][];
}
export interface FrontObjects {
  parts: FrontPart[];
  /** Outlines of the old furniture with everything on it. */
  old: Point[][];
  /** Around the place of the new furniture, when it was worked out. */
  fresh?: Point[];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** How much of each pixel lies inside an outline (0–1), added to `into` where it is more. */
function fill(into: Float32Array, w: number, h: number, outline: Point[]) {
  const rows = 4;
  const y0 = Math.max(0, Math.floor(Math.min(...outline.map((p) => p.y)))), y1 = Math.min(h - 1, Math.ceil(Math.max(...outline.map((p) => p.y))));
  for (let y = y0; y <= y1; y++) {
    const line = new Float32Array(w);
    for (let r = 0; r < rows; r++) {
      const c = y + (r + 0.5) / rows, cuts: number[] = [];
      for (let i = 0; i < outline.length; i++) {
        const a = outline[i], b = outline[(i + 1) % outline.length];
        if ((a.y <= c) !== (b.y <= c)) cuts.push(a.x + ((c - a.y) / (b.y - a.y)) * (b.x - a.x));
      }
      cuts.sort((s, t) => s - t);
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        const from = clamp(cuts[i], 0, w), to = clamp(cuts[i + 1], 0, w);
        for (let x = Math.floor(from); x < to; x++) line[x] += (Math.min(to, x + 1) - Math.max(from, x)) / rows;
      }
    }
    for (let x = 0; x < w; x++) if (line[x] > into[y * w + x]) into[y * w + x] = Math.min(1, line[x]);
  }
}

/** Moves a rough outline (in pixels) onto the edges in the photo. `slack` is how far off it may be. */
function snap(photo: Pixels, outline: Point[], slack: number, covered: (p: Point) => boolean): Point[] {
  const { width: w, height: h, rgb } = photo;
  let p = outline.filter((q, i) => { const o = outline[(i + 1) % outline.length]; return Math.hypot(o.x - q.x, o.y - q.y) > 1.5; });
  if (p.length < 3) return outline;
  const area = p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a.x * b.y - b.x * a.y; }, 0);
  if (area < 0) p = p.slice().reverse();   // so that (dy, -dx) always points outwards

  const at = (x: number, y: number, k: number) => {
    const X = clamp(x, 0, w - 1.001), Y = clamp(y, 0, h - 1.001), x0 = Math.floor(X), y0 = Math.floor(Y), tx = X - x0, ty = Y - y0, i = (y0 * w + x0) * 3 + k;
    return (rgb[i] * (1 - tx) + rgb[i + 3] * tx) * (1 - ty) + (rgb[i + w * 3] * (1 - tx) + rgb[i + w * 3 + 3] * tx) * ty;
  };
  /** How clearly an edge runs through a point, 0–1. */
  const edge = (x: number, y: number, nx: number, ny: number) => {
    let d = 0;
    for (let k = 0; k < 3; k++) {
      const out = at(x + nx * 1.5, y + ny * 1.5, k) + at(x + nx * 2.5, y + ny * 2.5, k), inn = at(x - nx * 1.5, y - ny * 1.5, k) + at(x - nx * 2.5, y - ny * 2.5, k);
      d += ((out - inn) / 2) ** 2;
    }
    // The outer edge counts, not one inside it such as the rim of a board: beyond it nothing changes.
    let more = 0;
    for (let k = 0; k < 3; k++) more += (at(x + nx * 2.5, y + ny * 2.5, k) - at(x + nx * 7, y + ny * 7, k)) ** 2;
    return Math.max(0, Math.min(1, Math.sqrt(d) / 60) - 0.35 * Math.min(1, Math.sqrt(more) / 60));
  };
  const near = (o: number) => 0.35 + 0.65 * Math.exp(-((o / (slack * 0.6)) ** 2));
  const onBorder = (a: Point, b: Point) => [a.x + b.x < 6, a.y + b.y < 6, a.x + b.x > 2 * w - 6, a.y + b.y > 2 * h - 6].some(Boolean);
  const S = Math.round(slack);

  /** One straight side: both ends move across it independently. */
  const straight = (a: Point, b: Point): [Point, Point] => {
    const len = Math.hypot(b.x - a.x, b.y - a.y), nx = (b.y - a.y) / len, ny = -(b.x - a.x) / len;
    if (onBorder(a, b)) return [a, b];
    const count = clamp(Math.round(len / 3), 5, 80), spots: number[] = [];
    // The ends can belong to a neighbouring side, and pieces next to another part have no edge to find.
    for (let i = 0; i < count; i++) {
      const t = 0.06 + (0.88 * i) / (count - 1), q = { x: a.x + (b.x - a.x) * t + nx * slack * 0.8, y: a.y + (b.y - a.y) * t + ny * slack * 0.8 };
      if (!covered(q)) spots.push(t);
    }
    const move = (s: number, e: number): [Point, Point] => [{ x: a.x + nx * s, y: a.y + ny * s }, { x: b.x + nx * e, y: b.y + ny * e }];
    if (spots.length < count * 0.25) return move(3, 3);
    const table = spots.map((t) => {
      const row = new Float32Array(2 * S + 1);
      for (let o = -S; o <= S; o++) row[o + S] = edge(a.x + (b.x - a.x) * t + nx * o, a.y + (b.y - a.y) * t + ny * o, nx, ny) * near(o);
      return row;
    });
    let best = -1, s = 0, e = 0;
    const tilt = Math.min(2 * S, Math.max(2, Math.round(len * 0.12)));   // a short side can't turn much
    for (let i = -S; i <= S; i++) for (let j = Math.max(-S, i - tilt); j <= Math.min(S, i + tilt); j++) {
      let sum = 0;
      for (let q = 0; q < spots.length; q++) sum += table[q][Math.round(i + (j - i) * spots[q]) + S];
      sum -= Math.abs(i - j) * spots.length * 0.001;
      if (sum > best) { best = sum; s = i; e = j; }
    }
    return best / spots.length < 0.06 ? [a, b] : move(s, e);
  };

  /** A round stretch: slides over the edge while staying smooth. */
  const round = (points: Point[], closed: boolean): Point[] => {
    const line: Point[] = [], n = points.length, get = (i: number) => (closed ? points[(i + n) % n] : points[clamp(i, 0, n - 1)]);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)], steps = Math.max(1, Math.round(Math.hypot(c.x - b.x, c.y - b.y) / 3));
      for (let q = 0; q < steps; q++) {
        const t = q / steps, f = (A: number, B: number, C: number, D: number) => 0.5 * (2 * B + (C - A) * t + (2 * A - 5 * B + 4 * C - D) * t * t + (3 * B - A - 3 * C + D) * t * t * t);
        line.push({ x: f(a.x, b.x, c.x, d.x), y: f(a.y, b.y, c.y, d.y) });
      }
    }
    if (!closed) line.push(points[n - 1]);
    const m = line.length, wide = 2 * S + 1;
    const normals = line.map((_, i) => {
      const a = closed ? line[(i - 2 + m) % m] : line[Math.max(0, i - 2)], b = closed ? line[(i + 2) % m] : line[Math.min(m - 1, i + 2)];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: (b.y - a.y) / len, y: -(b.x - a.x) / len };
    });
    let score = new Float32Array(wide);
    const back: Int16Array[] = [];
    // A closed curve goes round once more, so that its end meets its start.
    const total = closed ? m + Math.min(m, 30) : m;
    for (let q = 0; q < total; q++) {
      const i = q % m, c = line[i], g = normals[i], next = new Float32Array(wide), from = new Int16Array(wide);
      const hidden = covered({ x: c.x + g.x * slack * 0.8, y: c.y + g.y * slack * 0.8 }) || onBorder(c, c);
      for (let o = 0; o < wide; o++) {
        let top = -1e9;
        for (let v = Math.max(0, o - 2); v <= Math.min(wide - 1, o + 2); v++) {
          const value = score[v] - 0.07 * (v - o) ** 2;
          if (value > top) { top = value; from[o] = v; }
        }
        next[o] = top + (hidden ? 0.1 * near(o - S) : edge(c.x + g.x * (o - S), c.y + g.y * (o - S), g.x, g.y) * near(o - S));
      }
      score = next; back.push(from);
    }
    let o = score.indexOf(Math.max(...score));
    const offs = new Float32Array(m);
    for (let q = total - 1; q >= 0; q--) { offs[q % m] = o - S; o = back[q][o]; }
    for (let k = 0; k < 6; k++) {
      const old = offs.slice();
      for (let i = 0; i < m; i++) offs[i] = (old[closed ? (i - 1 + m) % m : Math.max(0, i - 1)] + 2 * old[i] + old[closed ? (i + 1) % m : Math.min(m - 1, i + 1)]) / 4;
    }
    return line.map((c, i) => ({ x: c.x + normals[i].x * offs[i], y: c.y + normals[i].y * offs[i] }));
  };

  // Corners split the outline into sides; between two corners it is either straight or round.
  const n = p.length, corner = p.map((c, i) => {
    const a = p[(i - 1 + n) % n], b = p[(i + 1) % n];
    let turn = Math.abs(Math.atan2(b.y - c.y, b.x - c.x) - Math.atan2(c.y - a.y, c.x - a.x));
    if (turn > Math.PI) turn = 2 * Math.PI - turn;
    return turn > 0.75;
  });
  const first = corner.indexOf(true);
  if (first < 0) return round(p, true);
  const sides: Point[][] = [];
  let run = [p[first]];
  for (let q = 1; q <= n; q++) {
    const i = (first + q) % n;
    run.push(p[i]);
    if (corner[i]) { sides.push(run.length === 2 ? straight(run[0], run[1]) : round(run, false)); run = [p[i]]; }
  }
  const result: Point[] = [];
  sides.forEach((side, i) => {
    const next = sides[(i + 1) % sides.length], a = side[side.length - 2], b = side[side.length - 1], c = next[0], d = next[1];
    const cross = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
    const t = cross ? ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / cross : NaN;
    const meet = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    result.push(...side.slice(1, -1));
    if (Number.isFinite(t) && Math.hypot(meet.x - b.x, meet.y - b.y) < slack * 2 && Math.hypot(meet.x - c.x, meet.y - c.y) < slack * 2) result.push(meet);
    else result.push(b, c);
  });
  return result;
}

/** The main colours of some pixels (k-means), leaving out rare ones. */
function palette(rgb: Float32Array, spots: number[], count: number): number[][] {
  const pick = spots.filter((_, i) => i % Math.max(1, Math.floor(spots.length / 6000)) === 0);
  if (!pick.length) return [];
  let c = Array.from({ length: count }, (_, q) => { const i = pick[Math.floor(((q + 0.5) * pick.length) / count)]; return [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]]; });
  let size: number[] = [];
  for (let round = 0; round < 10; round++) {
    const sum = c.map(() => [0, 0, 0, 0]);
    for (const i of pick) {
      let best = 1e9, at = 0;
      c.forEach((m, q) => { const d = (rgb[i * 3] - m[0]) ** 2 + (rgb[i * 3 + 1] - m[1]) ** 2 + (rgb[i * 3 + 2] - m[2]) ** 2; if (d < best) { best = d; at = q; } });
      for (let k = 0; k < 3; k++) sum[at][k] += rgb[i * 3 + k];
      sum[at][3]++;
    }
    c = c.map((m, q) => (sum[q][3] ? [0, 1, 2].map((k) => sum[q][k] / sum[q][3]) : m)); size = sum.map((v) => v[3]);
  }
  return c.filter((_, q) => size[q] > pick.length * 0.01);
}

/** Pieces the reading left out, found by colour: like the object beside them, unlike what is behind. */
function forgotten(photo: Pixels, cover: Float32Array, glass: Float32Array, old: Float32Array, slack: number): Float32Array {
  const { width: w, height: h } = photo, n = w * h, solid = Uint8Array.from(cover, (v) => (v > 0.5 ? 1 : 0));
  const c = [0, 1, 2].map((k) => blur(Float32Array.from({ length: n }, (_, i) => photo.rgb[i * 3 + k]), w, h, 1)), rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) rgb[i * 3 + k] = c[k][i];
  const beside = spread(solid, w, h, Math.round(w * 0.02), true), away = spread(solid, w, h, Math.round(w * 0.022), true), around = spread(solid, w, h, Math.round(w * 0.1), true);
  const sofa: number[] = [], room: number[] = [];
  for (let i = 0; i < n; i++) if (!away[i] && glass[i] === 0) { if (old[i] > 0.5) sofa.push(i); else if (around[i]) room.push(i); }
  const back = [...palette(rgb, sofa, 14), ...palette(rgb, room, 14)];
  const on = new Uint8Array(n), reach = Math.round(w * 0.022);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!beside[i] || solid[i] || glass[i] > 0) continue;
    let b = 1e9;
    for (const m of back) b = Math.min(b, (rgb[i * 3] - m[0]) ** 2 + (rgb[i * 3 + 1] - m[1]) ** 2 + (rgb[i * 3 + 2] - m[2]) ** 2);
    b = Math.sqrt(b);
    if (b < 14) continue;
    let close = 0, seen = 0; const lim = Math.min(18, b * 0.6) ** 2;
    for (let v = -reach; v <= reach; v += 6) for (let u = -reach; u <= reach; u += 6) {
      const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const j = Y * w + X; if (!solid[j]) continue;
      seen++;
      if ((rgb[i * 3] - rgb[j * 3]) ** 2 + (rgb[i * 3 + 1] - rgb[j * 3 + 1]) ** 2 + (rgb[i * 3 + 2] - rgb[j * 3 + 2]) ** 2 < lim) close++;
    }
    if (close > 2 && close > seen * 0.12) on[i] = 1;
  }
  const cut = Math.max(2, Math.round(slack * 0.25)), body = spread(spread(on, w, h, cut, false), w, h, cut + 1, true);
  const map = areas(body, w, new Float32Array(n)), sizes = map.sizes, touch = spread(solid, w, h, 3, true), good = new Set<number>();
  for (let i = 0; i < n; i++) if (body[i] && touch[i] && sizes[map.label[i]] > n * 0.00012) good.add(map.label[i]);
  const add = Uint8Array.from(map.label, (l) => (l && good.has(l) ? 1 : 0));
  // Notches and small holes beside a recovered piece belong to it too.
  const notch = Math.round(w * 0.0075);
  const all = spread(spread(Uint8Array.from(add, (v, i) => (v || solid[i] ? 1 : 0)), w, h, notch, true), w, h, notch, false), near = spread(add, w, h, notch, true);
  const soft = blur(blur(Float32Array.from(all, (v, i) => (v && (near[i] || solid[i]) ? 1 : 0)), w, h, 1), w, h, 1);
  return soft.map((v, i) => (near[i] ? clamp((v - 0.35) / 0.3, 0, 1) : 0));
}

/** Cuts the objects out of the original photo, or returns null when there are none. */
export function objectShapes(photo: Pixels, front: FrontObjects) {
  const { width: w, height: h } = photo, n = w * h;
  // Outlines that nearly reach the photo's border are meant to touch it.
  const share = (v: number) => (v < 0.008 ? 0 : v > 0.992 ? 1 : v), px = (line: Point[]) => line.map((p) => ({ x: share(p.x) * w, y: share(p.y) * h }));
  const parts = front.parts.filter((p) => p.outline.length > 2).map((p) => ({ ...p, line: px(p.outline), gaps: (p.openings ?? []).filter((g) => g.length > 2).map(px) }));
  const solids = parts.filter((p) => !p.see_through);
  const slack = Math.max(4, w * 0.007);
  /** An area without its openings. */
  const area = (line: Point[], gaps: Point[][]) => {
    const m = new Float32Array(n), open = new Float32Array(n);
    fill(m, w, h, line);
    for (const gap of gaps) fill(open, w, h, gap);
    return gaps.length ? m.map((v, i) => Math.max(0, v - open[i])) : m;
  };
  const rough = solids.map((p) => area(p.line, p.gaps));
  const cover = new Float32Array(n);
  solids.forEach((part, k) => {
    const covered = (q: Point) => {
      const i = Math.round(q.y) * w + Math.round(q.x);
      return q.x >= 0 && q.y >= 0 && q.x < w - 1 && q.y < h - 1 && rough.some((m, j) => j !== k && m[i] > 0.5);
    };
    const fit = (line: Point[]) => snap(photo, snap(photo, line, slack, covered), slack * 0.5, covered);
    const own = area(fit(part.line), part.gaps.map(fit));
    for (let i = 0; i < n; i++) if (own[i] > cover[i]) cover[i] = own[i];
  });
  // Two pieces that touch can end up with a crack between them: closed where an outline covers it.
  const gap = Math.ceil(slack * 1.2), solid = Uint8Array.from(cover, (v) => (v > 0.5 ? 1 : 0));
  const shut = spread(spread(solid, w, h, gap, true), w, h, gap, false);
  for (let i = 0; i < n; i++) if (shut[i] && cover[i] < 1 && rough.some((m) => m[i] > 0.5)) cover[i] = 1;
  const glass = new Float32Array(n), old = new Float32Array(n);
  for (const part of parts) if (part.see_through) fill(glass, w, h, part.line);
  for (const line of front.old) if (line.length > 2) fill(old, w, h, px(line));
  const missed = forgotten(photo, cover, glass, old, slack);
  for (let i = 0; i < n; i++) cover[i] = Math.max(cover[i], missed[i]);
  if (!cover.some((v) => v > 0.5) && !glass.some((v) => v > 0.5)) return null;

  // The outermost pixels already mix with what was behind, so the cut runs slightly inside.
  const inner = blur(cover, w, h, 1).map((v, i) => Math.min(cover[i], clamp((v - 0.62) / 0.36, 0, 1)));

  // Through glass and twigs the old furniture shows. Spots in the colours around the thing are
  // background, and get the new picture; `glass` is what remains of the thing itself.
  const reach = Math.round(w * 0.05), step = Math.max(2, Math.round(w / 480)), kept = new Float32Array(n);
  for (let i = 0; i < n; i++) if (glass[i] > 0) {
    if (cover[i] > 0.5) { glass[i] = 0; continue; }
    const x = i % w, y = (i / w) | 0, best = [1e9, 1e9, 1e9];
    for (let v = -reach; v <= reach; v += step) for (let u = -reach; u <= reach; u += step) {
      const X = x + u, Y = y + v;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const j = Y * w + X;
      if (cover[j] > 0 || glass[j] > 0) continue;
      const d = (photo.rgb[i * 3] - photo.rgb[j * 3]) ** 2 + (photo.rgb[i * 3 + 1] - photo.rgb[j * 3 + 1]) ** 2 + (photo.rgb[i * 3 + 2] - photo.rgb[j * 3 + 2]) ** 2;
      if (d < best[2]) { best[2] = d; best.sort((a, b) => a - b); }
    }
    kept[i] = glass[i] * (1 - Math.exp(-best[2] / 350));
  }
  const even = blur(kept, w, h, 1);   // single pixels must not flicker between the two
  for (let i = 0; i < n; i++) if (glass[i] > 0) inner[i] = Math.max(inner[i], (kept[i] + even[i]) / 2);

  // Near the objects, but away from the old and the new furniture: there the photo itself is right.
  const rest = new Float32Array(n);
  if (front.fresh) {
    const box = new Float32Array(n), margin = Math.round(w * 0.009), on = (m: Float32Array) => Uint8Array.from(m, (v) => (v > 0.5 ? 1 : 0));
    fill(box, w, h, px(front.fresh));
    const taken = spread(on(old), w, h, margin, true), reached = spread(on(box), w, h, margin, true), close = spread(on(cover), w, h, Math.round(w * 0.05), true);
    for (let i = 0; i < n; i++) if (close[i] && !taken[i] && !reached[i]) rest[i] = 1;
  }
  return { w, h, cover: inner, rest: blur(rest, w, h, 3) };
}

export type ObjectShapes = NonNullable<ReturnType<typeof objectShapes>>;

function resizeMap(m: Float32Array, w: number, h: number, W: number, H: number): Float32Array {
  if (w === W && h === H) return m;
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const fy = clamp(((y + 0.5) * h) / H - 0.5, 0, h - 1.001), y0 = Math.floor(fy), ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = clamp(((x + 0.5) * w) / W - 0.5, 0, w - 1.001), x0 = Math.floor(fx), tx = fx - x0, i = y0 * w + x0;
      out[y * W + x] = (m[i] * (1 - tx) + m[i + 1] * tx) * (1 - ty) + (m[i + w] * (1 - tx) + m[i + w + 1] * tx) * ty;
    }
  }
  return out;
}

/** Puts the objects of the original photo back into `picture` (same size), in place. */
export function putObjectsBack(original: Pixels, picture: Pixels, shapes: ObjectShapes) {
  const { width: W, height: H } = original;
  const cover = resizeMap(shapes.cover, shapes.w, shapes.h, W, H), rest = resizeMap(shapes.rest, shapes.w, shapes.h, W, H);
  for (let i = 0; i < W * H; i++) {
    const part = Math.max(cover[i], rest[i]);
    if (part > 0.004) for (let k = 0; k < 3; k++) picture.rgb[i * 3 + k] += (original.rgb[i * 3 + k] - picture.rgb[i * 3 + k]) * part;
  }
}
