import { supabase } from "./supabase";

// Pictures on their way between a shopper's phone and computer. Both know the token from the QR
// code; without it nobody can read them. They are deleted once they have arrived.

interface Capture { photo: string | null; result: string | null; changed: string }

export async function putCapture(token: string, content: { photo: string } | { result: string }): Promise<void> {
  const { error } = await supabase.rpc("put_capture", {
    p_token:  token,
    p_photo:  "photo"  in content ? content.photo  : null,
    p_result: "result" in content ? content.result : null,
  });
  if (error) throw new Error(error.message);
}

/** Calls `onChange` for everything the other device sends. Returns the function that stops it. */
export function watchCapture(token: string, onChange: (capture: Capture) => void): () => void {
  const started = Date.now();
  let since: string | null = null, stopped = false, timer = 0;

  const look = async () => {
    if (!document.hidden) {
      const { data } = await supabase.rpc("get_capture", { p_token: token, p_since: since });
      if (stopped) return;
      const found = (data as Capture[] | null)?.[0];
      if (found) {
        since = found.changed;
        if (found.result) supabase.rpc("drop_capture", { p_token: token }).then(() => {});
        onChange(found);
      }
    }
    // Quick at first; a page left open for long asks less often, and stops after an hour.
    const age = Date.now() - started;
    if (!stopped && age < 3_600_000) timer = window.setTimeout(look, age < 600_000 ? 2_500 : 10_000);
  };
  timer = window.setTimeout(look, 2_500);
  return () => { stopped = true; clearTimeout(timer); };
}
