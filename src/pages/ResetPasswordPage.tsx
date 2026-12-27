import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import Logo from "@/components/Logo";
import { supabase } from "@/lib/supabase";

type Status = "checking" | "ready" | "invalid";

const inputClass =
  "rounded-md border border-input bg-card px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring";

// Landing page for the link in the password reset email. Supabase signs the
// user in from the link's URL hash, or puts an error there if it has expired.
export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [linkFailed] = useState(() => new URLSearchParams(window.location.hash.slice(1)).has("error"));
  const [status,   setStatus]   = useState<Status>(linkFailed ? "invalid" : "checking");
  const [password, setPassword] = useState("");
  const [confirm,  setConfirm]  = useState("");
  const [saving,   setSaving]   = useState(false);
  const [error,    setError]    = useState("");

  useEffect(() => {
    if (linkFailed) return;
    let active = true;
    // getSession waits until the client has processed the URL hash
    supabase.auth.getSession()
      .then(({ data }) => { if (active) setStatus(data.session ? "ready" : "invalid"); })
      .catch(() => { if (active) setStatus("invalid"); });
    return () => { active = false; };
  }, [linkFailed]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) { setError("Passwords don't match"); return; }
    setError("");
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      navigate("/admin", { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-sm flex flex-col gap-6">
        <div className="flex flex-col items-center gap-3">
          <Logo className="h-10" />
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Choose a new password</p>
        </div>

        {status === "checking" && (
          <Loader2 className="h-5 w-5 animate-spin mx-auto text-muted-foreground" />
        )}

        {status === "invalid" && (
          <div className="flex flex-col items-center gap-4 text-center">
            <p className="text-sm text-muted-foreground">
              This reset link is invalid or has expired. Request a new one from the sign-in page.
            </p>
            <Link to="/login" className="text-xs text-foreground underline hover:no-underline">
              Back to sign in
            </Link>
          </div>
        )}

        {status === "ready" && (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <input
              type="password"
              placeholder="New password"
              autoComplete="new-password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />
            <input
              type="password"
              placeholder="Confirm new password"
              autoComplete="new-password"
              required
              minLength={6}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={inputClass}
            />
            {error && <p className="text-xs text-destructive">{error}</p>}
            <Button type="submit" disabled={saving} className="gap-2">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save new password
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
