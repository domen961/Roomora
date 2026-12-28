/** Address and secret key of the database. Only for the server. */
export function setup() {
  const base = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key  = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("Supabase env not set");
  return { base, key };
}

/** Calls a function in the database. */
export async function rpc<T>(name: string, args: object = {}): Promise<T> {
  const { base, key } = setup();
  const res = await fetch(`${base}/rest/v1/rpc/${name}`, {
    method: "POST", body: JSON.stringify(args), signal: AbortSignal.timeout(6_000),
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${name} ${res.status}: ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : null) as T;
}
