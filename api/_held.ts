// Finished pictures, held for a few minutes in a private storage folder that only the server can
// open. A phone that locked while waiting collects its picture here instead of paying for another.
// The name is a random ID that only that phone knows.

const BUCKET = "held-pictures";
const KEEP_MS = 15 * 60_000;
const WORKING_MS = 75_000;   // longer than a request may run

export const isJob = (job: unknown): job is string =>
  typeof job === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(job);

export interface Held { status: number; body: unknown }

async function storage(path: string, method: string, body?: string, headers: Record<string, string> = {}) {
  const base = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key  = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("storage not set up");
  return fetch(`${base}/storage/v1/${path}`, {
    method, body,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...headers },
    signal: AbortSignal.timeout(6_000),
  });
}

/** Saves a new file. False when it was there already. */
async function save(name: string, content: object): Promise<boolean> {
  const text = JSON.stringify(content);
  const put = () => storage(`object/${BUCKET}/${name}`, "POST", text, { "Cache-Control": "no-store" });
  const taken = async (r: Response) => !r.ok && /duplicate|already exists/i.test(await r.clone().text());
  let res = await put();
  if (await taken(res)) return false;
  if (!res.ok) {
    // First use: the folder does not exist yet.
    await storage("bucket", "POST", JSON.stringify({ id: BUCKET, name: BUCKET, public: false }));
    res = await put();
    if (await taken(res)) return false;
  }
  if (!res.ok) throw new Error(`storage ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return true;
}

async function read<T>(name: string): Promise<T | null> {
  const res = await storage(`object/${BUCKET}/${name}`, "GET");
  return res.ok ? await res.json() as T : null;
}

async function remove(names: string[]) {
  if (names.length) await storage(`object/${BUCKET}`, "DELETE", JSON.stringify({ prefixes: names }));
}

// Holding a picture is an extra: when it fails, the picture itself still goes out as usual.
const quietly = (what: string, work: Promise<unknown>) =>
  work.then(() => {}, (err) => console.error(`held picture, ${what}:`, err));

/**
 * Claims a job. False when it is being made already: browsers send a request again by themselves
 * when its connection drops, and that must not make (and cost) a second picture.
 */
export const claim = (job: string): Promise<boolean> =>
  save(`${job}.started`, { at: Date.now() }).catch((err) => {
    console.error("held picture, claim:", err);
    return true;
  });
export const holdResult = (job: string, held: Held) => quietly("result", save(`${job}.done`, held));
export const forget     = (job: string) => quietly("forget", remove([`${job}.started`, `${job}.done`]));

export async function collect(job: string): Promise<Held | "working" | null> {
  const done = await read<Held>(`${job}.done`);
  if (done) return done;
  const started = await read<{ at: number }>(`${job}.started`);
  return started && Date.now() - started.at < WORKING_MS ? "working" : null;
}

/** Removes everything that was never collected. */
export const clearOld = () => quietly("clear", (async () => {
  const res = await storage(`object/list/${BUCKET}`, "POST",
    JSON.stringify({ prefix: "", limit: 200, sortBy: { column: "created_at", order: "asc" } }));
  if (!res.ok) return;
  const files = await res.json() as Array<{ name: string; created_at: string }>;
  await remove(files.filter((f) => Date.now() - Date.parse(f.created_at) > KEEP_MS).map((f) => f.name));
})());
