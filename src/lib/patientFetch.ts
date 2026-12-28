import { t } from "./i18n";
import { ForShopper } from "./refusal";

// Requests that survive a locked phone, a call or a switch to another app. The phone pauses the
// page and drops its connections; these wait until the shopper is back and carry on.

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** The whole answer, so a connection lost halfway through the download counts as lost too. */
async function whole(url: string, init: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  return new Response(await res.blob(), { status: res.status, headers: res.headers });
}

/** Resolves when the page is on screen and, as far as the browser knows, online. */
async function pageReady() {
  while (document.hidden) {
    await new Promise<void>((done) => document.addEventListener("visibilitychange", () => done(), { once: true }));
  }
  for (let i = 0; !navigator.onLine && i < 30; i++) await sleep(1000);
  await sleep(500);   // the network needs a moment after unlocking
}

/** `back` resolves once the page was hidden and is on screen again. */
function watchReturn() {
  let wasHidden = document.hidden, onChange = () => {};
  const back = new Promise<void>((done) => {
    onChange = () => { if (document.hidden) wasHidden = true; else if (wasHidden) done(); };
    document.addEventListener("visibilitychange", onChange);
  });
  return { back, stop: () => document.removeEventListener("visibilitychange", onChange) };
}

/** fetch() that asks again after an interruption. Only for requests that may be repeated. */
export async function patientFetch(url: string, init: RequestInit = {}): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const watch = watchReturn(), stop = new AbortController();
    try {
      // After a pause some browsers neither answer nor fail, hence the time limit from then on.
      const stalled = watch.back.then(() => sleep(20_000)).then(() => { throw new Error("stalled"); });
      return await Promise.race([whole(url, { ...init, signal: stop.signal }), stalled]);
    } catch (err) {
      console.warn(`[Vistoom] ${url.split("?")[0]} interrupted (attempt ${attempt})`, err);
      if (attempt === 3) throw new ForShopper(t("connectionLost"), { cause: err });
      await pageReady();
    } finally {
      watch.stop();
      stop.abort();
    }
  }
}

const post = (body: object, extra: RequestInit = {}, headers: Record<string, string> = {}): RequestInit => ({
  method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), ...extra,
});

/**
 * Asks for a picture. The server finishes it even when the phone is gone and holds it for a few
 * minutes, so after an interruption it is collected instead of made (and paid for) again.
 */
export async function fetchPicture(url: string, body: object, signIn: Record<string, string> = {}): Promise<Response> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const job = crypto.randomUUID();
    const watch = watchReturn(), stop = new AbortController();
    const direct = whole(url, post({ ...body, job }, { signal: stop.signal }, signIn))
      .then((res) => res.status === 202 ? null : res, () => null);   // 202: not ready yet, collect it
    try {
      const answer = await Promise.race([direct, watch.back.then(() => sleep(3000)).then(() => null)])
        ?? await collect(url, job, direct);
      if (answer) {
        // It has arrived, so the server's copy can go.
        fetch(url, post({ job, action: "forget" }, { keepalive: true })).catch(() => {});
        return answer;
      }
    } finally {
      watch.stop();
      stop.abort();
    }
    console.warn(`[Vistoom] the server has no such picture, asking again (attempt ${attempt})`);
  }
  throw new ForShopper(t("connectionLost"));
}

/** Collects a picture asked for earlier. Null when the server does not know about it. */
async function collect(url: string, job: string, direct: Promise<Response | null>): Promise<Response | null> {
  // The first request may still come through; when it failed, only the waiting time counts.
  const arrived = direct.then((answer) => answer ? { answer } : new Promise<never>(() => {}));
  let unknown = 0, failed = 0;
  while (unknown < 3 && failed < 8) {
    await pageReady();
    const got = await Promise.race([
      arrived,
      whole(url, post({ job, action: "collect" }, { signal: AbortSignal.timeout(30_000) }))
        .then((held) => ({ held }), () => ({ held: null })),
    ]);
    if ("answer" in got) return got.answer;
    if (got.held?.headers.get("X-Picture") === "held") return got.held;
    if (got.held?.status === 202) { unknown = 0; failed = 0; }
    else if (got.held?.status === 404) unknown++;
    else failed++;
    const late = await Promise.race([arrived, sleep(2500)]);
    if (late) return late.answer;
  }
  if (unknown < 3) throw new ForShopper(t("connectionLost"));
  return null;
}
