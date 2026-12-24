/* eslint-disable @typescript-eslint/no-explicit-any */

// Finds where a new table or chair should stand in a room photo, plus objects of known height that
// placementGuide.ts uses to work out the camera. Claude is accurate with pixel positions of the
// image it sees, not percentages, so the client sends the photo at most 1536px (never resized).
//
// For a sofa it returns lines along the walls instead of one spot (used by sofaGuide.ts), and with
// { photos, kind: "sofa" } the shape of the sofa in the shop's photos.
//
// kind "front" returns outlines of the things standing in front of the sofa (used by keepObjects.ts).
//
// With { photos } instead, it tells which product photos show an extendable table closed. Shops
// mix photos of the closed and the extended table; sending both to the image model makes it draw
// a random length in between. (Same file because Vercel's Hobby plan allows 12 functions.)

export const config = {
  api: { bodyParser: { sizeLimit: "10mb" } },
  maxDuration: 45,
};

const point = {
  type: "object",
  properties: { x: { type: "number" }, y: { type: "number" } },
  required: ["x", "y"],
  additionalProperties: false,
};
const schema = {
  type: "object",
  properties: {
    floor_visible: { type: "boolean" },
    spot: point,
    edge_start: point,
    edge_end: point,
    refs: {
      type: "array",
      items: {
        type: "object",
        properties: { name: { type: "string" }, height_cm: { type: "number" }, base: point, top: point },
        required: ["name", "height_cm", "base", "top"],
        additionalProperties: false,
      },
    },
  },
  required: ["floor_visible", "spot", "edge_start", "edge_end", "refs"],
  additionalProperties: false,
};

const closedSchema = {
  type: "object",
  properties: {
    photos: {
      type: "array",
      items: {
        type: "object",
        properties: { photo: { type: "integer" }, state: { type: "string", enum: ["closed", "extended", "unclear"] } },
        required: ["photo", "state"],
        additionalProperties: false,
      },
    },
  },
  required: ["photos"],
  additionalProperties: false,
};

const closedPrompt = (count: number) => `These ${count} photos show the same table. Some tables extend: the top slides apart and extra panels go in the gap. For each photo say whether the table is "closed" (its shortest form) or "extended" (longer, with one or more inserted panels, or with the top pulled apart).

Look at the seams across the top: a closed extendable table usually has one seam in the middle or none; an extended one has two or more seams with a panel between them. Also compare how long the top is relative to the base, allowing for the camera angle. If the table is the same length in every photo, mark every photo "closed". Use "unclear" only if the top cannot be judged, for example in a close-up.`;

const line = {
  type: "object",
  properties: { start: point, end: point },
  required: ["start", "end"],
  additionalProperties: false,
};
const sofaSchema = {
  type: "object",
  properties: {
    floor_visible: { type: "boolean" },
    edges: {
      type: "array",
      items: {
        type: "object",
        properties: { along: { type: "string", enum: ["left", "right"] }, start: point, end: point },
        required: ["along", "start", "end"],
        additionalProperties: false,
      },
    },
    uprights: { type: "array", items: line },
    wall_marks: {
      type: "array",
      items: {
        type: "object",
        properties: { name: { type: "string" }, along: { type: "string", enum: ["left", "right"] }, at: point, height_cm: { type: "number" } },
        required: ["name", "along", "at", "height_cm"],
        additionalProperties: false,
      },
    },
    wall_base: {
      type: "array",
      items: {
        type: "object",
        properties: { along: { type: "string", enum: ["left", "right"] }, at: point },
        required: ["along", "at"],
        additionalProperties: false,
      },
    },
    refs: schema.properties.refs,
    corner: point, corner_left: point, corner_right: point, back_left: point, back_right: point,
  },
  required: ["floor_visible", "edges", "uprights", "wall_marks", "wall_base", "refs", "corner", "corner_left", "corner_right", "back_left", "back_right"],
  additionalProperties: false,
};
const shapeSchema = {
  type: "object",
  properties: {
    shape: { type: "string", enum: ["straight", "corner", "other"] },
    short_side: { type: "string", enum: ["left", "right", "none"] },
    section_depth_cm: { type: "number" },
    height_cm: { type: "number" },
  },
  required: ["shape", "short_side", "section_depth_cm", "height_cm"],
  additionalProperties: false,
};

const shapePrompt = (size: string) => `These shop photos show one sofa; the first is the main photo.${size ? ` It measures ${size} cm overall.` : ""}

- shape: "straight" for a sofa in one line, "corner" for an L-shape with exactly two sides (a long chaise at one end counts), "other" for a U-shape, a round sofa or anything else.
- short_side: for a corner sofa, the end at which the SHORTER side comes forward, as seen by someone standing in front of the sofa and looking at its seats. Allow for perspective: the side coming towards the camera looks longer than it is. "none" for the other shapes.
- section_depth_cm: how deep one side is from its back to the front of its seat, judged from the overall size.
- height_cm: total height from the floor to the top of the back cushions, judged from the overall size.`;

const sofaPrompt = (width: number, height: number) => `This room photo is ${width}x${height} pixels. A new sofa will replace the old one, standing with its back against the wall. Return every position as pixel coordinates of this image (x to the right, y down, origin top-left). Precision matters: the lines decide the angle at which the sofa is drawn.

The room has two wall directions at a right angle to each other. Picture the room corner behind the sofa: "left" is the wall that runs from that corner to the left in the photo, "right" the wall that runs from it to the right. If only one wall can be seen, call it "right"; "left" is then the direction at a right angle to it.

- floor_visible: false if there is no usable floor in the photo.
- edges: 4 to 8 long, straight edges that are LEVEL in reality and run exactly parallel to one of the two walls, at any height: window sill, window or picture frame top and bottom, rows of bricks, skirting board, radiator, floorboard joints, the front of built-in furniture. Give at least two for each direction where possible, some high and some low in the photo. For each, two points exactly on the edge, as far apart as it stays clearly visible. Leave out blankets, cushions, loose furniture that may stand at an angle, and anything curved.
- uprights: 1 to 4 edges that are vertical in reality (door frame, window frame, wall corner), start at the bottom, end at the top.
- wall_base: 0 to 4 points where one of these two walls, or its skirting board, VISIBLY meets the floor. Look beside and under the furniture and near doorways. These fix how far away the wall is, so only give points you can really see; an empty list is fine.
- wall_marks: 2 to 5 clearly visible points ON one of these two walls, or on something standing flat against it, whose height above the floor you know well: at = the point, height_cm = its height above the floor. They show how far away a wall is when its foot is hidden. Good choices: centre of a low wall socket about 30, window sill about 88, top of a radiator under a window about 75, top edge of the old sofa's backrest where it stands against the wall (about 85, or 100 with raised headrests; two points along it). Leave out sockets and switches higher than 100 cm.
- refs: 2 to 5 upright objects whose real height you know well and whose bottom touches the floor in clear view. For each: height_cm, base = the point where one vertical edge meets the floor, top = the top of that SAME vertical edge. Good choices: door frame about 205, dining table about 75, coffee table about 45, sofa armrest about 60, floor-standing speaker about 100. Leave out anything whose base is hidden or whose height you would be guessing.
- corner: where a corner sofa would have its outer back corner, ON THE FLOOR. If the old sofa is a corner sofa, use the floor point where its two backs meet; otherwise the room corner nearest to it. It is usually hidden behind furniture: work out where the two lines between wall and floor meet.
- corner_left, corner_right: ON THE FLOOR, one point further along the left wall and one further along the right wall, both starting from corner.
- back_left, back_right: ON THE FLOOR, the left and right end of the stretch of wall that a straight sofa's back would stand along, normally the longest straight back of the old sofa. The new sofa is centred between them.`;

const outline = { type: "array", items: point };
const frontSchema = {
  type: "object",
  properties: {
    parts: {
      type: "array",
      items: {
        type: "object",
        properties: { name: { type: "string" }, see_through: { type: "boolean" }, outline, openings: { type: "array", items: outline } },
        required: ["name", "see_through", "outline", "openings"],
        additionalProperties: false,
      },
    },
    old_sofa: { type: "array", items: outline },
  },
  required: ["parts", "old_sofa"],
  additionalProperties: false,
};

const frontPrompt = (width: number, height: number) => `This room photo is ${width}x${height} pixels. The sofa in it will be replaced, and everything standing in front of it or right beside it has to stay exactly as it is. Trace those things. Return every position as pixel coordinates of this image (x to the right, y down, origin top-left). An outline is a list of corner points in order around the shape, exactly on its visible edge: only the real corners for straight shapes (never points along a straight side), 10 to 24 evenly spread points for round ones. Follow the outer edge closely, and run along the photo's border where a thing is cut off by it.

- parts: one entry for each whole thing. name says in a few words what it is, with its colour, such as "wooden dining table with papers". Things that are NOT part of the sofa and either hide some of it from the camera, or stand on the floor in front of it or directly beside it: coffee table or dining table, chairs, stools, baskets, lamps, plants, shoes, toys. Things partly cut off by the edge of the photo count too. Include what lies on or hangs over them (cloth, vase, papers), in the same outline where it is attached.
  outline: ONE line around the outside of the whole thing with everything on it, from its top down to its feet. Between two feet it runs straight from foot to foot. Trace only what is visible.
  openings: the gaps inside that outline through which nothing but floor, wall or sofa is seen: between and beside the legs under a table, between a shelf and the board above it, between the two halves of a chair's back. One outline for each separate gap, as large as the gap really is. An opening ends where any part of the thing begins: look closely for the thin or dark ones, such as a frame or second board under the table top, rails, crossbars, a shelf edge, the things lying on a shelf, and legs further back; none of these may lie inside an opening. A gap that is open at the bottom, between two feet, continues a little below the line from foot to foot. Leave out gaps that are only a few pixels wide. Empty for things without gaps.
  see_through: true ONLY for things through which the background is clearly seen: clear glass (vase, glass top), loose twigs or thin leaves, lace. False for everything else, also for milky or tinted plastic, storage boxes and baskets. Trace those as entries of their own, also when they stand on a table; the solid flowers or wrapping next to them are another entry.
  Leave out the sofa itself, its footstool or loose sections, and everything lying ON the sofa (cushions, blankets, bags, clothes, remotes): those disappear with it. Leave out things standing behind the sofa, things further than about 30 cm from it that hide none of it, rugs, curtains, and anything on the walls. An empty list is fine. Before you answer, go over each thing once more: whatever lies outside the outline or inside an opening will be missing from the final picture.
- old_sofa: one or more outlines around the visible area of the old sofa, with its footstool or loose sections and everything lying on it.`;

const parseImage = (dataUrl: unknown) => String(dataUrl ?? "").match(/^data:([^;]+);base64,(.+)$/);
const imageBlock = (m: RegExpMatchArray) =>
  ({ type: "image", source: { type: "base64", media_type: m[1], data: m[2] } });

/** Asks Claude for an answer in the given shape. Null when it fails; the client copes with that. */
async function ask(key: string, name: string, effort: string, answer: object, content: object[]) {
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model:         "claude-sonnet-5-6",
        max_tokens:    8000,   // includes the model's thinking
        output_config: { effort, format: { type: "json_schema", schema: answer } },
        messages: [{ role: "user", content }],
      }),
    });
    if (!response.ok) {
      console.error(`${name} API error:`, response.status, (await response.text()).slice(0, 600));
      return null;
    }
    const data = await response.json() as any;
    if (data?.stop_reason !== "end_turn") {
      console.error(`${name} stopped early:`, data?.stop_reason);
      return null;
    }
    const parsed = JSON.parse((data.content ?? []).find((b: any) => b.type === "text")?.text ?? "");
    console.log(`${name} result:`, JSON.stringify(parsed), "usage:", JSON.stringify(data.usage));
    return parsed;
  } catch (err) {
    console.error(`${name} error:`, err);
    return null;
  }
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).end();
  let from = "";
  try { from = new URL(String(req.headers.origin || req.headers.referer || "")).host.toLowerCase(); } catch { /* no valid origin */ }
  if (!from || from !== String(req.headers.host || "").toLowerCase()) return res.status(403).json({ error: "forbidden" });

  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) return res.status(500).json({ error: "ANTHROPIC_API_KEY not set" });

  const { imageDataUrl, width, height, photos, kind } = req.body as
    { imageDataUrl?: string; width?: number; height?: number; photos?: string[]; kind?: string };

  if (photos && kind === "sofa") {
    const images = Array.isArray(photos) ? photos.map(parseImage).filter((m) => m !== null) : [];
    if (images.length < 1 || images.length > 4 || images.length !== photos.length)
      return res.status(400).json({ error: "Expected 1 to 4 photos" });
    const size = [width, height].every((n) => Number.isFinite(n)) ? `${width} x ${height}` : "";
    return res.json(await ask(key, "claude-sofa-shape", "low", shapeSchema, [
      ...images.flatMap((m, i) => [{ type: "text", text: `Photo ${i + 1}:` }, imageBlock(m)]),
      { type: "text", text: shapePrompt(size) },
    ]));
  }

  if (photos) {
    const images = Array.isArray(photos) ? photos.map(parseImage).filter((m) => m !== null) : [];
    if (images.length < 2 || images.length > 4 || images.length !== photos.length)
      return res.status(400).json({ error: "Expected 2 to 4 photos" });
    return res.json(await ask(key, "claude-closed", "low", closedSchema, [
      ...images.flatMap((m, i) => [{ type: "text", text: `Photo ${i + 1}:` }, imageBlock(m)]),
      { type: "text", text: closedPrompt(images.length) },
    ]));
  }

  const match = parseImage(imageDataUrl);
  if (!match || !Number.isInteger(width) || !Number.isInteger(height))
    return res.status(400).json({ error: "Missing or invalid image" });

  if (kind === "sofa")
    return res.json(await ask(key, "claude-place-sofa", "low", sofaSchema, [imageBlock(match), { type: "text", text: sofaPrompt(width!, height!) }]));

  if (kind === "front")
    return res.json(await ask(key, "claude-front", "low", frontSchema, [imageBlock(match), { type: "text", text: frontPrompt(width!, height!) }]));

  const item = kind === "chair" ? "chair" : "table";
  const spotText = item === "chair"
    ? "the point ON THE FLOOR directly under the centre of the new chair, which is shown standing free as the subject of the photo. Use the middle of the open floor area nearest to the centre of the photo, in front of any sofa or bed. Keep about 60 cm of clear floor between the new chair and all other furniture where the room allows, and never choose a spot where something nearer to the camera would hide it. Only if an existing full-size chair already stands free in the middle of the room, use the floor point under its centre, because the new chair replaces it. Ignore chairs at a table, along a wall or near the edge of the photo, and children's chairs: they stay."
    : "the point ON THE FLOOR directly under the centre of the new table. If an existing table is fully visible, use the floor point under its centre, because the new table replaces it. If there is no table, or it is cut off by the edge of the photo, use the middle of the largest open floor area, in front of any sofa or bed.";

  const prompt = `This room photo is ${width}x${height} pixels. A new ${item} will be placed in it. Return every position as pixel coordinates of this image (x to the right, y down, origin top-left).

- floor_visible: false if there is no usable open floor in the photo.
- spot: ${spotText}
- edge_start, edge_end: two points ON THE FLOOR, as far apart as you can see clearly, along one straight line that ${item === "chair" ? "shows how the room is oriented. Use the line" : "the table's LONG side should run parallel to. Use the feet along the long side of the existing table if it is fully visible. Otherwise use the line"} where the front of the sofa section, or the wall, that most directly faces the camera meets the floor.
- refs: 2 to 5 upright objects whose real height you know well and whose bottom touches the floor in clear view. For each: height_cm, base = the point where one vertical edge meets the floor, top = the top of that SAME vertical edge, directly above base in reality. Good choices: door frame about 205, table leg to table top about 75 (coffee table about 45), sofa armrest about 60, kitchen counter about 90, floor-standing speaker about 100. Pick objects at different distances from the camera. Leave out anything whose base is hidden or whose height you would be guessing.`;

  return res.json(await ask(key, "claude-place", "medium", schema, [imageBlock(match), { type: "text", text: prompt }]));
}
