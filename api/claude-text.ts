/* eslint-disable @typescript-eslint/no-explicit-any */

// { prompt } runs a text prompt through Claude Haiku and returns the raw text (expected to be
// JSON); the product import in the admin uses it.
//
// { photos } picks the main photo and extra angles of a product imported in the admin.
//
// { auto } adds a product from the shop page a visitor is on; see _auto-product.ts.
//
// They share this file because Vercel's Hobby plan allows 12 functions.

import { askClaudeForJson, ClaudeError } from "./_claude.js";
import { addAutoProduct } from "./_auto-product.js";
import { choosePhotos } from "./_photos.js";
import { shopMayRead, visitorMayRead } from "./_guard.js";

export const config = {
  api: { bodyParser: { sizeLimit: "4mb" } },
  maxDuration: 60,
};

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).end();
  { const _o=String(req.headers.origin||req.headers.referer||""); let _h=""; try{_h=new URL(_o).host.toLowerCase();}catch{} if(!_h||_h!==String(req.headers.host||"").toLowerCase()){res.status(403).json({error:"forbidden"});return;} }

  const { prompt, auto, photos } = (req.body ?? {}) as { prompt?: string; auto?: any; photos?: any };

  // Visitors may only have shop pages read; a free prompt is for signed-in shops.
  if (!(await (auto ? visitorMayRead(req, res, "auto") : shopMayRead(req, res)))) return;

  if (auto) {
    try {
      const { status, body } = await addAutoProduct(auto, String(req.headers.host ?? ""));
      return res.status(status).json(body);
    } catch (err) {
      console.error("auto-product error:", err);
      return res.status(500).json({ error: "failed" });
    }
  }

  if (photos) {
    try {
      return res.json({ chosen: await choosePhotos(photos) });
    } catch (err) {
      console.error("photo choice error:", err);
      return res.status(500).json({ error: "failed" });
    }
  }

  if (!prompt) return res.status(400).json({ error: "Missing prompt" });
  try {
    return res.json({ text: await askClaudeForJson(prompt) });
  } catch (err) {
    console.error("claude-text error:", err);
    return res.status(err instanceof ClaudeError ? err.status : 500)
      .json({ error: err instanceof Error ? err.message : String(err) });
  }
}
