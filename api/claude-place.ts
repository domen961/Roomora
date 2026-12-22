/* eslint-disable @typescript-eslint/no-explicit-any */

// Finds where a new table should stand in a room photo, plus objects of known height that
// placementGuide.ts uses to work out the camera. Claude is accurate with pixel positions of the
// image it sees, not percentages, so the client sends the photo at most 1536px (never resized).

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

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).end();
  let from = "";
  try { from = new URL(String(req.headers.origin || req.headers.referer || "")).host.toLowerCase(); } catch { /* no valid origin */ }
  if (!from || from !== String(req.headers.host || "").toLowerCase()) return res.status(403).json({ error: "forbidden" });

  const { imageDataUrl, width, height } = req.body as { imageDataUrl: string; width: number; height: number };
  const match = imageDataUrl?.match(/^data:([^;]+);base64,(.+)$/);
  if (!match || !Number.isInteger(width) || !Number.isInteger(height))
    return res.status(400).json({ error: "Missing or invalid image" });

  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) return res.status(500).json({ error: "ANTHROPIC_API_KEY not set" });

  const prompt = `This room photo is ${width}x${height} pixels. A new table will be placed in it. Return every position as pixel coordinates of this image (x to the right, y down, origin top-left).

- floor_visible: false if there is no usable open floor in the photo.
- spot: the point ON THE FLOOR directly under the centre of the new table. If an existing table is fully visible, use the floor point under its centre, because the new table replaces it. If there is no table, or it is cut off by the edge of the photo, use the middle of the largest open floor area, in front of any sofa or bed.
- edge_start, edge_end: two points ON THE FLOOR, as far apart as you can see clearly, along one straight line that the table's LONG side should run parallel to. Use the feet along the long side of the existing table if it is fully visible. Otherwise use the line where the front of the sofa section, or the wall, that most directly faces the camera meets the floor.
- refs: 2 to 5 upright objects whose real height you know well and whose bottom touches the floor in clear view. For each: height_cm, base = the point where one vertical edge meets the floor, top = the top of that SAME vertical edge, directly above base in reality. Good choices: door frame about 205, table leg to table top about 75 (coffee table about 45), sofa armrest about 60, kitchen counter about 90, floor-standing speaker about 100. Pick objects at different distances from the camera. Leave out anything whose base is hidden or whose height you would be guessing.`;

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model:         "claude-sonnet-5-6",
        max_tokens:    8000,   // includes the model's thinking
        output_config: { effort: "medium", format: { type: "json_schema", schema } },
        messages: [{
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: match[1], data: match[2] } },
            { type: "text", text: prompt },
          ],
        }],
      }),
    });
    if (!response.ok) {
      console.error("claude-place API error:", response.status, (await response.text()).slice(0, 600));
      return res.json(null);  // the client then places the table without a guide
    }
    const data = await response.json() as any;
    if (data?.stop_reason !== "end_turn") {
      console.error("claude-place stopped early:", data?.stop_reason);
      return res.json(null);
    }
    const text = (data.content ?? []).find((b: any) => b.type === "text")?.text ?? "";
    const parsed = JSON.parse(text);
    console.log("claude-place result:", JSON.stringify(parsed), "usage:", JSON.stringify(data.usage));
    return res.json(parsed);
  } catch (err) {
    console.error("claude-place error:", err);
    return res.json(null);
  }
}
