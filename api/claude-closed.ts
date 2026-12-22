/* eslint-disable @typescript-eslint/no-explicit-any */

// Extendable tables: finds which product photos show the table closed (at its shortest).
// Shops mix photos of the closed and the extended table; sending both to the image model makes
// it draw a random length in between.

export const config = {
  api: { bodyParser: { sizeLimit: "10mb" } },
  maxDuration: 30,
};

const schema = {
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

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).end();
  let from = "";
  try { from = new URL(String(req.headers.origin || req.headers.referer || "")).host.toLowerCase(); } catch { /* no valid origin */ }
  if (!from || from !== String(req.headers.host || "").toLowerCase()) return res.status(403).json({ error: "forbidden" });

  const { images } = req.body as { images: string[] };
  const parts = Array.isArray(images) ? images.map((i) => String(i).match(/^data:([^;]+);base64,(.+)$/)) : [];
  if (parts.length < 2 || parts.length > 4 || parts.some((p) => !p))
    return res.status(400).json({ error: "Expected 2 to 4 images" });

  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) return res.status(500).json({ error: "ANTHROPIC_API_KEY not set" });

  const prompt = `These ${parts.length} photos show the same table. Some tables extend: the top slides apart and extra panels go in the gap. For each photo say whether the table is "closed" (its shortest form) or "extended" (longer, with one or more inserted panels, or with the top pulled apart).

Look at the seams across the top: a closed extendable table usually has one seam in the middle or none; an extended one has two or more seams with a panel between them. Also compare how long the top is relative to the base, allowing for the camera angle. If the table is the same length in every photo, mark every photo "closed". Use "unclear" only if the top cannot be judged, for example in a close-up.`;

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model:         "claude-sonnet-5-6",
        max_tokens:    4000,   // includes the model's thinking
        output_config: { effort: "low", format: { type: "json_schema", schema } },
        messages: [{
          role: "user",
          content: [
            ...parts.flatMap((p, i) => [
              { type: "text", text: `Photo ${i + 1}:` },
              { type: "image", source: { type: "base64", media_type: p![1], data: p![2] } },
            ]),
            { type: "text", text: prompt },
          ],
        }],
      }),
    });
    if (!response.ok) {
      console.error("claude-closed API error:", response.status, (await response.text()).slice(0, 600));
      return res.json(null);  // the client then uses all photos
    }
    const data = await response.json() as any;
    if (data?.stop_reason !== "end_turn") {
      console.error("claude-closed stopped early:", data?.stop_reason);
      return res.json(null);
    }
    const parsed = JSON.parse((data.content ?? []).find((b: any) => b.type === "text")?.text ?? "");
    console.log("claude-closed result:", JSON.stringify(parsed), "usage:", JSON.stringify(data.usage));
    return res.json(parsed);
  } catch (err) {
    console.error("claude-closed error:", err);
    return res.json(null);
  }
}
