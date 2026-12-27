/**
 * Client-side helper for Gen Point quota enforcement.
 *
 * Calls the server-side /api/use-gen-point endpoint for each room placement.
 * Fails open on any network or server error so a quota infrastructure problem
 * never blocks a legitimate user from generating a result.
 */
export interface QuotaResult {
  ok:      boolean;
  balance: number;   // -1 = unlimited / unknown
  tier:    string;
  error?:  string;
}

/** Is there a point left? Takes none, so a photo that turns out to be unusable costs the shop nothing. */
export const hasGenPoint = (merchantId: string | undefined) => consumeGenPoint(merchantId, true);

export async function consumeGenPoint(merchantId: string | undefined, check = false): Promise<QuotaResult> {
  // No merchantId = demo / embed mode without a merchant context — allow freely
  if (!merchantId) return { ok: true, balance: -1, tier: "demo" };

  try {
    const res = await fetch("/api/use-gen-point", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify(check ? { merchantId, check } : { merchantId }),
    });
    if (!res.ok) return { ok: true, balance: -1, tier: "unknown" }; // fail open
    return res.json() as Promise<QuotaResult>;
  } catch {
    return { ok: true, balance: -1, tier: "unknown" }; // fail open on network error
  }
}
