import { chooseLang, lang, type Lang } from "@/lib/i18n";

/** PL | EN */
export default function LangSwitch() {
  return (
    <div className="flex items-center gap-1 text-xs" role="group" aria-label="Język / Language">
      {(["pl", "en"] as Lang[]).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          onClick={() => { if (l !== lang) chooseLang(l); }}
          aria-pressed={l === lang}
          aria-label={l === "pl" ? "Polski" : "English"}
          className={`px-1.5 py-1 uppercase transition-colors ${l === lang ? "text-foreground font-medium" : "text-muted-foreground hover:text-foreground"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
