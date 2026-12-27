/**
 * Works out exactly where a table or chair goes in a room photo, and draws it as a transparent overlay
 * ("markup") for the image model. The model otherwise picks the position, angle and size itself,
 * and picks differently on every run.
 *
 * The camera is treated as a level phone held at some height, tilted down by some angle. Both are
 * worked out from objects of known height in the photo. That is enough to convert between photo
 * pixels and centimetres on the floor.
 */

export interface Point { x: number; y: number }

/** `seen`: false where the edge is hidden and its line was continued behind something. */
export type OutlinePoint = Point & { seen?: boolean };

/** Answer from /api/claude-place. All positions are pixels of the photo that was sent. */
export interface PlacementSpot {
  floor_visible: boolean;
  spot: Point;
  edge_start: Point;
  edge_end: Point;
  refs: Array<{ name: string; height_cm: number; base: Point; top: Point }>;
  /** Tables only: what the edge was read from, and the outline of the old table's top. */
  edge_from?: "table_feet" | "table_top" | "room";
  old_top?: OutlinePoint[];
  old_top_height_cm?: number;
  /** Tables only: outline of the floor where nothing stands in the way. */
  free_floor?: Point[];
}

/** A joint line in a table's top: from one long side to the other ("across") or from end to end. */
export interface Seam { runs: "across" | "along"; position: number }

/** What the shop's photos show of a table. `base`: floor area of a central column, in percent of the top. */
export interface TableDetails { seams: Seam[]; base: { length: number; width: number } | null; top?: TopShape | null }

/** Outline of a table's top from above. `corner`: radius of the corners in percent of the width. */
export interface TopShape { oval: boolean; corner: number }

export interface Size { lengthCm: number; widthCm: number; heightCm: number }

/**
 * Corners in photo pixels, in the same order for both: around the tabletop / the floor.
 * `front`: which way a chair faces. `length`: which way a table's long side runs.
 * `seams`: joint lines in a table's top. `base`: floor area of its central column.
 * `shape`: the real edge of a table's top, when it is more than a rectangle.
 * `solid`: slices of a plain table with a central column, from the floor up. `light`: how bright it is there.
 * `stripes`: lines along the length of the top, for the direction of the wood grain.
 * `tight`: at its real size the table doesn't fit in the free space; this is where it overlaps least.
 */
export interface PlacementBox { top: Point[]; floor: Point[]; front?: [Point, Point]; length?: [Point, Point]; seams?: Array<[Point, Point]>; base?: Point[]; shape?: Point[]; gone?: Point[]; solid?: (look: ProductLook) => Slice[]; stripes?: Array<[Point, Point]>; tight?: boolean }
/** Measured in the product's main photo. */
export interface ProductLook { colour: [number, number, number]; profile: number[]; edge: number[] }
/** Depth between the measurements in `edge`, as part of the table's height. */
export const EDGE_STEP = 0.005;
export interface Slice { edge: Point[]; light: number }

/** How far a chair is turned away from the camera: front, one side and depth are all visible. */
const CHAIR_TURN_DEG = 35;

export interface Camera { tiltDeg: number; heightCm: number }

// A phone's main camera is about 26mm (35mm equivalent) along the photo's long side.
const FOCAL_PER_LONG_SIDE = 26 / 36;
// What is normal for someone photographing a room; objects in the photo then correct this.
const USUAL = { tiltDeg: 18, tiltSpread: 10, heightCm: 150, heightSpread: 15 };

function lens(imageW: number, imageH: number, camera: Camera) {
  const f = FOCAL_PER_LONG_SIDE * Math.max(imageW, imageH);
  const cx = imageW / 2, cy = imageH / 2;
  const tilt = (camera.tiltDeg * Math.PI) / 180;
  const sin = Math.sin(tilt), cos = Math.cos(tilt);
  const h = camera.heightCm;
  /** Photo pixel → floor position in cm (x: right, y: forward). Null at or above the horizon. */
  const toFloor = (p: Point): Point | null => {
    const dx = (p.x - cx) / f, dy = (p.y - cy) / f;
    const down = sin + dy * cos;
    if (down < 0.05) return null;
    const t = h / down;
    return { x: dx * t, y: (cos - dy * sin) * t };
  };
  /** Floor position in cm + height above the floor → photo pixel. Null behind the camera. */
  const toPhoto = (p: Point, height: number): Point | null => {
    const drop = h - height;
    const depth = p.y * cos + drop * sin;
    if (depth < 20) return null;
    return { x: cx + (f * p.x) / depth, y: cy + (f * (drop * cos - p.y * sin)) / depth };
  };
  /** Real height of an upright object, from where its bottom and top appear in the photo. */
  const heightOf = (base: Point, top: Point): number | null => {
    const foot = toFloor(base);
    if (!foot) return null;
    const dy = (top.y - cy) / f;
    return h - (foot.y * (dy * cos + sin)) / (cos - dy * sin);
  };
  return { toFloor, toPhoto, heightOf };
}

const isPoint = (p: Point | undefined): p is Point => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);

const usableRefs = (refs: PlacementSpot["refs"], imageH: number) => refs.filter((r) =>
  isPoint(r.base) && isPoint(r.top) && r.height_cm >= 20 && r.height_cm <= 260 &&
  r.base.y - r.top.y > imageH * 0.03);

/** How unlikely a camera position is: compared with what is usual, and with the known heights. */
function cameraCost(refs: PlacementSpot["refs"], imageW: number, imageH: number, { tiltDeg, heightCm }: Camera): number {
  const cam = lens(imageW, imageH, { tiltDeg, heightCm });
  let cost = ((tiltDeg - USUAL.tiltDeg) / USUAL.tiltSpread) ** 2 + ((heightCm - USUAL.heightCm) / USUAL.heightSpread) ** 2;
  for (const r of refs) {
    const seen = cam.heightOf(r.base, r.top);
    // 10% off counts as one step; the cap stops a single bad reference from deciding.
    cost += seen && seen > 1 ? Math.min((Math.log(seen / r.height_cm) / 0.1) ** 2, 16) : 16;
  }
  return cost;
}

/** Finds the camera tilt and height that best explain the known heights. Null without any. */
export function findCamera(refs: PlacementSpot["refs"], imageW: number, imageH: number): Camera | null {
  const usable = usableRefs(refs, imageH);
  if (!usable.length) return null;
  let best: Camera | null = null, bestCost = Infinity;
  for (let tiltDeg = 0; tiltDeg <= 55; tiltDeg += 0.5) {
    for (let heightCm = 110; heightCm <= 200; heightCm += 2) {
      const cost = cameraCost(usable, imageW, imageH, { tiltDeg, heightCm });
      if (cost < bestCost) { bestCost = cost; best = { tiltDeg, heightCm }; }
    }
  }
  return best;
}

/** The old table as it stands in the room. `along`: direction of its long side on the floor (unit vector). */
export interface OldTable { camera: Camera; centre: Point; along: Point; long: number; short: number }

// How far the search first moves: tilt, camera height, centre x and y, direction, length, width.
const FIRST_STEP = [4, 10, 15, 15, 0.2, 20, 15];

/** Widths of a dining table and of a coffee table in cm: least, most common, most. */
const USUAL_WIDTH = { dining: [75, 88, 130], coffee: [45, 55, 90] };

/**
 * Finds the table AND the camera position that together explain the outline of the old table's top.
 *
 * Judged on its own, a slightly wrong camera angle makes a rectangle look crooked, and a corner
 * guessed behind a box turns the whole table. So this looks for a real top (rectangular, rounded
 * or oval) that looks like the outline in the photo; points that fit no such table hardly count.
 */
export function fitOldTable(m: PlacementSpot, imageW: number, imageH: number, start: Camera): OldTable | null {
  const high = m.old_top_height_cm ?? 0, outline: OutlinePoint[] = (m.old_top ?? []).filter((p) => isPoint(p));
  if (outline.length < 6 || high < 30 || high > 115) return null;
  const refs = usableRefs(m.refs ?? [], imageH), sigma = Math.max(imageW, imageH) * 0.005;
  const [least, common, most] = high >= 68 ? USUAL_WIDTH.dining : USUAL_WIDTH.coffee;
  const shapes: TopShape[] = [{ oval: false, corner: 0 }, { oval: false, corner: 25 }, { oval: false, corner: 50 }, { oval: true, corner: 0 }];

  const toLine = (p: Point, a: Point, b: Point) => {
    const dx = b.x - a.x, dy = b.y - a.y, n = dx * dx + dy * dy;
    const t = n ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / n)) : 0;
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  };
  const toOutline = (p: Point, edge: Point[]) => Math.min(...edge.map((a, i) => toLine(p, a, edge[(i + 1) % edge.length])));

  // The long side as it was read directly. It matters for a nearly round top, whose outline hardly shows a direction.
  const side = m.edge_from !== "room" && isPoint(m.edge_start) && isPoint(m.edge_end) ? [m.edge_start, m.edge_end] : null;

  type Values = number[];   // tilt, camera height, centre x, centre y, direction, length, width
  const costOf = (shape: TopShape) => ([tiltDeg, heightCm, x, y, turn, l, w]: Values) => {
    if (tiltDeg < 0 || tiltDeg > 60 || heightCm < high + 20 || heightCm > 210 || l < 30 || w < 30) return Infinity;
    const cam = lens(imageW, imageH, { tiltDeg, heightCm }), cos = Math.cos(turn), sin = Math.sin(turn);
    const edge: Point[] = [];
    for (const p of topEdge({ lengthCm: l, widthCm: w, heightCm: high }, shape, 32)) {
      const q = cam.toPhoto({ x: x + cos * p.x - sin * p.y, y: y + sin * p.x + cos * p.y }, high);
      if (!q) return Infinity;
      edge.push(q);
    }
    const short = Math.min(l, w), long = Math.max(l, w), off = short < least ? least - short : Math.max(0, short - most);
    let cost = cameraCost(refs, imageW, imageH, { tiltDeg, heightCm }) + (off / 8) ** 2 + (Math.log(short / common) / 0.25) ** 2 + (Math.max(0, long - 260) / 30) ** 2;
    // The further the camera looks down, the more upright things lean outwards towards the top.
    for (const r of refs) {
      const foot = cam.toFloor(r.base), top = foot && cam.toPhoto(foot, r.height_cm);
      if (top) cost += Math.min(((top.x - r.top.x) / (2 * sigma)) ** 2, 4);
    }
    if (side) {
      const [a, b] = side.map(cam.toFloor);
      if (a && b && Math.hypot(b.x - a.x, b.y - a.y) >= 15) {
        const apart = Math.atan2(b.y - a.y, b.x - a.x) - turn - (l >= w ? 0 : Math.PI / 2);
        // About as long as wide: either side will do.
        const off = long < short * 1.15 ? Math.asin(Math.sin(2 * apart)) / 2 : Math.asin(Math.min(1, Math.abs(Math.sin(apart))));
        cost += Math.min((off / 0.12) ** 2, 20);
      }
    }
    // Both ways round: the outline has to lie on the table's edge, and the table has to fill the outline.
    for (const p of outline) cost += (p.seen === false ? 0.2 : 1.5) * Math.log(1 + (toOutline(p, edge) / sigma) ** 2);
    for (const q of edge) cost += (8 / edge.length) * Math.log(1 + (toOutline(q, outline) / sigma) ** 2);
    return cost;
  };

  const tries: Array<{ at: Values; cost: number; shape: TopShape }> = [];
  for (const tilt of [start.tiltDeg - 5, start.tiltDeg, start.tiltDeg + 7, start.tiltDeg + 14]) {
    const camera = { tiltDeg: Math.max(2, tilt), heightCm: Math.max(start.heightCm, high + 40) };
    const rough = spreadOf(outline.map(lens(imageW, imageH, { ...camera, heightCm: camera.heightCm - high }).toFloor));
    if (!rough) continue;
    const turns = [rough.turn], [a, b] = side ? side.map(lens(imageW, imageH, camera).toFloor) : [];
    if (a && b && Math.abs(Math.sin(Math.atan2(b.y - a.y, b.x - a.x) - rough.turn)) > 0.25) turns.push(Math.atan2(b.y - a.y, b.x - a.x));
    for (const shape of shapes) {
      for (const turn of turns) {
        const from = [camera.tiltDeg, camera.heightCm, rough.centre.x, rough.centre.y, turn, rough.long, rough.short];
        tries.push({ ...minimise(costOf(shape), from, FIRST_STEP, 1, 120), shape });
      }
    }
  }
  // Only the most promising ones are worked out exactly; this has to be quick on a phone.
  const best = tries.sort((a, b) => a.cost - b.cost).slice(0, 3)
    .map((t) => minimise(costOf(t.shape), t.at, FIRST_STEP, 3, 250)).sort((a, b) => a.cost - b.cost)[0];
  if (!best || !Number.isFinite(best.cost)) return null;
  const [tiltDeg, heightCm, x, y, angle, l, w] = best.at;
  if (Math.min(l, w) < 35 || Math.max(l, w) > 450) return null;
  const camera = { tiltDeg, heightCm };
  let lengthwise = l >= w;
  // About as long as wide: the outline can't tell which side is the long one, so the side that was read decides.
  const [a, b] = side && Math.max(l, w) < Math.min(l, w) * 1.15 ? side.map(lens(imageW, imageH, camera).toFloor) : [];
  if (a && b) lengthwise = Math.abs(Math.cos(Math.atan2(b.y - a.y, b.x - a.x) - angle)) >= Math.SQRT1_2;
  const turn = lengthwise ? angle : angle + Math.PI / 2;
  return { camera, centre: { x, y }, along: { x: Math.cos(turn), y: Math.sin(turn) }, long: lengthwise ? l : w, short: lengthwise ? w : l };
}

/** Where the old table's top and the frame below it are in the photo: nothing of them may stay. */
function oldTableArea(old: OldTable, high: number, imageW: number, imageH: number): Point[] {
  const cam = lens(imageW, imageH, old.camera), points: Point[] = [];
  for (const z of [high + 2, high - 20]) for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const u = i * (old.long / 2 + 3), v = j * (old.short / 2 + 3);
    const p = cam.toPhoto({ x: old.centre.x + u * old.along.x - v * old.along.y, y: old.centre.y + u * old.along.y + v * old.along.x }, z);
    if (p) points.push(p);
  }
  // The outline around all of them.
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length > 1 && (out[out.length - 1].x - out[out.length - 2].x) * (p.y - out[out.length - 2].y) <= (out[out.length - 1].y - out[out.length - 2].y) * (p.x - out[out.length - 2].x)) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(points), ...half([...points].reverse())];
}

/** Rough centre, size and direction of an area, from how it is spread out. */
function spreadOf(flat: Array<Point | null>): { centre: Point; turn: number; long: number; short: number } | null {
  if (!flat.every(isPointOrNull)) return null;
  const o = flat[0];
  let area = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0;
  flat.forEach((p, i) => {
    const q = flat[(i + 1) % flat.length];
    const ax = p.x - o.x, ay = p.y - o.y, bx = q.x - o.x, by = q.y - o.y, c = ax * by - bx * ay;
    area += c / 2;
    sx += (c * (ax + bx)) / 6;
    sy += (c * (ay + by)) / 6;
    xx += (c * (ax * ax + ax * bx + bx * bx)) / 12;
    yy += (c * (ay * ay + ay * by + by * by)) / 12;
    xy += (c * (2 * ax * ay + ax * by + bx * ay + 2 * bx * by)) / 24;
  });
  if (Math.abs(area) < 1000) return null;
  const cx = sx / area, cy = sy / area;
  const vx = xx / area - cx * cx, vy = yy / area - cy * cy, vxy = xy / area - cx * cy;
  const mean = (vx + vy) / 2, spread = Math.hypot((vx - vy) / 2, vxy);
  // The factor lies between that of a rectangle (3.46) and an ellipse (4).
  return {
    centre: { x: o.x + cx, y: o.y + cy }, turn: Math.atan2(2 * vxy, vx - vy) / 2,
    long: 3.7 * Math.sqrt(mean + spread), short: 3.7 * Math.sqrt(Math.max(1, mean - spread)),
  };
}

/** Nelder–Mead: walks downhill from `start` without needing derivatives. */
function minimise(costOf: (v: number[]) => number, start: number[], step: number[], rounds: number, steps: number): { at: number[]; cost: number } {
  let found = { at: start, cost: costOf(start) };
  // Starting again from the result gets it out of places where it stopped too early.
  for (let round = 0; round < rounds; round++) {
    const from = found.at;
    const corners = [found, ...from.map((_, k) => {
      const at = from.map((v, i) => (i === k ? v + step[i] / (round + 1) : v));
      return { at, cost: costOf(at) };
    })];
    for (let n = 0; n < steps; n++) {
      corners.sort((a, b) => a.cost - b.cost);
      const worst = corners[corners.length - 1];
      if (worst.cost - corners[0].cost < 1e-4) break;
      const middle = from.map((_, i) => corners.slice(0, -1).reduce((sum, c) => sum + c.at[i], 0) / from.length);
      const go = (k: number) => { const at = middle.map((v, i) => v + (worst.at[i] - v) * k); return { at, cost: costOf(at) }; };
      let next = go(-1);
      if (next.cost < corners[0].cost) { const far = go(-2); if (far.cost < next.cost) next = far; }
      else if (next.cost >= corners[corners.length - 2].cost) next = go(next.cost < worst.cost ? -0.5 : 0.5);
      if (next.cost < worst.cost) corners[corners.length - 1] = next;
      else for (let c = 1; c < corners.length; c++) {
        const at = corners[c].at.map((v, i) => (v + corners[0].at[i]) / 2);
        corners[c] = { at, cost: costOf(at) };
      }
    }
    found = corners.reduce((a, b) => (b.cost < a.cost ? b : a));
  }
  return found;
}

const inPolygon = (p: Point, polygon: Point[]) => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};

// Share of the table that may stick out of the free floor: outlines are read a few cm off, and
// many tables have rounded corners. Slightly more for a replaced table, which stood close to things before.
const OVERLAP = { added: 0.08, replaced: 0.1 };
// How far a replacing table may move from where the old one stood, in cm.
const NUDGE_CM = 80;

/** The edge of a rounded or oval top in cm around its centre. */
function topEdge({ lengthCm, widthCm }: Size, { oval, corner }: TopShape, points = 96): Point[] {
  const l = lengthCm / 2, w = widthCm / 2, r = Math.min((widthCm * corner) / 100, l, w);
  return Array.from({ length: points }, (_, i) => {
    const a = ((i + 0.5) / points) * 2 * Math.PI, cos = Math.cos(a), sin = Math.sin(a);
    return oval ? { x: l * cos, y: w * sin }
      : { x: Math.sign(cos) * (l - r) + r * cos, y: Math.sign(sin) * (w - r) + r * sin };
  });
}

/**
 * Returns the outline in the photo, or null when the measurements don't make sense. A table runs
 * parallel to the measured edge; a chair is turned a little away from the camera, towards the
 * wider side of the photo. For a chair, length is its width from side to side.
 */
export function computePlacement(
  m: PlacementSpot, imageW: number, imageH: number, size: Size, kind: "table" | "chair" = "table",
  details: TableDetails | null = null,
): PlacementBox | null {
  if (!m.floor_visible || !isPoint(m.spot)) return null;
  let camera = findCamera(m.refs ?? [], imageW, imageH);
  if (!camera) return null;

  const old = kind === "table" ? fitOldTable(m, imageW, imageH, camera) : null;
  if (old) camera = old.camera;
  if (camera.heightCm <= size.heightCm + 20) return null;
  const cam = lens(imageW, imageH, camera);
  const spot = (old && cam.toPhoto(old.centre, 0)) ?? m.spot;
  const gone = old ? oldTableArea(old, m.old_top_height_cm!, imageW, imageH) : null;

  /** Direction of the long side on the floor (chair: side to side, with its front at +width). */
  let along: (c: Point) => Point;
  if (kind === "chair") {
    const turn = ((m.spot.x <= imageW / 2 ? 1 : -1) * CHAIR_TURN_DEG * Math.PI) / 180;
    along = (c) => {
      const d = Math.hypot(c.x, c.y) || 1, tx = -c.x / d, ty = -c.y / d;   // towards the camera
      const fx = tx * Math.cos(turn) - ty * Math.sin(turn), fy = tx * Math.sin(turn) + ty * Math.cos(turn);
      return { x: fy, y: -fx };
    };
  } else {
    const a = isPoint(m.edge_start) ? cam.toFloor(m.edge_start) : null, b = isPoint(m.edge_end) ? cam.toFloor(m.edge_end) : null;
    const span = a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
    const edge = a && b && span >= 15 ? { x: (b.x - a.x) / span, y: (b.y - a.y) / span } : null;
    // The new table stands exactly the way the old one did.
    const direction = old?.along ?? edge;
    if (!direction) return null;
    along = () => direction;
  }

  const inside = (p: Point) => p.x >= 0 && p.x <= imageW && p.y >= 0 && p.y <= imageH;
  const boxAt = (at: Point): PlacementBox | null => {
    const c = cam.toFloor(at);
    return c && boxOn(c, along(c));
  };
  const boxOn = (c: Point, { x: ux, y: uy }: Point): PlacementBox | null => {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
      const l = (i * size.lengthCm) / 2, w = (j * size.widthCm) / 2;
      return { x: c.x + ux * l - uy * w, y: c.y + uy * l + ux * w };
    });
    const top = corners.map((p) => cam.toPhoto(p, size.heightCm));
    const floor = corners.map((p) => cam.toPhoto(p, 0));
    if (![...top, ...floor].every(isPointOrNull)) return null;
    const box: PlacementBox = { top: top as Point[], floor: floor as Point[] };
    if (gone) box.gone = gone;
    if (kind === "chair") {
      const ahead = (cm: number) => cam.toPhoto({ x: c.x - uy * cm, y: c.y + ux * cm }, 0);
      const from = ahead(size.widthCm / 2), to = ahead(size.widthCm / 2 + 35);
      if (!from || !to) return null;
      box.front = [from, to];
    } else if (size.lengthCm >= size.widthCm * 1.1) {
      // Beside the table, never on it: a line on the top could be mistaken for a seam.
      const beside = [1, -1].flatMap((side) => {
        const w = side * (size.widthCm / 2 + 14);
        const [from, to] = [-0.4, 0.4].map((k) =>
          cam.toPhoto({ x: c.x + ux * size.lengthCm * k - uy * w, y: c.y + uy * size.lengthCm * k + ux * w }, size.heightCm));
        return from && to && inside(from) && inside(to) ? [[from, to] as [Point, Point]] : [];
      });
      box.length = beside.sort((a, b) => Math.hypot(b[1].x - b[0].x, b[1].y - b[0].y) - Math.hypot(a[1].x - a[0].x, a[1].y - a[0].y))[0];
    }
    if (kind === "table" && details?.top) {
      const edge = topEdge(size, details.top).map((p) =>
        cam.toPhoto({ x: c.x + ux * p.x - uy * p.y, y: c.y + uy * p.x + ux * p.y }, size.heightCm));
      if (edge.every(isPointOrNull)) box.shape = edge;
    }
    // Without a clear length, "across" and "along" mean nothing.
    if (kind === "table" && details && size.lengthCm >= size.widthCm * 1.1) {
      const onTop = (l: number, w: number) =>
        cam.toPhoto({ x: c.x + ux * l - uy * w, y: c.y + uy * l + ux * w }, size.heightCm);
      if (details.base) {
        const l = (size.lengthCm * details.base.length) / 200, w = (size.widthCm * details.base.width) / 200;
        const base = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) =>
          cam.toPhoto({ x: c.x + ux * i * l - uy * j * w, y: c.y + uy * i * l + ux * j * w }, 0));
        if (base.every(isPointOrNull)) {
          box.base = base;
          box.stripes = [];
          for (let j = -size.widthCm / 2 + 1.5; j < size.widthCm / 2; j += 2.5) {
            const from = onTop(-size.lengthCm / 2, j), to = onTop(size.lengthCm / 2, j);
            if (from && to) box.stripes.push([from, to]);
          }
          box.solid = ({ profile, edge: slope }) => {
            const slices: Slice[] = [], thick = 4;
            const slice = (shape: Point[], height: number, light: number) => {
              const edge = shape.map((p) => cam.toPhoto({ x: c.x + ux * p.x - uy * p.y, y: c.y + uy * p.x + ux * p.y }, height));
              if (edge.every(isPointOrNull)) slices.push({ edge, light });
            };
            const shape = details.top ?? { oval: false, corner: 0 };
            // The top, or its edge further down, where it may slope inwards.
            const topAt = (z: number) => {
              const depth = Math.round((size.heightCm - z) / size.heightCm / EDGE_STEP);
              const inset = depth > 0 ? Math.min((slope[Math.min(depth, slope.length) - 1] ?? 0) * size.heightCm, 8) : 0;
              const widthCm = size.widthCm - 2 * inset, r = Math.max(0, (size.widthCm * shape.corner) / 100 - inset);
              return topEdge({ ...size, lengthCm: size.lengthCm - 2 * inset, widthCm }, { ...shape, corner: (r / widthCm) * 100 });
            };
            for (let z = 0; z < size.heightCm - thick; z++) {
              const k = profile[Math.floor((z / (size.heightCm - thick)) * profile.length)] ?? 1;
              slice(topEdge({ ...size, lengthCm: l * 2 * k, widthCm: w * 2 * k }, { oval: false, corner: 30 }), z, 0.5 + (0.15 * z) / size.heightCm);
            }
            for (let z = size.heightCm - thick; z < size.heightCm; z += 0.5) slice(topAt(z), z, 0.6);
            slice(topAt(size.heightCm), size.heightCm, 1);
            return slices;
          };
        }
      }
      box.seams = details.seams.flatMap(({ runs, position }) => {
        const k = position / 100 - 0.5;
        // On a rounded top a joint near the end is shorter.
        const edge = details.top ? topEdge(size, details.top) : [];
        const reach = (at: number, full: number, p: (q: Point) => number, q: (q: Point) => number) => edge.length
          ? Math.max(...edge.map((e, i) => {
            const f = edge[(i + 1) % edge.length], a = p(e) - at, b = p(f) - at;
            return a * b <= 0 && a !== b ? Math.abs(q(e) + ((q(f) - q(e)) * a) / (a - b)) : 0;
          })) : full / 2;
        const at = k * (runs === "across" ? size.lengthCm : size.widthCm);
        const half = runs === "across" ? reach(at, size.widthCm, (e) => e.x, (e) => e.y) : reach(at, size.lengthCm, (e) => e.y, (e) => e.x);
        const [from, to] = [-half, half].map((end) => runs === "across" ? onTop(at, end) : onTop(end, at));
        return from && to ? [[from, to] as [Point, Point]] : [];
      });
    }
    return box;
  };

  const free = kind === "table" ? fitInFreeFloor() : null;
  if (free) return free;

  // Use the measured spot. If the table would be cut off there, slide it towards the middle, and
  // accept one corner outside the photo only when nothing better exists.
  const middle = { x: imageW / 2, y: Math.min(spot.y, imageH * 0.7) };
  for (const cornersNeeded of [4, 3]) {
    for (let k = 0; k <= 1; k += 0.1) {
      const box = boxAt({ x: spot.x + (middle.x - spot.x) * k, y: spot.y + (middle.y - spot.y) * k });
      if (box && box.top.filter(inside).length >= cornersNeeded &&
          (kind === "table" || box.floor.filter(inside).length >= cornersNeeded)) return box;
    }
  }
  return null;

  /**
   * Finds where the table fits between the furniture that stays: as close as possible to the measured
   * spot, and a quarter turn round when that is the only way. Null when the free floor is unknown.
   */
  function fitInFreeFloor(): PlacementBox | null {
    const outline = (m.free_floor ?? []).filter(isPoint), area = outline.map(cam.toFloor), start = cam.toFloor(spot);
    if (area.length < 4 || !area.every(isPointOrNull) || !start) return null;
    const replaces = (m.old_top?.length ?? 0) >= 3;
    const way = along(start), turned = { x: -way.y, y: way.x };

    /** Where the old table stood is free by definition. */
    const underOld = (p: Point) => {
      if (!old) return false;
      const x = p.x - old.centre.x, y = p.y - old.centre.y;
      return Math.abs(x * old.along.x + y * old.along.y) <= old.long / 2 + 5 && Math.abs(y * old.along.x - x * old.along.y) <= old.short / 2 + 5;
    };

    /** Share of the table, made `extra` cm larger all round, that would stand on or over something. */
    const blocked = (c: Point, d: Point, extra: number) => {
      const l = size.lengthCm / 2 + extra, w = size.widthCm / 2 + extra;
      let hit = 0, all = 0;
      for (let i = -4; i <= 4; i++) for (let j = -3; j <= 3; j++) {
        const a = (i / 4) * l, b = (j / 3) * w, p = { x: c.x + d.x * a - d.y * b, y: c.y + d.y * a + d.x * b };
        const seen = cam.toPhoto(p, 0);
        all++;
        // Nobody knows what stands outside the photo.
        if (seen && inside(seen) && !inPolygon(p, area) && !underOld(p)) hit++;
      }
      return hit / all;
    };
    // A rounded top may fit in the photo although the corners of the rectangle around it don't.
    const within = (box: PlacementBox | null, corners: number): box is PlacementBox =>
      !!box && ((!!box.shape && box.shape.every(inside)) || box.top.filter(inside).length >= corners);
    const most = replaces ? OVERLAP.replaced : OVERLAP.added;

    // The place of the old table is the best one, as long as the new one fits there.
    const first = boxOn(start, way);
    if (within(first, 4) && blocked(start, way, 0) <= (replaces ? most : 0)) return first;

    const xs = area.map((p) => p.x), ys = area.map((p) => p.y), step = 12;
    let best: { box: PlacementBox; over: number } | null = null, bestCost = Infinity;
    for (const d of replaces ? [way] : [way, turned]) {
      for (let x = Math.max(Math.min(...xs), start.x - 400); x <= Math.min(Math.max(...xs), start.x + 400); x += step) {
        for (let y = Math.max(Math.min(...ys), start.y - 400); y <= Math.min(Math.max(...ys), start.y + 400); y += step) {
          const c = { x, y }, away = Math.hypot(x - start.x, y - start.y);
          if (replaces && away > NUDGE_CM) continue;
          const over = blocked(c, d, 0);
          // Not overlapping matters most, then some room to walk around it, then staying near the spot.
          const cost = Math.max(0, over - 0.02) * 2000 + away * 0.4 + (d === way ? 0 : 40);
          if (cost >= bestCost) continue;
          const total = cost + blocked(c, d, 30) * 300;
          if (total >= bestCost) continue;
          const box = boxOn(c, d);
          if (!within(box, 4)) continue;
          best = { box, over };
          bestCost = total;
        }
      }
    }
    if (best) return { ...best.box, tight: best.over > most };
    // Nowhere completely in the photo: as before, but that is no proof that it doesn't fit.
    return null;
  }
}

const isPointOrNull = (p: Point | null): p is Point => p !== null;

/** Draws the outline on a transparent PNG with exactly the photo's dimensions. */
export function drawPlacementGuide(box: PlacementBox, imageW: number, imageH: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = imageW;
  canvas.height = imageH;
  const ctx = canvas.getContext("2d")!;
  ctx.lineWidth = Math.max(3, Math.round(Math.max(imageW, imageH) / 300));
  ctx.lineJoin = "round";
  const outline = (points: Point[], colour: string) => {
    ctx.strokeStyle = colour;
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
  };
  outline(box.shape ?? box.top, "#ff0000");
  outline(box.floor, "#0066ff");
  if (box.base) outline(box.base, "#00e5ff");
  if (box.front) {
    // Upright edges make the box readable as a volume; the arrow shows where the front points.
    ctx.strokeStyle = "#ff0000";
    box.top.forEach((p, i) => { ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(box.floor[i].x, box.floor[i].y); ctx.stroke(); });
    const [from, to] = box.front, angle = Math.atan2(to.y - from.y, to.x - from.x), head = ctx.lineWidth * 5;
    ctx.strokeStyle = "#00cc44";
    ctx.lineWidth *= 1.6;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y);
    for (const side of [-0.5, 0.5]) { ctx.moveTo(to.x, to.y); ctx.lineTo(to.x - head * Math.cos(angle + side), to.y - head * Math.sin(angle + side)); }
    ctx.stroke();
  }
  ctx.lineWidth = Math.max(2, Math.round(Math.max(imageW, imageH) / 500));
  ctx.strokeStyle = "#ff00ff";
  for (const [a, b] of box.seams ?? []) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  if (box.length) {
    ctx.lineWidth = Math.max(3, Math.round(Math.max(imageW, imageH) / 300));
    const [a, b] = box.length, angle = Math.atan2(b.y - a.y, b.x - a.x), head = ctx.lineWidth * 5;
    ctx.strokeStyle = "#00cc44";
    ctx.lineWidth *= 1.6;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    for (const [tip, way] of [[b, -1], [a, 1]] as const)
      for (const side of [-0.5, 0.5]) { ctx.moveTo(tip.x, tip.y); ctx.lineTo(tip.x + way * head * Math.cos(angle + side), tip.y + way * head * Math.sin(angle + side)); }
    ctx.stroke();
  }
  return canvas.toDataURL("image/png");
}

/**
 * Draws a plain, solid table in its place in the room, with its joints. The image model treats
 * outlines as a hint, and made tables up to 15% too large or too small; it keeps to a solid shape.
 * `profile`: width of the base from the floor up, compared with its width on the floor.
 * `edge`: how far the edge of the top slopes inwards, from the top down, as part of the table's height.
 */
export function drawSolidTable(room: HTMLImageElement, box: PlacementBox, look: ProductLook): string | null {
  const { colour } = look, slices = box.solid?.(look);
  if (!slices?.length) return null;
  const canvas = document.createElement("canvas");
  canvas.width = room.width;
  canvas.height = room.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(room, 0, 0);
  const paint = (light: number) => `rgb(${colour.map((v) => Math.round(v * light)).join(",")})`;
  for (const { edge, light } of slices) {
    ctx.fillStyle = paint(light);
    ctx.beginPath();
    edge.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
  }
  // Without these the model sometimes laid the wood grain across the table. Only on the top: the last slice.
  ctx.save();
  ctx.beginPath();
  slices[slices.length - 1].edge.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.clip();
  ctx.strokeStyle = paint(0.86);
  ctx.lineWidth = Math.max(1, Math.max(room.width, room.height) / 1200);
  for (const [a, b] of box.stripes ?? []) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = paint(0.35);
  ctx.lineWidth = Math.max(1.5, Math.max(room.width, room.height) / 800);
  for (const [a, b] of box.seams ?? []) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  return canvas.toDataURL("image/jpeg", 0.9);
}
