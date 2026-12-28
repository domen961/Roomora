import { rpc } from "./_db.js";

// Tells us on the phone when the app stops working: set ALERT_URL in Vercel to a private address
// of ntfy.sh (a free app that shows whatever is sent there). Without it nothing is sent.
// A message never contains anything about a visitor, a shop or a photo, nor an error's own text.

const HOUR = 3600;
/** One bad answer is nothing special; this many within an hour are. */
const OFTEN = 5;

const TEXTS = {
  pictures_key:   "OpenAI refuses the app: no credit left, spending limit reached or a wrong key. No pictures are being made.",
  readings_key:   "Anthropic refuses the app: no credit left, spending limit reached or a wrong key. Photos can't be read.",
  pictures_often: "OpenAI has failed several times in the last hour. Some shoppers get no picture.",
  readings_often: "Anthropic has failed several times in the last hour. Pictures may be less accurate.",
  pictures_max:   "The app's daily maximum of pictures is reached. No more pictures until 1:00 or 2:00 at night (midnight UTC).",
  readings_max:   "The app's daily maximum of photo readings is reached. No more until 1:00 or 2:00 at night (midnight UTC).",
  database:       "The database doesn't answer. No pictures are being made.",
  test:           "This is a test. Alerts work.",
};
type Message = keyof typeof TEXTS;
export type Service = "pictures" | "readings";

async function send(message: Message): Promise<boolean> {
  const to = process.env.ALERT_URL?.trim();
  if (!to?.startsWith("https://")) return false;
  try {
    const res = await fetch(to, {
      method: "POST", body: TEXTS[message], signal: AbortSignal.timeout(3_000),
      headers: {
        Title: process.env.VERCEL_ENV === "production" ? "Vistoom" : "Vistoom (test version)",
        Priority: message === "test" ? "default" : "high",
      },
    });
    if (!res.ok) console.error("alert not sent:", res.status);
    return res.ok;
  } catch (err) {
    console.error("alert not sent:", err instanceof Error ? err.name : "unknown");   // never the address
    return false;
  }
}

// For when the database, which normally counts, is what fails.
const lastSent = new Map<Message, number>();

/** Sends a message at most once in six hours. */
async function sendOnce(message: Message) {
  if (!process.env.ALERT_URL?.trim()) return;
  if (Date.now() - (lastSent.get(message) ?? 0) < 6 * HOUR * 1000) return;
  lastSent.set(message, Date.now());
  if (message !== "database") {
    const sent = await rpc<string | null>("count_use", { p_limits: [{ key: `alert:${message}`, max: 1, seconds: 6 * HOUR }] }).catch(() => null);
    if (sent) return;
  }
  await send(message);
}

/** The database fails, or a daily maximum is reached. */
export const alarm = (what: "database" | "limit", service: Service = "pictures") =>
  sendOnce(what === "database" ? "database" : `${service}_max`);

/**
 * An AI service refused or failed; `status` is null when it didn't answer. Trouble with credit or
 * the key is reported at once, passing trouble when it goes on. A single refused photo is neither.
 */
export async function serviceFailed(service: Service, status: number | null, detail = "") {
  if (!process.env.ALERT_URL?.trim()) return;
  if (status === 401 || status === 402 || status === 403 || /quota|billing|credit balance|usage limit/i.test(detail)) return sendOnce(`${service}_key`);
  if (status !== null && status < 500 && status !== 404 && status !== 429) return;
  const often = await rpc<string | null>("count_use", { p_limits: [{ key: `failed:${service}`, max: OFTEN - 1, seconds: HOUR }] }).catch(() => null);
  if (often) await sendOnce(`${service}_often`);
}

/** For the button in our own test tools. */
export const testAlert = () => send("test");
