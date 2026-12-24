import { useEffect, useState } from "react";
import { Copy, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { getSiteDomain, updateSiteDomain } from "@/lib/db";

interface Props {
  merchantId: string;
}

function CopyBlock({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs uppercase tracking-widest text-muted-foreground">{label}</p>
      <div className="relative">
        <pre className="rounded-lg bg-card border border-border p-4 text-xs text-foreground overflow-x-auto whitespace-pre-wrap break-all pr-10 font-mono">
          {value}
        </pre>
        <button
          onClick={copy}
          className={cn(
            "absolute top-2 right-2 p-1.5 rounded border transition-colors",
            copied
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-border text-muted-foreground hover:text-foreground hover:border-primary/40"
          )}
          title="Copy"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </div>
    </div>
  );
}

/** The website that may add products by itself. Filled in by the first visitor's click. */
function SiteDomain({ merchantId }: Props) {
  const [saved,  setSaved]  = useState<string | null>(null);
  const [value,  setValue]  = useState("");
  const [status, setStatus] = useState<"" | "saving" | "saved" | "error">("");

  useEffect(() => {
    let stale = false;
    getSiteDomain(merchantId)
      .then((d) => { if (!stale) { setSaved(d); setValue(d ?? ""); setStatus(""); } })
      .catch((err) => { console.error(err); if (!stale) setStatus("error"); });
    return () => { stale = true; };
  }, [merchantId]);

  const save = async () => {
    let domain: string | null = null;
    if (value.trim()) {
      try { domain = new URL(/^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`).hostname.replace(/^www\./, ""); }
      catch { setStatus("error"); return; }
    }
    setStatus("saving");
    try {
      await updateSiteDomain(merchantId, domain);
      setSaved(domain);
      setValue(domain ?? "");
      setStatus("saved");
    } catch (err) {
      console.error(err);
      setStatus("error");
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="site-domain" className="text-xs uppercase tracking-widest text-muted-foreground">Your website</label>
      <div className="flex gap-2">
        <input
          id="site-domain"
          value={value}
          onChange={(e) => { setValue(e.target.value); setStatus(""); }}
          placeholder="Filled in after the first click on your button"
          className="flex-1 rounded-md border border-input bg-card px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <Button variant="outline" size="sm" onClick={save} disabled={status === "saving" || value.trim() === (saved ?? "")}>
          {status === "saving" ? "Saving…" : status === "saved" ? "Saved" : "Save"}
        </Button>
      </div>
      <p className={cn("text-xs", status === "error" ? "text-destructive" : "text-muted-foreground")}>
        {status === "error"
          ? "Couldn't load or save the website. Check the address and try again."
          : "Only this website can add products to your catalog automatically."}
      </p>
    </div>
  );
}

export default function EmbedSetup({ merchantId }: Props) {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://furora.com";

  const scriptTag = `<script src="${origin}/embed.js" data-shop="${merchantId}"></script>`;
  const buttonAttr = `<button data-furora-product>See in your room</button>`;

  return (
    <div className="flex flex-col gap-8 max-w-2xl">
      <div>
        <h2 className="text-xl text-foreground mb-1">Add Furora to your website</h2>
        <p className="text-sm text-muted-foreground">
          Two steps, and the same code works for every product.
        </p>
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2 mb-2">
          <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-semibold flex-shrink-0">1</span>
          <p className="text-sm font-medium">Paste this script tag once in your website's <code className="text-xs bg-card border border-border rounded px-1 py-0.5">&lt;head&gt;</code></p>
        </div>
        <CopyBlock label="Script tag" value={scriptTag} />
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2 mb-2">
          <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-semibold flex-shrink-0">2</span>
          <p className="text-sm font-medium">Add this button to your product page template</p>
        </div>
        <CopyBlock label="Product button" value={buttonAttr} />
        <p className="text-xs text-muted-foreground mt-1">
          The first time a shopper clicks it on a product, Furora reads the name, size and photos from
          that page and adds the product to your Catalog, where you can correct it. To use a product you
          added by hand instead, copy its own button with <strong>ID</strong> in the Catalog tab.
        </p>
      </div>

      <SiteDomain merchantId={merchantId} />

      <div className="rounded-lg border border-border bg-card p-4 flex flex-col gap-1">
        <p className="text-xs font-medium">How it works</p>
        <p className="text-xs text-muted-foreground">
          When a shopper clicks any element tagged with <code className="bg-secondary rounded px-1">data-furora-product</code>,
          a Furora overlay opens. They take a photo of their room and see your product placed inside it — without leaving your page.
        </p>
      </div>
    </div>
  );
}
