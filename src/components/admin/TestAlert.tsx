import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authHeader } from "@/lib/session";
import { tr } from "@/lib/i18n";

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
    setNote(sent ? tr("Sent. Check your phone.", "Wysłano. Sprawdź telefon.") : tr("Not sent. Is ALERT_URL set in Vercel, and was the app redeployed after that?", "Nie wysłano. Czy ALERT_URL jest ustawiony w Vercel i czy aplikacja została potem wdrożona ponownie?"));
    setBusy(false);
  };

  return (
    <div className="flex items-center gap-3 flex-wrap">
      <Button variant="outline" onClick={send} disabled={busy}>{busy ? tr("Sending…", "Wysyłam…") : tr("Send test alert", "Wyślij testowe powiadomienie")}</Button>
      <p className="text-xs text-muted-foreground" role="status">{note || tr("Alerts reach your phone when the AI, the credit or the database fails.", "Powiadomienia przychodzą na telefon, gdy zawiedzie AI, skończą się środki lub przestanie działać baza danych.")}</p>
    </div>
  );
}
