import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import LangSwitch from "@/components/LangSwitch";
import Logo from "@/components/Logo";
import { tr } from "@/lib/i18n";
import { EMAIL } from "./company";

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium text-foreground">{title}</h2>
      <div className="flex flex-col gap-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

export const Strong = ({ children }: { children: ReactNode }) => <strong className="text-foreground">{children}</strong>;

export const Mail = () => <a href={`mailto:${EMAIL}`} className="text-primary hover:underline">{EMAIL}</a>;

/** Header, title and footer around the privacy policy and the terms. */
export default function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-border px-6 py-4 flex items-center justify-between gap-4">
        <Link to="/"><Logo className="h-6" /></Link>
        <div className="flex items-center gap-4">
          <LangSwitch />
          <Link to="/" className="text-xs text-muted-foreground hover:text-foreground">{tr("← Back to home", "← Strona główna")}</Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-6 py-12 flex flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-serif text-primary">{title}</h1>
          <p className="text-xs text-muted-foreground">{tr("Last updated:", "Ostatnia aktualizacja:")} {updated}</p>
        </div>
        {children}
      </main>

      <footer className="border-t border-border px-6 py-6 flex items-center justify-between mt-auto">
        <Logo className="h-5 opacity-60" />
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <Link to="/privacy" className="hover:text-foreground">{tr("Privacy", "Prywatność")}</Link>
          <Link to="/terms" className="hover:text-foreground">{tr("Terms", "Regulamin")}</Link>
          <span>© 2026 Vistoom</span>
        </div>
      </footer>
    </div>
  );
}
