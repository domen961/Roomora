/* eslint-disable @typescript-eslint/no-explicit-any */

// Server proxy to OpenAI's image-edit endpoint. Takes the room photo + product
// reference images (as data URLs) plus a prompt, forwards them as multipart to OpenAI, and
// returns the edited image as a data URL. Keeps OPENAI_API_KEY server-side (never in the client).

export const config = {
  api: { bodyParser: { sizeLimit: "20mb" }, responseLimit: false },
  maxDuration: 60,   // gpt-image-1 edits can take 20-40s; default 10s would time out (60 = Hobby max)
};

const PLACEMENT_MODEL = "gpt-image-2.6-sunburst";

function dataUrlToBlob(dataUrl: string): { blob: Blob; ext: string } | null {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  const mime = m[1];
  const buf = Buffer.from(m[2], "base64");
  const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
  return { blob: new Blob([buf], { type: mime }), ext };
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).end();
  { const _o=String(req.headers.origin||req.headers.referer||""); let _h=""; try{_h=new URL(_o).host.toLowerCase();}catch{} if(!_h||_h!==String(req.headers.host||"").toLowerCase()){res.status(403).json({error:"forbidden"});return;} }

  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return res.status(500).json({ error: "OPENAI_API_KEY not set" });

  const { prompt, images, size, quality, model, markup } = req.body as {
    prompt: string; images: string[]; size?: string; quality?: string; model?: string; markup?: string;
  };
  if (!prompt || !Array.isArray(images) || images.length === 0)
    return res.status(400).json({ error: "Missing prompt or images" });
  const q = ["low", "medium", "high"].includes(String(quality)) ? String(quality) : "medium";

  try {
    const form = new FormData();
    const isPlacement = model === PLACEMENT_MODEL;
    form.append("model", isPlacement ? PLACEMENT_MODEL : "gpt-image-2");
    if (isPlacement) form.append("complexity", "low");   // OpenAI: suits focused edits, fewer unwanted changes
    form.append("prompt", prompt);
    form.append("size", size || "auto");
    form.append("quality", q);               // low | medium | high (client-overridable; default medium)
    // Large pictures as JPEG: as PNG they exceed the 4.5 MB the server may send back.
    const [across, down] = String(size ?? "").split("x").map(Number);
    const large = isPlacement && across * down > 2_400_000;
    if (large) { form.append("output_format", "jpeg"); form.append("output_compression", "90"); }
    // Transparent drawing over the first image, showing where the product goes (2.5/2.6 only).
    const guide = isPlacement && markup ? dataUrlToBlob(markup) : null;
    if (guide) form.append("markup", guide.blob, "guide.png");
    images.forEach((dataUrl, i) => {
      const conv = dataUrlToBlob(dataUrl);
      if (conv) form.append("image[]", conv.blob, `image_${i}.${conv.ext}`);
    });

    const r = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form as any,
    });

    if (!r.ok) {
      const errText = await r.text();
      console.error("openai-image error:", r.status, errText.slice(0, 600));
      return res.status(502).json({ error: "openai image failed", status: r.status, detail: errText.slice(0, 400) });
    }
    const data = await r.json() as any;
    const b64 = data?.data?.[0]?.b64_json;
    if (!b64) return res.status(502).json({ error: "no image returned" });
    if (data?.usage) console.log("openai-image usage:", JSON.stringify(data.usage));
    return res.json({ image: `data:image/${large ? "jpeg" : "png"};base64,${b64}`, usage: data?.usage ?? null });
  } catch (err) {
    console.error("openai-image exception:", err);
    return res.status(500).json({ error: "openai image exception", detail: err instanceof Error ? err.message : String(err) });
  }
}
