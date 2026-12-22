/* eslint-disable @typescript-eslint/no-explicit-any */

export const config = {
  api: { bodyParser: { sizeLimit: "1mb" } },
};

/**
 * POST with `Authorization: Bearer <Supabase access token>`
 * Deletes the signed-in user's own account. The account comes only from the
 * verified token, never from the request body: merchant IDs are public (they are
 * in every shop's embed code) and the Origin check below is easy to forge.
 *
 * Deletes the merchant's auth user (which cascades to merchants, products,
 * product_variants via ON DELETE CASCADE) and removes their storage files.
 * Uses SUPABASE_SERVICE_ROLE_KEY — never callable from the browser directly.
 */
export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).end();
  { const _o=String(req.headers.origin||req.headers.referer||""); let _h=""; try{_h=new URL(_o).host.toLowerCase();}catch{} if(!_h||_h!==String(req.headers.host||"").toLowerCase()){res.status(403).json({error:"forbidden"});return;} }

  const token = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization ?? ""))?.[1];
  if (!token) return res.status(401).json({ error: "Not signed in" });

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey  = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    console.error("delete-account: missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
    return res.status(500).json({ error: "Server misconfigured" });
  }

  const headers = {
    "apikey":        serviceKey,
    "Authorization": `Bearer ${serviceKey}`,
    "Content-Type":  "application/json",
  };

  try {
    // Supabase validates the token and tells us whose it is
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { "apikey": serviceKey, "Authorization": `Bearer ${token}` },
    });
    if (!userRes.ok) return res.status(401).json({ error: "Not signed in" });
    const merchantId = (await userRes.json() as { id?: string }).id;
    if (!merchantId) return res.status(401).json({ error: "Not signed in" });

    // 1. List and delete all storage files for this merchant
    const listRes = await fetch(
      `${supabaseUrl}/storage/v1/object/list/product-images/${merchantId}`,
      { method: "POST", headers, body: JSON.stringify({ limit: 1000, prefix: "" }) },
    );
    if (listRes.ok) {
      const files = await listRes.json() as { name: string }[];
      if (files?.length) {
        await fetch(`${supabaseUrl}/storage/v1/object`, {
          method: "DELETE",
          headers,
          body: JSON.stringify({
            prefixes: files.map((f) => `product-images/${merchantId}/${f.name}`),
          }),
        });
      }
    }

    // 2. Delete the auth user — cascades to merchants / products / variants
    const deleteRes = await fetch(
      `${supabaseUrl}/auth/v1/admin/users/${merchantId}`,
      { method: "DELETE", headers },
    );

    if (!deleteRes.ok) {
      const err = await deleteRes.text();
      console.error("delete-account: auth delete failed", deleteRes.status, err);
      return res.status(500).json({ error: "Failed to delete account" });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("delete-account: unexpected error", err);
    return res.status(500).json({ error: "Server error" });
  }
}
