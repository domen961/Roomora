import { t } from "./i18n";

/** An error whose message is written for the shopper. */
export class ForShopper extends Error {}

/** What to tell a shopper. Anything unexpected is technical and goes to the console instead. */
export function shopperText(err: unknown): string {
  if (err instanceof ForShopper) return err.message;
  console.error("[Vistoom]", err);
  return t("notNow");
}

const TEXTS = {
  no_points:   "storeQuotaExhausted",
  too_many:    "tooManyPictures",
  busy_today:  "notNow",
  unavailable: "notNow",
  no_ticket:   "notNow",   // used up or too old; the next try gets a new one
} as const;
type Reason = keyof typeof TEXTS;

/** The server won't make the picture. The message is meant for the shopper. */
export class NoPicture extends ForShopper {
  readonly reason: Reason;
  constructor(reason: Reason) { super(t(TEXTS[reason])); this.reason = reason; }
  /** Whether trying again right away makes sense. */
  get canRetry() { return this.reason === "no_ticket" || this.reason === "unavailable"; }
}

/** The refusal in an answer from the server (api/_guard.ts), or null when it is something else. */
export async function refusalIn(res: Response): Promise<NoPicture | null> {
  if (res.ok) return null;
  const { error } = await res.clone().json().catch(() => ({})) as { error?: string };
  return error && Object.hasOwn(TEXTS, error) ? new NoPicture(error as Reason) : null;
}
