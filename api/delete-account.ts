/* eslint-disable @typescript-eslint/no-explicit-any */

export const config = {
  api: { bodyParser: { sizeLimit: "1mb" } },
};

/** Deletes everything in a folder of the photo storage, also in the folders inside it. */
async function deleteFolder(supabaseUrl: string, headers: Record<string, string>, folder: string): Promise<void> {
  const PAGE = 1000;
  const files: string[] = [], folders: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const res = await fetch(`${supabaseUrl}/storage/v1/object/list/product-images`, {
      method: "POST", headers, body: JSON.stringify({ prefix: `${folder}/`, limit: PAGE, offset }),
    });
    if (!res.ok) throw new Error(`list ${folder}: ${res.status}`);
    const found = await res.json() as { name: string; id: string | null }[];
    // Folders have no ID.
    for (const { name, id } of found) (id ? files : folders).push(`${folder}/${name}`);
    if (found.length < PAGE) break;
  }
  for (const inner of folders) await deleteFolder(supabaseUrl, headers, inner);
  for (let i = 0; i < files.length; i += PAGE) {
    const res = await fetch(`${supabaseUrl}/storage/v1/object/product-images`, {
      method: "DELETE", headers, body: JSON.stringify({ prefixes: files.slice(i, i + PAGE) }),
    });
    if (!res.ok) throw new Error(`delete in ${folder}: ${res.status}`);
  }
}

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

    // 1. Delete the shop's photos. When that fails the account stays, so it can be tried again.
    await deleteFolder(supabaseUrl, headers, merchantId);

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
