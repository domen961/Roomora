import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authHeader } from "@/lib/session";

/** Sends a message to our own phone, to see that alerts (api/_alert.ts) arrive. */
export default function TestAlert() {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    setNote("");
    const sent = await fetch("/api/harness-save", {
      method: "POST", headers: { "Content-Type": "application/json", ...await authHeader() },
      body: JSON.stringify({ action: "test-alert" }),
    }).then((r) => r.json()).then((a) => a?.sent === true).catch(() => false);
    setNote(sent ? "Sent. Check your phone." : "Not sent. Is ALERT_URL set in Vercel, and was the app redeployed after that?");
    setBusy(false);
  };

  return (
    <div className="flex items-center gap-3 flex-wrap">
      <Button variant="outline" onClick={send} disabled={busy}>{busy ? "Sending…" : "Send test alert"}</Button>
      <p className="text-xs text-muted-foreground" role="status">{note || "Alerts reach your phone when the AI, the credit or the database fails."}</p>
    </div>
  );
}
