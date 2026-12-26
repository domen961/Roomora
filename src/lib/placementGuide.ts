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

/** Answer from /api/claude-place. All positions are pixels of the photo that was sent. */
export interface PlacementSpot {
  floor_visible: boolean;
  spot: Point;
  edge_start: Point;
  edge_end: Point;
  refs: Array<{ name: string; height_cm: number; base: Point; top: Point }>;
  /** Tables only: what the edge was read from, and the outline of the old table's top. */
  edge_from?: "table_feet" | "table_top" | "room";
  old_top?: Point[];
  old_top_height_cm?: number;
}

/** A joint line in a table's top: from one long side to the other ("across") or from end to end. */
export interface Seam { runs: "across" | "along"; position: number }

/** What the shop's photos show of a table. `base`: floor area of a central column, in percent of the top. */
export interface TableDetails { seams: Seam[]; base: { length: number; width: number } | null }

export interface Size { lengthCm: number; widthCm: number; heightCm: number }

/**
 * Corners in photo pixels, in the same order for both: around the tabletop / the floor.
 * `front`: which way a chair faces. `length`: which way a table's long side runs.
 * `seams`: joint lines in a table's top. `base`: floor area of its central column.
 */
export interface PlacementBox { top: Point[]; floor: Point[]; front?: [Point, Point]; length?: [Point, Point]; seams?: Array<[Point, Point]>; base?: Point[] }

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

/** Finds the camera tilt and height that best explain the known heights. Null without any. */
export function findCamera(refs: PlacementSpot["refs"], imageW: number, imageH: number): Camera | null {
  const usable = refs.filter((r) =>
    isPoint(r.base) && isPoint(r.top) && r.height_cm >= 20 && r.height_cm <= 260 &&
    r.base.y - r.top.y > imageH * 0.03);
  if (!usable.length) return null;
  let best: Camera | null = null, bestCost = Infinity;
  for (let tiltDeg = 0; tiltDeg <= 55; tiltDeg += 0.5) {
    for (let heightCm = 110; heightCm <= 200; heightCm += 2) {
      const cam = lens(imageW, imageH, { tiltDeg, heightCm });
      let cost = ((tiltDeg - USUAL.tiltDeg) / USUAL.tiltSpread) ** 2 + ((heightCm - USUAL.heightCm) / USUAL.heightSpread) ** 2;
      for (const r of usable) {
        const seen = cam.heightOf(r.base, r.top);
        // 10% off counts as one step; the cap stops a single bad reference from deciding.
        cost += seen && seen > 1 ? Math.min((Math.log(seen / r.height_cm) / 0.1) ** 2, 16) : 16;
      }
      if (cost < bestCost) { bestCost = cost; best = { tiltDeg, heightCm }; }
    }
  }
  return best;
}

/**
 * Direction of the long side (unit vector) and centre of the old table on the floor, measured from
 * the outline of its top. A side that runs away from the camera looks short in the photo, so this
 * can't be judged by eye. Null when the top is about as long as wide, or the size is impossible.
 */
export function measureTop(m: PlacementSpot, imageW: number, imageH: number, camera: Camera): { along: Point; centre: Point; short: number } | null {
  const high = m.old_top_height_cm ?? 0, outline = (m.old_top ?? []).filter(isPoint);
  if (outline.length < 6 || high < 30 || high > 115 || camera.heightCm <= high + 20) return null;
  const cam = lens(imageW, imageH, { ...camera, heightCm: camera.heightCm - high });   // the top's own level
  const flat = outline.map(cam.toFloor);
  if (!flat.every(isPointOrNull)) return null;
  // How the whole area is spread out, not its outermost points: a few inexact ones hardly matter.
  const o = flat[0]!;
  let area = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0;
  flat.forEach((p, i) => {
    const q = flat[(i + 1) % flat.length]!;
    const ax = p!.x - o.x, ay = p!.y - o.y, bx = q.x - o.x, by = q.y - o.y, c = ax * by - bx * ay;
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
  const mean = (vx + vy) / 2, spread = Math.hypot((vx - vy) / 2, vxy), turn = Math.atan2(2 * vxy, vx - vy) / 2;
  // The factor lies between that of a rectangle (3.46) and an ellipse (4).
  const long = 3.7 * Math.sqrt(mean + spread), short = 3.7 * Math.sqrt(Math.max(0, mean - spread));
  if (!(long >= short * 1.15 && short >= 35 && long <= 450)) return null;
  return { along: { x: Math.cos(turn), y: Math.sin(turn) }, centre: { x: o.x + cx, y: o.y + cy }, short };
}

/** Usual widths of a dining table and of a coffee table in cm; a tablecloth is easily traced a little too wide. */
const USUAL_WIDTH = { dining: [75, 130], coffee: [45, 90] };

/**
 * Corrects the camera height when it makes the old table impossibly wide or narrow, because the new
 * one would then come out too small or too large. Only the scale changes, not the direction.
 */
function fitToTop(camera: Camera, short: number, high: number): Camera {
  const [least, most] = high >= 60 ? USUAL_WIDTH.dining : USUAL_WIDTH.coffee;
  const scale = Math.min(most, Math.max(least, short)) / short;
  return { ...camera, heightCm: Math.min(200, high + (camera.heightCm - high) * scale) };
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

  // Feet that can be seen show best how the old table stands; otherwise its top does.
  let measured = kind === "table" && m.edge_from !== "table_feet" ? measureTop(m, imageW, imageH, camera) : null;
  if (measured) {
    camera = fitToTop(camera, measured.short, m.old_top_height_cm!);
    measured = measureTop(m, imageW, imageH, camera) ?? measured;
  }
  if (camera.heightCm <= size.heightCm + 20) return null;
  const cam = lens(imageW, imageH, camera);
  const spot = (measured && cam.toPhoto(measured.centre, 0)) ?? m.spot;

  /** Direction of the long side on the floor (chair: side to side, with its front at +width). */
  let along: (c: Point) => Point;
  if (kind === "chair") {
    const turn = ((m.spot.x <= imageW / 2 ? 1 : -1) * CHAIR_TURN_DEG * Math.PI) / 180;
    along = (c) => {
      const d = Math.hypot(c.x, c.y) || 1, tx = -c.x / d, ty = -c.y / d;   // towards the camera
      const fx = tx * Math.cos(turn) - ty * Math.sin(turn), fy = tx * Math.sin(turn) + ty * Math.cos(turn);
      return { x: fy, y: -fx };
    };
  } else if (measured) {
    const direction = measured.along;
    along = () => direction;
  } else {
    if (!isPoint(m.edge_start) || !isPoint(m.edge_end)) return null;
    const a = cam.toFloor(m.edge_start), b = cam.toFloor(m.edge_end);
    if (!a || !b) return null;
    const span = Math.hypot(b.x - a.x, b.y - a.y);
    if (span < 15) return null;
    along = () => ({ x: (b.x - a.x) / span, y: (b.y - a.y) / span });
  }

  const inside = (p: Point) => p.x >= 0 && p.x <= imageW && p.y >= 0 && p.y <= imageH;
  const boxAt = (at: Point): PlacementBox | null => {
    const c = cam.toFloor(at);
    if (!c) return null;
    const { x: ux, y: uy } = along(c);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
      const l = (i * size.lengthCm) / 2, w = (j * size.widthCm) / 2;
      return { x: c.x + ux * l - uy * w, y: c.y + uy * l + ux * w };
    });
    const top = corners.map((p) => cam.toPhoto(p, size.heightCm));
    const floor = corners.map((p) => cam.toPhoto(p, 0));
    if (![...top, ...floor].every(isPointOrNull)) return null;
    const box: PlacementBox = { top: top as Point[], floor: floor as Point[] };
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
    // Without a clear length, "across" and "along" mean nothing.
    if (kind === "table" && details && size.lengthCm >= size.widthCm * 1.1) {
      const onTop = (l: number, w: number) =>
        cam.toPhoto({ x: c.x + ux * l - uy * w, y: c.y + uy * l + ux * w }, size.heightCm);
      if (details.base) {
        const l = (size.lengthCm * details.base.length) / 200, w = (size.widthCm * details.base.width) / 200;
        const base = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) =>
          cam.toPhoto({ x: c.x + ux * i * l - uy * j * w, y: c.y + uy * i * l + ux * j * w }, 0));
        if (base.every(isPointOrNull)) box.base = base;
      }
      box.seams = details.seams.flatMap(({ runs, position }) => {
        const k = position / 100 - 0.5;
        const [from, to] = [-0.5, 0.5].map((end) => runs === "across"
          ? onTop(k * size.lengthCm, end * size.widthCm) : onTop(end * size.lengthCm, k * size.widthCm));
        return from && to ? [[from, to] as [Point, Point]] : [];
      });
    }
    return box;
  };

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
  outline(box.top, "#ff0000");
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
