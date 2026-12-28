/* eslint-disable @typescript-eslint/no-explicit-any */

import { serviceFailed } from "./_alert.js";
import { visitorMayRead } from "./_guard.js";

// Finds where a new table or chair should stand in a room photo, plus objects of known height that
// placementGuide.ts uses to work out the camera. Claude is accurate with pixel positions of the
// image it sees, not percentages, so the client sends the photo at most 1536px (never resized).
//
// For a sofa it returns lines along the walls instead of one spot (used by sofaGuide.ts), and with
// { photos, kind: "sofa" } the shape of the sofa in the shop's photos.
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

// For a table also the top of the old one: its legs are often hidden by a tablecloth or chairs.
const tableSchema = {
  ...schema,
  properties: {
    ...schema.properties,
    edge_from: { type: "string", enum: ["table_feet", "table_top", "room"] },
    old_top: { type: "array", items: { ...point, properties: { ...point.properties, seen: { type: "boolean" } }, required: [...point.required, "seen"] } },
    old_top_height_cm: { type: "number" },
    free_floor: { type: "array", items: point },
  },
  required: [...schema.required, "edge_from", "old_top", "old_top_height_cm", "free_floor"],
};

const closedSchema = {
  type: "object",
  properties: {
    photos: {
      type: "array",
      items: {
        type: "object",
        properties: {
          photo: { type: "integer" },
          state: { type: "string", enum: ["closed", "extended", "unclear"] },
          seams: {
            type: "array",
            items: {
              type: "object",
              properties: { runs: { type: "string", enum: ["across", "along"] }, position: { type: "number" } },
              required: ["runs", "position"],
              additionalProperties: false,
            },
          },
        },
        required: ["photo", "state", "seams"],
        additionalProperties: false,
      },
    },
    base: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["pedestal", "other"] },
        length_percent: { type: "number" },
        width_percent: { type: "number" },
      },
      required: ["kind", "length_percent", "width_percent"],
      additionalProperties: false,
    },
    top: {
      type: "object",
      properties: {
        shape: { type: "string", enum: ["straight", "oval", "other"] },
        corner_percent: { type: "number" },
      },
      required: ["shape", "corner_percent"],
      additionalProperties: false,
    },
  },
  required: ["photos", "base", "top"],
  additionalProperties: false,
};

const closedPrompt = (count: number) => `These ${count} photos show the same table. Some tables extend: the top slides apart and extra panels go in the gap. For each photo say whether the table is "closed" (its shortest form) or "extended" (longer, with one or more inserted panels, or with the top pulled apart).

Look at the seams across the top: a closed extendable table usually has one seam in the middle or none; an extended one has two or more seams with a panel between them. Also compare how long the top is relative to the base, allowing for the camera angle. If the table is the same length in every photo, mark every photo "closed". Use "unclear" only if the top cannot be judged, for example in a close-up.

For each photo also list the seams: the joint lines you can really see in the table's top. Leave out wood grain, reflections and the edge of the top; an empty list if there are none. runs: "across" if the seam goes from one LONG side of the top to the other, "along" if it goes from one END to the other. Judge this by the table itself, not by the direction on the page. position: where it lies, in percent. For "across", 0 is the end of the table on the left of the photo and 100 the other end; for "along", 0 is the long side nearer to the camera and 100 the other one. A seam exactly in the middle is 50.

base: kind is "pedestal" if the table stands on ONE solid central column or block, "other" for separate legs, two supports or anything else. For a pedestal, give the area it covers at FLOOR level: length_percent = its size along the table's length, in percent of the length of the CLOSED top; width_percent = its size along the table's width, in percent of the width of the top. A photo straight from the front shows only the length; judge the width from a photo that shows the table at an angle, allowing for perspective. Use 0 for both if the kind is "other".

top: the outline of the CLOSED top seen from straight above. shape: "straight" if the long sides are straight in the middle, whatever the corners are like; "oval" if the whole edge is one continuous curve like an ellipse; "other" for anything else. A photo from the front flattens the curves: rounded ends then look pointed, so judge by the photo that shows most of the surface. corner_percent, for "straight" only: the radius of the rounded corners in percent of the WIDTH of the top. 0 = sharp corners, about 10 = slightly rounded, 50 = each end is a full half circle, as on a running track. Use 0 for the other shapes.`;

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
      const detail = await response.text();
      console.error(`${name} API error:`, response.status, detail.slice(0, 600));
      await serviceFailed("readings", response.status, detail);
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
  if (!(await visitorMayRead(req, res))) return;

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

  const item = kind === "chair" ? "chair" : "table";
  const spotText = item === "chair"
    ? "the point ON THE FLOOR directly under the centre of the new chair, which is shown standing free as the subject of the photo. Use the middle of the open floor area nearest to the centre of the photo, in front of any sofa or bed. Keep about 60 cm of clear floor between the new chair and all other furniture where the room allows, and never choose a spot where something nearer to the camera would hide it. Only if an existing full-size chair already stands free in the middle of the room, use the floor point under its centre, because the new chair replaces it. Ignore chairs at a table, along a wall or near the edge of the photo, and children's chairs: they stay."
    : "the point ON THE FLOOR directly under the centre of the new table. If an existing table is fully visible, use the floor point under its centre, because the new table replaces it. If there is no table, or it is cut off by the edge of the photo, use the middle of the largest open floor area, in front of any sofa or bed.";

  const prompt = `This room photo is ${width}x${height} pixels. A new ${item} will be placed in it. Return every position as pixel coordinates of this image (x to the right, y down, origin top-left).

- floor_visible: false if there is no usable open floor in the photo.
- spot: ${spotText}
- edge_start, edge_end: two points ON THE FLOOR, as far apart as you can see clearly, along one straight line that ${item === "chair" ? "shows how the room is oriented. Use the line" : "the table's LONG side should run parallel to. If there is an existing table, that is ITS long side: use the feet along that side if you can see where they touch the floor. If its feet are hidden, for example by a tablecloth or chairs, use a line on the floor parallel to the long side of its top. Judge that by its real shape, not by how it looks in the photo: a side running away from the camera looks much shorter than it is, and more chairs stand along the long sides than at the ends. Only if there is no table use the line"} where the front of the sofa section, or the wall, that most directly faces the camera meets the floor.${item === "table" ? `
- edge_from: "table_feet" if edge_start and edge_end are feet of the existing table that you can see, "table_top" if you worked them out from its top, "room" if you used the sofa or a wall.
- old_top: 10 to 16 points around the outer edge of the existing table's TOP, in order, evenly spread, with one point exactly on every corner. The edges must be right: put the points precisely on them, above all along the side nearest to the camera, because the new table is given the same direction. seen: true if the edge itself is visible at that point, false if something hides it there and you continued its line. Under a tablecloth follow the fold where the cloth bends down, not its lower hem. Where objects or people cover the edge, continue its line behind them. An empty list if there is no table or part of its top is outside the photo.
- old_top_height_cm: how high that top is above the floor, about 75 for a dining table and 45 for a coffee table; 0 without a table.
- free_floor: 8 to 20 points ON THE FLOOR, in order, around the whole connected area of floor on which the new table could stand without touching or covering anything that stays. Think of a floor plan seen from above: everything that stays blocks the floor it stands on AND the floor below any part that sticks out, such as the top of another table, a seat or an armrest. So beside a table that stays, the line runs on the floor vertically below the edge of its top, not along its legs. Follow the feet and lower edges of furniture, walls and shelves. Something nearer to the camera that hides part of the floor blocks only the floor it really stands on: continue the line behind it. Where the open floor runs out of the photo, follow the edge of the photo. Rugs, toys, shoes and other small loose things do not block the floor. A fully visible table that the new one replaces does not block it either, nor do the chairs around that table. Draw the area as it really is, even if it is too small for a table; an empty list if there is no open floor.` : ""}
- refs: 2 to 5 upright objects whose real height you know well and whose bottom touches the floor in clear view. For each: height_cm, base = the point where one vertical edge meets the floor, top = the top of that SAME vertical edge, directly above base in reality. Good choices: door frame about 205, table leg to table top about 75 (coffee table about 45), sofa armrest about 60, kitchen counter about 90, floor-standing speaker about 100. Pick objects at different distances from the camera. Leave out anything whose base is hidden or whose height you would be guessing.`;

  return res.json(await ask(key, "claude-place", "medium", item === "table" ? tableSchema : schema, [imageBlock(match), { type: "text", text: prompt }]));
}
