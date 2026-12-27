/* eslint-disable @typescript-eslint/no-explicit-any */

// Everything that decides whether a request may cost money. The database does the counting
// (supabase/migrations/20261227_usage_limits.sql). When it can't be reached the answer is no.

import { createHmac } from "node:crypto";

const HOUR = 3600, DAY = 24 * HOUR;
const fromEnv = (name: string, usual: number) => {
  const n = Number(process.env[name]);
  return process.env[name]?.trim() && Number.isInteger(n) && n >= 0 ? n : usual;
};

/** Pictures one point allows: the first, the free second try, and a repeat for each that goes wrong. */
export const PICTURES_PER_POINT = 4;

// Phones on a mobile network can share one address, so these are far above what one person needs.
const PER_VISITOR = {
  point:   [[20, HOUR], [60, DAY]],     // room pictures started
  reading: [[120, HOUR], [400, DAY]],   // about three readings a picture
  auto:    [[20, HOUR], [60, DAY]],     // shop pages read
} as const;
const PER_ACCOUNT = {
  picture: [[40, DAY]],                 // colour variants, two pictures each
  reading: [[200, DAY]],                // product imports
} as const;
/** For the whole app, whoever asks. Change them in Vercel, without touching the code. */
const appLimit = (what: "picture" | "reading") => what === "picture"
  ? fromEnv("MAX_PICTURES_PER_DAY", 300) : fromEnv("MAX_READINGS_PER_DAY", 1500);

function setup() {
  const base = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key  = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("Supabase env not set");
  return { base, key };
}

async function rpc<T>(name: string, args: object = {}): Promise<T> {
  const { base, key } = setup();
  const res = await fetch(`${base}/rest/v1/rpc/${name}`, {
    method: "POST", body: JSON.stringify(args), signal: AbortSignal.timeout(6_000),
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${name} ${res.status}: ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : null) as T;
}

/** The visitor's address, scrambled with a secret and the date: it can't be read back or followed over days. */
function visitor(req: any): string {
  // Vercel sets these itself and discards what the visitor sends.
  const ip = String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "").split(",")[0].trim().toLowerCase();
  // One IPv6 connection owns a whole block of addresses; the first four groups name it.
  const [front, back] = ip.split("::"), groups = front.split(":");
  if (back !== undefined) while (groups.length < 4) groups.push("0");
  const place = ip.includes(":") && !ip.includes(".") ? groups.slice(0, 4).join(":") : ip;
  return createHmac("sha256", setup().key).update(`${new Date().toISOString().slice(0, 10)} ${place}`).digest("hex").slice(0, 32);
}

const rows = (key: string, limits: ReadonlyArray<readonly [number, number]>) =>
  limits.map(([max, seconds]) => ({ key: `${key}:${seconds}`, max, seconds }));

class Refused extends Error {
  status: number;
  constructor(status: number, code: string) { super(code); this.status = status; }
}

async function count(limits: Array<{ key: string; max: number; seconds: number }>) {
  const reached = await rpc<string | null>("count_use", { p_limits: limits });
  if (!reached) return;
  const whole = reached.startsWith("app:");
  // Shows up in Vercel's logs: the daily maximum needs a look, a single visitor doesn't.
  if (whole) console.error(`daily maximum reached: ${reached}`);
  else console.warn(`limit reached: ${reached.split(":").slice(0, 2).join(":")}`);
  throw new Refused(429, whole ? "busy_today" : "too_many");
}
const app = (what: "picture" | "reading") => rows(`app:${what}`, [[appLimit(what), DAY]]);

/** The account behind the request's sign-in token. */
async function account(req: any): Promise<string> {
  const token = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization ?? ""))?.[1];
  if (!token) throw new Refused(401, "not_signed_in");
  const { base, key } = setup();
  const res = await fetch(`${base}/auth/v1/user`, {
    headers: { apikey: key, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6_000),
  });
  const id = res.ok ? (await res.json() as { id?: string }).id : null;
  if (!id) throw new Refused(401, "not_signed_in");
  return id;
}

/** Runs a check. True when the request may go on; otherwise the refusal has been sent. */
async function passes(res: any, check: () => Promise<unknown>): Promise<boolean> {
  try {
    await check();
    return true;
  } catch (err) {
    const known = err instanceof Refused;
    if (!known) console.error("guard:", err);
    res.status(known ? err.status : 503).json({ ok: false, error: known ? err.message : "unavailable" });
    return false;
  }
}

/** A visitor has something read by the AI: a room photo ("reading") or a shop page ("auto"). */
export const visitorMayRead = (req: any, res: any, what: "reading" | "auto" = "reading") =>
  passes(res, () => count([...rows(`visitor:${what}:${visitor(req)}`, PER_VISITOR[what]), ...app("reading")]));

/** Only for signed-in shops: product import, scanning for variants. */
export const shopMayRead = (req: any, res: any) =>
  passes(res, async () => count([...rows(`account:reading:${await account(req)}`, PER_ACCOUNT.reading), ...app("reading")]));

/** Our own test tools. Not counted per account, but the AI ones do count for the whole app. */
export const superadminOnly = (req: any, res: any, usesAi: boolean) => passes(res, async () => {
  const { base, key } = setup(), id = await account(req);
  const found = await fetch(`${base}/rest/v1/merchants?id=eq.${id}&is_superadmin=is.true&select=id`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(6_000) });
  if (!found.ok) throw new Error(`merchants ${found.status}`);
  if (!(await found.json() as unknown[]).length) throw new Refused(403, "forbidden");
  if (usesAi) await count(app("reading"));
});

export const isTicket = (t: unknown): t is string =>
  typeof t === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(t);

/** Takes a point from the shop and makes `ticket` valid. */
export const buyTicket = (req: any, res: any, shop: string, ticket: string) => passes(res, async () => {
  await count(rows(`visitor:point:${visitor(req)}`, PER_VISITOR.point));
  const answer = await rpc<string>("buy_ticket", { p_shop: shop, p_ticket: ticket, p_pictures: PICTURES_PER_POINT });
  if (answer === "no_points") throw new Refused(402, "no_points");
  if (answer !== "ok") throw new Refused(400, "bad_ticket");
});

/**
 * One picture: paid with a ticket, or for a signed-in shop (colour variants).
 * Returns the refusal, or null when the picture may be made.
 */
export async function refusePicture(req: any, ticket: unknown): Promise<{ status: number; error: string } | null> {
  try {
    if (ticket !== undefined) {
      if (!isTicket(ticket) || !(await rpc<boolean>("use_ticket", { p_ticket: ticket }))) throw new Refused(402, "no_ticket");
      await count(app("picture"));
    } else {
      await count([...rows(`account:picture:${await account(req)}`, PER_ACCOUNT.picture), ...app("picture")]);
    }
    return null;
  } catch (err) {
    if (err instanceof Refused) return { status: err.status, error: err.message };
    console.error("guard:", err);
    return { status: 503, error: "unavailable" };
  }
}

const quietly = (work: Promise<unknown>) => work.then(() => {}, (err) => console.error("guard:", err));
export const returnPicture = (ticket: unknown) => isTicket(ticket) ? quietly(rpc("return_picture", { p_ticket: ticket })) : Promise.resolve();
export const clearUsage = () => Promise.all([quietly(rpc("clear_usage")), quietly(rpc("clear_captures"))]);
/** Starter and Pro shops get their monthly points (supabase/migrations/20261227_monthly_points.sql). */
export const renewPoints = () => quietly(rpc("renew_points"));
