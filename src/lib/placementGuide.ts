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
}

export interface Size { lengthCm: number; widthCm: number; heightCm: number }

/** Corners in photo pixels, in the same order for both: around the tabletop / the floor. */
export interface PlacementBox { top: Point[]; floor: Point[]; front?: [Point, Point] }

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
 * Returns the outline in the photo, or null when the measurements don't make sense. A table runs
 * parallel to the measured edge; a chair is turned a little away from the camera, towards the
 * wider side of the photo. For a chair, length is its width from side to side.
 */
export function computePlacement(
  m: PlacementSpot, imageW: number, imageH: number, size: Size, kind: "table" | "chair" = "table",
): PlacementBox | null {
  if (!m.floor_visible || !isPoint(m.spot)) return null;
  const camera = findCamera(m.refs ?? [], imageW, imageH);
  if (!camera || camera.heightCm <= size.heightCm + 20) return null;
  const cam = lens(imageW, imageH, camera);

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
    if (!isPoint(m.edge_start) || !isPoint(m.edge_end)) return null;
    const a = cam.toFloor(m.edge_start), b = cam.toFloor(m.edge_end);
    if (!a || !b) return null;
    const span = Math.hypot(b.x - a.x, b.y - a.y);
    if (span < 15) return null;
    along = () => ({ x: (b.x - a.x) / span, y: (b.y - a.y) / span });
  }

  const boxAt = (spot: Point): PlacementBox | null => {
    const c = cam.toFloor(spot);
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
    }
    return box;
  };
  const inside = (p: Point) => p.x >= 0 && p.x <= imageW && p.y >= 0 && p.y <= imageH;

  // Use the measured spot. If the table would be cut off there, slide it towards the middle, and
  // accept one corner outside the photo only when nothing better exists.
  const middle = { x: imageW / 2, y: Math.min(m.spot.y, imageH * 0.7) };
  for (const cornersNeeded of [4, 3]) {
    for (let k = 0; k <= 1; k += 0.1) {
      const box = boxAt({ x: m.spot.x + (middle.x - m.spot.x) * k, y: m.spot.y + (middle.y - m.spot.y) * k });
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
  return canvas.toDataURL("image/png");
}
