/* eslint-disable @typescript-eslint/no-explicit-any */

import { buyTicket, isTicket } from "./_guard.js";

export const config = {
  api: { bodyParser: { sizeLimit: "1mb" } },
};

/**
 * POST { merchantId, check: true }  is there a point left? Takes nothing.
 * POST { merchantId, ticket }       takes one point; `ticket` (a new random ID) then pays for one
 *                                   picture at /api/openai-image. Sending the same one again is free.
 * → { ok: true } or { ok: false, error: "no_points" | "too_many" | ... }
 */
export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).end();
  { const _o=String(req.headers.origin||req.headers.referer||""); let _h=""; try{_h=new URL(_o).host.toLowerCase();}catch{} if(!_h||_h!==String(req.headers.host||"").toLowerCase()){res.status(403).json({error:"forbidden"});return;} }

  const { merchantId, check, ticket } = (req.body ?? {}) as { merchantId?: unknown; check?: boolean; ticket?: unknown };
  if (typeof merchantId !== "string" || !/^[0-9a-f-]{36}$/i.test(merchantId)) return res.status(400).json({ ok: false, error: "bad_request" });
  const shop = merchantId.toLowerCase();

  if (check) {
    const base = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const key  = process.env.SUPABASE_SERVICE_ROLE_KEY;
    try {
      const found = await fetch(`${base}/rest/v1/merchants?id=eq.${shop}&select=gen_points_balance`,
        { headers: { apikey: key!, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(6_000) });
      if (!found.ok) throw new Error(`merchants ${found.status}`);
      const [row] = await found.json() as Array<{ gen_points_balance: number }>;
      return row?.gen_points_balance > 0 ? res.json({ ok: true }) : res.status(402).json({ ok: false, error: "no_points" });
    } catch (err) {
      console.error("use-gen-point, check:", err);
      return res.status(503).json({ ok: false, error: "unavailable" });
    }
  }

  if (!isTicket(ticket)) return res.status(400).json({ ok: false, error: "bad_request" });
  if (await buyTicket(req, res, shop, ticket)) return res.json({ ok: true });
}
