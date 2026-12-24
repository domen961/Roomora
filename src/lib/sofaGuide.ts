/**
 * Works out where a sofa goes in a room photo and draws it as an overlay for the image model, like
 * placementGuide.ts does for tables. A sofa stands against walls, so its directions matter most:
 * they come from straight edges in the room (window sill, brick rows, floorboards) that run along
 * one of the two walls. All those edges together settle the camera and the room's angle, which is
 * far steadier than any single line.
 */

import type { PlacementSpot, Point } from "./placementGuide";

/** A straight level edge at any height, running along the left or the right wall of a corner. */
export interface RoomEdge { along: "left" | "right"; start: Point; end: Point }

/** Answer from /api/claude-place for a sofa. All positions are pixels of the photo that was sent. */
export interface SofaSpot {
  floor_visible: boolean;
  edges: RoomEdge[];
  uprights: Array<{ start: Point; end: Point }>;
  /** Points on a wall at a known height above the floor, and points where a wall can really be seen meeting the floor. */
  wall_marks?: Array<{ along: "left" | "right"; at: Point; height_cm: number }>;
  wall_base?: Array<{ along: "left" | "right"; at: Point }>;
  refs: PlacementSpot["refs"];
  /** Floor points under the outer back corner of a corner sofa, and along each wall from there. */
  corner: Point; corner_left: Point; corner_right: Point;
  /** Floor points under the ends of the back of a straight sofa. */
  back_left: Point; back_right: Point;
}

/** What the shop's photo shows. The side is as seen by someone standing in front of the sofa. */
export interface SofaShape { shape: "straight" | "corner" | "other"; short_side: "left" | "right" | "none"; section_depth_cm: number; height_cm: number }

export interface SofaSize { lengthCm: number; widthCm: number; heightCm: number }

/** In photo pixels: the floor it covers, and its back as upright panels (floor, floor, top, top). */
export interface SofaBox { floor: Point[]; back: Point[][] }

export interface RoomView { tilt: number; roll: number; yaw: number; zoom: number; heightCm: number }

const RAD = Math.PI / 180;
const FOCAL_PER_LONG_SIDE = 26 / 36;   // a phone's main camera, along the photo's long side
const WALL_GAP = 3;

const isPoint = (p: Point | undefined): p is Point => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);

function lens(W: number, H: number, v: RoomView) {
  const f = FOCAL_PER_LONG_SIDE * Math.max(W, H) * v.zoom, cx = W / 2, cy = H / 2;
  const sin = Math.sin(v.tilt), cos = Math.cos(v.tilt), rs = Math.sin(v.roll), rc = Math.cos(v.roll);
  /** Pixel → position on a plane one unit in front of the camera, with the horizon level. */
  const flat = (p: Point): Point => {
    const x = (p.x - cx) / f, y = (p.y - cy) / f;
    return { x: x * rc + y * rs, y: -x * rs + y * rc };
  };
  const pixel = (x: number, y: number): Point => ({ x: cx + f * (x * rc - y * rs), y: cy + f * (x * rs + y * rc) });
  const toFloor = (p: Point): Point | null => {
    const q = flat(p), down = sin + q.y * cos;
    if (down < 0.04) return null;
    const t = v.heightCm / down;
    return { x: q.x * t, y: (cos - q.y * sin) * t };
  };
  /** Floor position straight below a point in the photo that is at a known height. */
  const below = (p: Point, height: number): Point | null => {
    const floor = toFloor(p), k = 1 - height / v.heightCm;
    return floor && k > 0.2 ? { x: floor.x * k, y: floor.y * k } : null;
  };
  const toPhoto = (p: Point, height: number): Point | null => {
    const drop = v.heightCm - height, depth = p.y * cos + drop * sin;
    if (depth < 15) return null;
    return pixel(p.x / depth, (drop * cos - p.y * sin) / depth);
  };
  const heightOf = (base: Point, top: Point): number | null => {
    const foot = toFloor(base), dy = flat(top).y;
    return foot && v.heightCm - (foot.y * (dy * cos + sin)) / (cos - dy * sin);
  };
  /** How many radians a line in the photo is off from one that really runs in direction d. */
  const off = (a: Point, b: Point, d: [number, number, number]): number => {
    const p = flat(a), q = flat(b), mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
    const vx = d[0], vy = -d[1] * sin - d[2] * cos, vz = d[1] * cos - d[2] * sin;   // d: right, forward, up
    const tx = vx - mx * vz, ty = vy - my * vz, lx = q.x - p.x, ly = q.y - p.y;
    return Math.asin(Math.min(1, Math.abs(tx * ly - ty * lx) / (Math.hypot(tx, ty) * Math.hypot(lx, ly) + 1e-9)));
  };
  return { toFloor, below, toPhoto, heightOf, off };
}

/** The camera and the direction of the walls that best explain every edge. Null with too few edges. */
export function findRoomView(m: Pick<SofaSpot, "edges" | "uprights" | "refs">, W: number, H: number): { view: RoomView; errorDeg: number } | null {
  const long = Math.max(W, H), length = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const edges = (m.edges ?? []).filter((e) => isPoint(e.start) && isPoint(e.end) && length(e.start, e.end) > long * 0.04);
  const refs = (m.refs ?? []).filter((r) => isPoint(r.base) && isPoint(r.top) && r.height_cm >= 20 && r.height_cm <= 280 && r.base.y - r.top.y > H * 0.03);
  const upright = [...(m.uprights ?? []).filter((u) => isPoint(u.start) && isPoint(u.end)), ...refs.map((r) => ({ start: r.base, end: r.top }))]
    .filter((u) => length(u.start, u.end) > long * 0.04);
  if (edges.length < 2 || !refs.length) return null;

  // A reading error of about 3 pixels matters more on a short edge.
  const loose = (a: Point, b: Point) => Math.hypot(1.2 * RAD, (long * 0.002) / length(a, b));
  const cost = (v: RoomView) => {
    const cam = lens(W, H, v), c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    let sum = ((v.tilt / RAD - 18) / 10) ** 2 + (v.roll / RAD / 1.5) ** 2 + (Math.log(v.zoom) / 0.12) ** 2 + ((v.heightCm - 150) / 15) ** 2;
    // The caps stop a single wrong edge or object from deciding.
    for (const e of edges) sum += Math.min(16, (cam.off(e.start, e.end, e.along === "right" ? [c, s, 0] : [-s, c, 0]) / loose(e.start, e.end)) ** 2);
    for (const u of upright) sum += Math.min(9, (cam.off(u.start, u.end, [0, 0, 1]) / (1.4 * loose(u.start, u.end))) ** 2);
    for (const r of refs) {
      const seen = cam.heightOf(r.base, r.top);
      sum += seen && seen > 1 ? Math.min(16, (Math.log(seen / r.height_cm) / 0.1) ** 2) : 16;
    }
    return sum;
  };

  // Rough search first, then finer and finer steps from the best few.
  const starts: Array<{ v: RoomView; c: number }> = [];
  for (let tilt = 0; tilt <= 50; tilt += 5) for (let yaw = -90; yaw < 90; yaw += 6) {
    const v = { tilt: tilt * RAD, roll: 0, yaw: yaw * RAD, zoom: 1, heightCm: 150 };
    starts.push({ v, c: cost(v) });
  }
  let best = { v: starts[0].v, c: Infinity };
  for (const start of starts.sort((a, b) => a.c - b.c).slice(0, 6)) {
    let { v, c } = start;
    const step: RoomView = { tilt: 3 * RAD, roll: RAD, yaw: 3 * RAD, zoom: 0.06, heightCm: 8 };
    for (let round = 0; round < 90; round++) {
      let better = false;
      for (const key of ["tilt", "yaw", "heightCm", "zoom", "roll"] as const) for (const sign of [1, -1]) {
        const next = { ...v, [key]: v[key] + sign * step[key] };
        if (next.tilt < -0.1 || next.tilt > 1.1 || next.zoom < 0.6 || next.zoom > 1.8 || next.heightCm < 90 || next.heightCm > 220) continue;
        const k = cost(next);
        if (k < c) { v = next; c = k; better = true; }
      }
      if (!better) { for (const key of Object.keys(step) as Array<keyof RoomView>) step[key] *= 0.6; if (step.tilt < 0.0005) break; }
    }
    if (c < best.c) best = { v, c };
  }
  const cam = lens(W, H, best.v), c = Math.cos(best.v.yaw), s = Math.sin(best.v.yaw);
  const errors = edges.map((e) => cam.off(e.start, e.end, e.along === "right" ? [c, s, 0] : [-s, c, 0]) / RAD).sort((a, b) => a - b);
  return { view: best.v, errorDeg: errors[errors.length >> 1] };
}

/** The outline in the photo, or null when the measurements don't make sense. */
export function computeSofaPlacement(m: SofaSpot, W: number, H: number, size: SofaSize, shape: SofaShape): SofaBox | null {
  if (!m.floor_visible || shape.shape === "other") return null;
  const found = findRoomView(m, W, H);
  if (!found || found.errorDeg > 4 || found.view.heightCm <= size.heightCm + 10) return null;
  const cam = lens(W, H, found.view), c = Math.cos(found.view.yaw), s = Math.sin(found.view.yaw);
  const directions = [{ x: c, y: s }, { x: -s, y: c }, { x: -c, y: -s }, { x: s, y: -c }];
  const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
  const unit = (from: Point, to: Point) => { const d = Math.hypot(to.x - from.x, to.y - from.y) || 1; return { x: (to.x - from.x) / d, y: (to.y - from.y) / d }; };
  const nearest = (score: (d: Point) => number) => directions.reduce((a, b) => (score(b) > score(a) ? b : a));

  /** How far a wall is from the camera, measured straight at it. Null when nothing shows it. */
  const wallAt = (d: Point, guesses: Point[]): { n: Point; far: number } | null => {
    const n = { x: -d.y, y: d.x }, along = Math.abs(dot(d, { x: c, y: s })) > 0.7 ? "right" : "left";
    const far = (points: Array<Point | null>) => points.filter((p): p is Point => p !== null).map((p) => dot(n, p));
    // The visible foot of the wall is the best evidence. Otherwise known heights and the guessed
    // hidden points are each a little off in their own way, so the middle one is taken.
    const foot = far((m.wall_base ?? []).filter((w) => w.along === along && isPoint(w.at)).map((w) => cam.toFloor(w.at)));
    const marks = far((m.wall_marks ?? []).filter((w) => w.along === along && isPoint(w.at) && w.height_cm >= 0 && w.height_cm <= 110).map((w) => cam.below(w.at, w.height_cm)));
    const all = (foot.length ? foot : marks.length ? [...marks, ...far(guesses)] : []).sort((a, b) => a - b);
    if (!all.length) return null;
    return { n, far: (all[(all.length - 1) >> 1] + all[all.length >> 1]) / 2 };
  };
  /** Moves a guessed point, usually hidden behind furniture, onto the wall; its place in the photo stays below the same spot. */
  const ontoWall = (p: Point, d: Point): Point => {
    const wall = wallAt(d, [p]), k = wall ? wall.far / dot(wall.n, p) : 1;
    return k > 0.6 && k < 1.6 ? { x: p.x * k, y: p.y * k } : p;
  };

  let floor: Point[], back: Point[];
  if (shape.shape === "corner") {
    const [guess, l, r] = [m.corner, m.corner_left, m.corner_right].map((p) => (isPoint(p) ? cam.toFloor(p) : null));
    if (!guess || !l || !r || shape.short_side === "none") return null;
    // Seen from the room, the right arm is the left arm turned a quarter.
    const turned = (d: Point) => ({ x: -d.y, y: d.x });
    const left = nearest((d) => dot(d, unit(guess, l)) + dot(turned(d), unit(guess, r))), right = turned(left);
    // Each wall that can be seen corrects the corner straight towards or away from that wall.
    let at = guess;
    for (const d of [left, right]) {
      const wall = wallAt(d, [guess]), off = wall ? wall.far - dot(wall.n, at) : 0;
      if (wall && Math.abs(off) < 120) at = { x: at.x + wall.n.x * off, y: at.y + wall.n.y * off };
    }
    // Facing the sofa with its short side on the right, the long back runs off to the left.
    const [a, b] = shape.short_side === "right" ? [size.lengthCm, size.widthCm] : [size.widthCm, size.lengthCm];
    const deep = Math.min(Math.max(shape.section_depth_cm || 100, 75), 130, a * 0.8, b * 0.8);
    const p = (i: number, j: number) => ({ x: at.x + left.x * (i + WALL_GAP) + right.x * (j + WALL_GAP), y: at.y + left.y * (i + WALL_GAP) + right.y * (j + WALL_GAP) });
    floor = [p(a, 0), p(0, 0), p(0, b), p(deep, b), p(deep, deep), p(a, deep)];
    back = floor.slice(0, 3);
  } else {
    const [l0, r0] = [m.back_left, m.back_right].map((p) => (isPoint(p) ? cam.toFloor(p) : null));
    if (!l0 || !r0) return null;
    const across = nearest((d) => dot(d, unit(l0, r0))), l = ontoWall(l0, across), r = ontoWall(r0, across), out = { x: across.y, y: -across.x };
    const middle = { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2 };
    const p = (i: number, j: number) => ({ x: middle.x + across.x * i + out.x * (j + WALL_GAP), y: middle.y + across.y * i + out.y * (j + WALL_GAP) });
    const half = size.lengthCm / 2;
    floor = [p(-half, 0), p(half, 0), p(half, size.widthCm), p(-half, size.widthCm)];
    back = floor.slice(0, 2);
  }
  const low = floor.map((p) => cam.toPhoto(p, 0)), high = back.map((p) => cam.toPhoto(p, size.heightCm));
  if (![...low, ...high].every((p): p is Point => p !== null)) return null;
  // Part of a big sofa may be outside the photo, but most of it has to be in view.
  const inside = (p: Point) => p.x > -W * 0.02 && p.x < W * 1.02 && p.y > 0 && p.y < H * 1.05;
  if ((low as Point[]).filter(inside).length < Math.ceil(low.length * 0.6)) return null;
  return {
    floor: low as Point[],
    back: back.slice(1).map((_, i) => [low[i]!, low[i + 1]!, high[i + 1]!, high[i]!]),
  };
}

/** Draws the outline on a transparent PNG with exactly the photo's dimensions. */
export function drawSofaGuide(box: SofaBox, W: number, H: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.lineWidth = Math.max(3, Math.round(Math.max(W, H) / 300));
  ctx.lineJoin = "round";
  const outline = (points: Point[], colour: string) => {
    ctx.strokeStyle = colour;
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
  };
  box.back.forEach((panel) => outline(panel, "#ff0000"));
  outline(box.floor, "#0066ff");
  return canvas.toDataURL("image/png");
}
