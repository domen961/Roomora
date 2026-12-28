/* eslint-disable @typescript-eslint/no-explicit-any */

import { serviceFailed } from "./_alert.js";

export class ClaudeError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

/** Asks Claude Haiku for a JSON object and returns it as text. */
export async function askClaudeForJson(content: any): Promise<string> {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) throw new ClaudeError(500, "ANTHROPIC_API_KEY not set");

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key":         key,
      "anthropic-version": "2023-06-01",
      "content-type":      "application/json",
    },
    body: JSON.stringify({
      model:      "claude-haiku-4-5",
      max_tokens: 2500,
      // System guard + assistant prefill "{" force a raw JSON object and prevent prose
      // refusals like "I cannot extract…" (which broke JSON.parse on the client).
      system:     "You output ONLY a raw JSON object. Never refuse, apologise, or add any prose or markdown. If the requested data is missing or the page is unusable, output {}.",
      messages:   [
        { role: "user", content },
        { role: "assistant", content: "{" },
      ],
    }),
  });
  if (!response.ok) {
    const detail = await response.text();
    await serviceFailed("readings", response.status, detail);
    throw new ClaudeError(response.status, detail);
  }

  const data = await response.json() as any;
  // Re-attach the prefilled "{" and strip any stray fences.
  return ("{" + (data?.content?.[0]?.text ?? "")).replace(/\n?```$/i, "").trim();
}
