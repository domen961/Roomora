/* eslint-disable @typescript-eslint/no-explicit-any */

import { claim, clearOld, collect, forget, holdResult, isJob } from "./_held.js";
import { serviceFailed } from "./_alert.js";
import { clearUsage, refusePicture, renewPoints, returnPicture } from "./_guard.js";

// Server proxy to OpenAI's image-edit endpoint. Takes the room photo + product
// reference images (as data URLs) plus a prompt, forwards them as multipart to OpenAI, and
// returns the edited image as a data URL. Keeps OPENAI_API_KEY server-side (never in the client).
//
// Every picture needs a `ticket`, paid for with one of the shop's points (/api/use-gen-point), or
// the sign-in of a superadmin (our own test page).
//
// With a `job` ID the answer is also held for a few minutes, for a phone that lost its connection:
//   { job, action: "collect" } → the held answer (X-Picture: held), 202 still working, 404 unknown
//   { job, action: "forget" }  → deletes it
// GET (a daily task, see vercel.json) deletes everything that was never collected,
// clears old counters and renews the monthly points.

export const config = {
  api: { bodyParser: { sizeLimit: "20mb" }, responseLimit: false },
  maxDuration: 60,   // gpt-image-1 edits can take 20-40s; default 10s would time out (60 = Hobby max)
};

const PLACEMENT_MODEL = "gpt-image-2.6-sunburst";
const MAX_PIXELS = 5_100_000;   // the largest the app asks for (upholstery), with its rounding
const MAX_IMAGES = 8;

const sizeAllowed = (size: unknown) => {
  if (size === undefined || size === "auto") return true;
  const m = /^(\d{2,4})x(\d{2,4})$/.exec(String(size));
  return !!m && Number(m[1]) * Number(m[2]) <= MAX_PIXELS;
};

function dataUrlToBlob(dataUrl: string): { blob: Blob; ext: string } | null {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  const mime = m[1];
  const buf = Buffer.from(m[2], "base64");
  const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
  return { blob: new Blob([buf], { type: mime }), ext };
}

export default async function handler(req: any, res: any) {
  if (req.method === "GET") { await Promise.all([clearOld(), clearUsage(), renewPoints()]); return res.status(204).end(); }
  if (req.method !== "POST") return res.status(405).end();
  { const _o=String(req.headers.origin||req.headers.referer||""); let _h=""; try{_h=new URL(_o).host.toLowerCase();}catch{} if(!_h||_h!==String(req.headers.host||"").toLowerCase()){res.status(403).json({error:"forbidden"});return;} }

  const { action } = req.body ?? {};
  const job = isJob(req.body?.job) ? req.body.job : null;
  if (action) {
    if (!job) return res.status(400).json({ error: "Missing job" });
    if (action === "forget") { await forget(job); return res.status(204).end(); }
    try {
      const held = await collect(job);
      if (held === "working") return res.status(202).json({ state: "working" });
      if (!held) return res.status(404).json({ state: "unknown" });
      res.setHeader("X-Picture", "held");
      return res.status(held.status).json(held.body);
    } catch (err) {
      console.error("held picture, collect:", err);
      return res.status(503).json({ error: "storage unavailable" });
    }
  }

  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return res.status(500).json({ error: "OPENAI_API_KEY not set" });

  const { prompt, images, size, quality, model, markup, ticket } = req.body as {
    prompt: string; images: string[]; size?: string; quality?: string; model?: string; markup?: string; ticket?: string;
  };
  if (!prompt || !Array.isArray(images) || images.length === 0)
    return res.status(400).json({ error: "Missing prompt or images" });
  if (images.length > MAX_IMAGES || !sizeAllowed(size)) return res.status(400).json({ error: "Too large" });
  const q = quality === "low" ? "low" : "medium";   // "high" costs several times as much and isn't used

  if (job && !(await claim(job))) {
    // The same request again: wait for the first one's picture.
    for (let i = 0; i < 20; i++) {
      const held = await collect(job).catch(() => null);
      if (held && held !== "working") return res.status(held.status).json(held.body);
      await new Promise((done) => setTimeout(done, 2_000));
    }
    return res.status(202).json({ state: "working" });
  }
  const cleared = job ? clearOld() : null;

  // Hold the answer first (never waiting long for it), then send it.
  const answer = async (status: number, body: object) => {
    if (job) {
      const held = holdResult(job, { status, body });
      await Promise.race([Promise.all([held, cleared]), new Promise((done) => setTimeout(done, 4_000))]);
    }
    return res.status(status).json(body);
  };

  // After the job was claimed, so the same request sent twice counts once.
  const refusal = await refusePicture(req, ticket);
  if (refusal) return answer(refusal.status, { error: refusal.error });

  try {
    const form = new FormData();
    const isPlacement = model === PLACEMENT_MODEL;
    form.append("model", isPlacement ? PLACEMENT_MODEL : "gpt-image-2");
    if (isPlacement) form.append("complexity", "low");   // OpenAI: suits focused edits, fewer unwanted changes
    form.append("prompt", prompt);
    form.append("size", size || "auto");
    form.append("quality", q);               // low | medium
    // JPEG: a PNG of 3 MB took 40 seconds to download on a slow connection, and large ones exceed
    // the 4.5 MB the server may send back.
    const [across, down] = String(size ?? "").split("x").map(Number);
    const large = across * down > 2_400_000;
    if (isPlacement) { form.append("output_format", "jpeg"); form.append("output_compression", large ? "90" : "95"); }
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
      if (r.status < 500) await returnPicture(ticket);   // refused before anything was made
      await serviceFailed("pictures", r.status, errText);
      return answer(502, { error: "openai image failed", status: r.status, detail: errText.slice(0, 400) });
    }
    const data = await r.json() as any;
    const b64 = data?.data?.[0]?.b64_json;
    if (!b64) return answer(502, { error: "no image returned" });
    if (data?.usage) console.log("openai-image usage:", JSON.stringify(data.usage));
    return answer(200, { image: `data:image/${isPlacement ? "jpeg" : "png"};base64,${b64}`, usage: data?.usage ?? null });
  } catch (err) {
    console.error("openai-image exception:", err);
    await serviceFailed("pictures", null);
    return answer(500, { error: "openai image exception", detail: err instanceof Error ? err.message : String(err) });
  }
}
