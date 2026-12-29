import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, Check, AlertTriangle } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { updateShopName, getMerchantStats, type MerchantStats } from "@/lib/db";
import { tr } from "@/lib/i18n";

interface Props {
  user:       User;
  merchantId: string;
}

const TIER_LABELS: Record<string, string> = {
  free:  tr("Free — 25 Gen Points", "Darmowy — 25 punktów"),
  tier1: tr("Starter — 300 Gen Points / month", "Starter — 300 punktów miesięcznie"),
  tier2: tr("Pro — 1,000 Gen Points / month", "Pro — 1000 punktów miesięcznie"),
  tier3: tr("Custom — negotiated allocation", "Indywidualny — liczba punktów według umowy"),
};

type Msg = { text: string; ok: boolean };

export default function AccountTab({ user, merchantId }: Props) {
  const navigate = useNavigate();

  // Detect sign-in provider — hide password/email change for OAuth users
  const isEmailUser =
    user.app_metadata?.provider === "email" ||
    (user.identities?.some((id) => id.provider === "email") ?? false);

  // ── Profile ───────────────────────────────────────────────────────────────
  const [shopNameVal,    setShopNameVal]    = useState("");
  const [shopNameSaving, setShopNameSaving] = useState(false);

  // ── Security ──────────────────────────────────────────────────────────────
  const [newPassword,    setNewPassword]    = useState("");
  const [confirmPass,    setConfirmPass]    = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [newEmail,       setNewEmail]       = useState("");
  const [emailSaving,    setEmailSaving]    = useState(false);

  // ── Plan ──────────────────────────────────────────────────────────────────
  const [stats, setStats] = useState<MerchantStats | null>(null);

  // ── Danger zone ───────────────────────────────────────────────────────────
  const [deleteOpen,    setDeleteOpen]    = useState(false);
  const [deleteInput,   setDeleteInput]   = useState("");
  const [deleteLoading, setDeleteLoading] = useState(false);

  // ── Feedback ──────────────────────────────────────────────────────────────
  const [msg, setMsg] = useState<Msg | null>(null);

  // Load shop name + stats on mount
  useEffect(() => {
    Promise.resolve(
      supabase.from("merchants").select("shop_name").eq("id", merchantId).single()
    ).then(({ data }) => setShopNameVal(data?.shop_name ?? "")).catch(() => {});

    getMerchantStats(merchantId).then(setStats).catch(() => {});
  }, [merchantId]);

  const flash = (text: string, ok: boolean) => {
    setMsg({ text, ok });
    setTimeout(() => setMsg(null), 4000);
  };

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleShopName = async () => {
    if (!shopNameVal.trim()) return;
    setShopNameSaving(true);
    try {
      await updateShopName(merchantId, shopNameVal.trim());
      flash(tr("Shop name updated", "Zmieniono nazwę sklepu"), true);
    } catch { flash(tr("Failed to update shop name", "Nie udało się zmienić nazwy sklepu"), false); }
    finally { setShopNameSaving(false); }
  };

  const handlePassword = async () => {
    if (newPassword !== confirmPass) { flash(tr("Passwords don't match", "Hasła nie są takie same"), false); return; }
    if (newPassword.length < 6)     { flash(tr("Minimum 6 characters", "Co najmniej 6 znaków"), false); return; }
    setPasswordSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      flash(tr("Password updated", "Hasło zostało zmienione"), true);
      setNewPassword(""); setConfirmPass("");
    } catch (err: any) { flash(err.message ?? tr("Failed to update password", "Nie udało się zmienić hasła"), false); }
    finally { setPasswordSaving(false); }
  };

  const handleEmail = async () => {
    if (!newEmail.trim()) return;
    setEmailSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ email: newEmail.trim() });
      if (error) throw error;
      flash(`${tr("Verification link sent to", "Wysłaliśmy link weryfikacyjny na adres")} ${newEmail}`, true);
      setNewEmail("");
    } catch (err: any) { flash(err.message ?? tr("Failed to update email", "Nie udało się zmienić adresu e-mail"), false); }
    finally { setEmailSaving(false); }
  };

  const handleSignOutOthers = async () => {
    await supabase.auth.signOut({ scope: "others" });
    flash(tr("Signed out of all other sessions", "Wylogowano ze wszystkich innych urządzeń"), true);
  };

  const handleDelete = async () => {
    if (deleteInput !== "DELETE") return;
    setDeleteLoading(true);
    try {
      // The server deletes whichever account this token belongs to
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch("/api/delete-account", {
        method:  "POST",
        headers: { "Authorization": `Bearer ${session?.access_token ?? ""}` },
      });
      if (res.ok) {
        await supabase.auth.signOut();
        navigate("/login");
      } else {
        flash(tr("Account deletion failed — please contact support", "Nie udało się usunąć konta. Napisz do nas: contact@vistoom.com"), false);
        setDeleteLoading(false);
      }
    } catch {
      flash(tr("Account deletion failed — please contact support", "Nie udało się usunąć konta. Napisz do nas: contact@vistoom.com"), false);
      setDeleteLoading(false);
    }
  };

  // ── Shared input class ────────────────────────────────────────────────────
  const input =
    "w-full rounded border border-input bg-background px-3 py-2 text-sm text-foreground " +
    "placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring";

  const saveBtn = (loading: boolean, disabled?: boolean) =>
    `rounded border border-primary bg-primary/10 hover:bg-primary/20 px-4 py-2 text-xs font-medium ` +
    `text-foreground transition-colors disabled:opacity-40 disabled:cursor-not-allowed ` +
    `flex items-center gap-2 flex-shrink-0 ${loading || disabled ? "opacity-40 cursor-not-allowed" : ""}`;

  return (
    <div className="max-w-lg flex flex-col gap-8">

      {/* Global feedback banner */}
      {msg && (
        <div className={`rounded-lg px-4 py-2.5 text-sm flex items-center gap-2 ${
          msg.ok
            ? "bg-primary/10 border border-primary/30 text-foreground"
            : "bg-destructive/10 border border-destructive/30 text-destructive"
        }`}>
          {msg.ok ? <Check className="h-4 w-4 text-primary flex-shrink-0" /> : <AlertTriangle className="h-4 w-4 flex-shrink-0" />}
          {msg.text}
        </div>
      )}

      {/* ── Profile ── */}
      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-medium text-foreground uppercase tracking-widest">{tr("Profile", "Profil")}</h2>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-muted-foreground">{tr("Shop name", "Nazwa sklepu")}</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={shopNameVal}
              onChange={(e) => setShopNameVal(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleShopName(); }}
              placeholder={tr("Your shop name", "Nazwa Twojego sklepu")}
              className={input}
            />
            <button onClick={handleShopName} disabled={shopNameSaving || !shopNameVal.trim()} className={saveBtn(shopNameSaving)}>
              {shopNameSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : tr("Save", "Zapisz")}
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-muted-foreground">{tr("Email", "E-mail")}</label>
          <div className="flex items-center gap-3">
            <p className="text-sm text-foreground">{user.email}</p>
            <span className="text-[10px] rounded-full border border-border px-2 py-0.5 text-muted-foreground">
              {isEmailUser ? tr("Email & Password", "E-mail i hasło") : tr("Google Account", "Konto Google")}
            </span>
          </div>
        </div>
      </section>

      <hr className="border-border" />

      {/* ── Security ── */}
      <section className="flex flex-col gap-5">
        <h2 className="text-sm font-medium text-foreground uppercase tracking-widest">{tr("Security", "Bezpieczeństwo")}</h2>

        {isEmailUser ? (
          <>
            {/* Change password */}
            <div className="flex flex-col gap-3">
              <p className="text-xs text-muted-foreground font-medium">{tr("Change password", "Zmiana hasła")}</p>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={tr("New password", "Nowe hasło")}
                className={input}
              />
              <input
                type="password"
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handlePassword(); }}
                placeholder={tr("Confirm new password", "Powtórz nowe hasło")}
                className={input}
              />
              <button onClick={handlePassword} disabled={passwordSaving || !newPassword} className={`${saveBtn(passwordSaving)} w-fit`}>
                {passwordSaving ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />{tr("Updating…", "Zapisuję…")}</> : tr("Update password", "Zmień hasło")}
              </button>
            </div>

            {/* Change email */}
            <div className="flex flex-col gap-3">
              <p className="text-xs text-muted-foreground font-medium">{tr("Change email", "Zmiana adresu e-mail")}</p>
              <div className="flex gap-2">
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") handleEmail(); }}
                  placeholder={tr("New email address", "Nowy adres e-mail")}
                  className={input}
                />
                <button onClick={handleEmail} disabled={emailSaving || !newEmail.trim()} className={saveBtn(emailSaving)}>
                  {emailSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : tr("Send link", "Wyślij link")}
                </button>
              </div>
              <p className="text-xs text-muted-foreground">{tr("A verification link will be sent to the new address. Your email doesn't change until you click it.", "Na nowy adres wyślemy link weryfikacyjny. Adres zmieni się dopiero po jego kliknięciu.")}</p>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {tr("You signed in with Google. To change your password or email, visit", "Logujesz się przez Google. Hasło i adres e-mail zmienisz na stronie")}{" "}
            <a href="https://myaccount.google.com" target="_blank" rel="noopener noreferrer" className="text-foreground underline hover:no-underline">
              myaccount.google.com
            </a>.
          </p>
        )}

        {/* Sign out all devices */}
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-muted-foreground font-medium">{tr("Other sessions", "Inne urządzenia")}</p>
          <button onClick={handleSignOutOthers} className="rounded border border-border bg-card hover:bg-secondary px-4 py-2 text-xs text-foreground transition-colors w-fit">
            {tr("Sign out all other devices", "Wyloguj pozostałe urządzenia")}
          </button>
        </div>
      </section>

      <hr className="border-border" />

      {/* ── Plan & Usage ── */}
      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-medium text-foreground uppercase tracking-widest">{tr("Plan & Usage", "Plan i wykorzystanie")}</h2>

        {stats ? (
          <div className="flex flex-col gap-3">
            <div className="rounded-lg border border-border bg-card px-4 py-3 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <p className="text-sm text-foreground font-medium">
                  {TIER_LABELS[stats.tier] ?? stats.tier}
                </p>
                <span className="text-xs rounded-full px-2.5 py-0.5 font-medium border border-border text-muted-foreground">
                  {stats.balance}{tr(" remaining", " do wykorzystania")}
                </span>
              </div>
              <div className="flex gap-4 text-xs text-muted-foreground">
                <span>{tr("Used this month: ", "Wykorzystane w tym miesiącu: ")}<strong className="text-foreground">{stats.usedThisMonth}</strong></span>
              </div>
            </div>

            <button
              disabled
              className="rounded border border-border px-4 py-2 text-xs text-muted-foreground cursor-not-allowed opacity-50 w-fit"
              title={tr("Paid plans coming soon", "Płatne plany już wkrótce")}
            >
              {tr("Upgrade plan — coming soon", "Zmiana planu — już wkrótce")}
            </button>
          </div>
        ) : (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        )}
      </section>

      <hr className="border-border" />

      {/* ── Danger zone ── */}
      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-medium text-destructive uppercase tracking-widest">{tr("Danger zone", "Usuwanie konta")}</h2>

        {!deleteOpen ? (
          <button
            onClick={() => setDeleteOpen(true)}
            className="rounded border border-destructive/40 bg-destructive/5 hover:bg-destructive/10 px-4 py-2 text-xs text-destructive transition-colors w-fit"
          >
            {tr("Delete account…", "Usuń konto…")}
          </button>
        ) : (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 flex flex-col gap-3">
            <p className="text-xs text-destructive font-medium">{tr("This is permanent. All your products, variants, and data will be deleted.", "Tej operacji nie można cofnąć. Usuniemy wszystkie Twoje produkty, warianty i dane.")}</p>
            <p className="text-xs text-muted-foreground">{tr("Type ", "Wpisz ")}<strong className="text-foreground font-mono">DELETE</strong>{tr(" to confirm.", ", aby potwierdzić.")}</p>
            <div className="flex gap-2">
              <input
                type="text"
                value={deleteInput}
                onChange={(e) => setDeleteInput(e.target.value)}
                placeholder="DELETE"
                className={`${input} max-w-[160px] font-mono`}
              />
              <button
                onClick={handleDelete}
                disabled={deleteInput !== "DELETE" || deleteLoading}
                className="rounded border border-destructive bg-destructive/10 hover:bg-destructive/20 px-4 py-2 text-xs text-destructive font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {deleteLoading ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />{tr("Deleting…", "Usuwam…")}</> : tr("Delete account", "Usuń konto")}
              </button>
              <button onClick={() => { setDeleteOpen(false); setDeleteInput(""); }} className="text-xs text-muted-foreground hover:text-foreground transition-colors px-2">
                {tr("Cancel", "Anuluj")}
              </button>
            </div>
          </div>
        )}
      </section>

    </div>
  );
}
