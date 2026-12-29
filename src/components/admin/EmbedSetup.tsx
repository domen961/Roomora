import { useEffect, useState } from "react";
import { Copy, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { getSiteDomain, updateSiteDomain } from "@/lib/db";
import { INSTALL_GUIDES } from "@/lib/installGuide";
import { checkShopPage, type ShopCheck } from "@/lib/shopCheck";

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
        <pre className="rounded-lg bg-card border border-border p-4 text-xs text-foreground overflow-x-auto whitespace-pre-wrap [overflow-wrap:anywhere] pr-10 font-mono">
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

/** Where to paste the line in the shop's own system, and a message for whoever does it for them. */
function WhereToPaste({ line }: { line: string }) {
  const [id, setId] = useState("");
  const guide = INSTALL_GUIDES.find((g) => g.id === id);

  const message = `Hi! Please add this line to our online shop, on every page, just before </head>:

${line}

It adds a "See it in your room" button to our furniture pages. Nothing else has to be changed. The button appears for customers as soon as the line is saved.

Questions: contact@vistoom.com`;

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
        Which system does your shop run on?
        <select
          value={id}
          onChange={(e) => setId(e.target.value)}
          className="rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="">Choose to see where the line goes</option>
          {INSTALL_GUIDES.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </label>

      {guide && (
        <div className="rounded-lg border border-border bg-card p-4 flex flex-col gap-3">
          <ol className="list-decimal pl-4 flex flex-col gap-1.5 text-sm text-foreground marker:text-primary">
            {guide.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
          {guide.note && <p className="text-xs text-muted-foreground">{guide.note}</p>}
        </div>
      )}

      <details className="rounded-lg border border-border bg-card p-4" open={id === "other" || id === "prestashop"}>
        <summary className="text-xs font-medium cursor-pointer">Someone else looks after your website? Send them this</summary>
        <div className="mt-3"><CopyBlock label="Message" value={message} /></div>
      </details>
    </div>
  );
}

const READ_PROBLEMS: Record<string, string> = {
  not_a_product:     "This page doesn't look like a piece of furniture. Try the page of one table, chair or sofa.",
  wrong_site:        "This page is on a different website than the one saved under \"Your website\" below.",
  too_many_attempts: "This page was tried too often today. Try another product, or this one tomorrow.",
  daily_limit:       "Today's limit for new products is reached. Try again tomorrow.",
  blocked:           "Your website doesn't let our server open this page. That's fine: open the page yourself and click the Vistoom button there.",
};

/** Paste one product link: is the script there, and can the product be read? */
function CheckShop({ merchantId, onChecked }: Props & { onChecked: () => void }) {
  const [link,   setLink]   = useState("");
  const [busy,   setBusy]   = useState(false);
  const [result, setResult] = useState<ShopCheck | null>(null);

  const check = async () => {
    setBusy(true);
    setResult(null);
    setResult(await checkShopPage(merchantId, link.trim()));
    setBusy(false);
    onChecked();
  };

  const line = (ok: boolean, text: string) => (
    <p className="flex gap-2 text-xs">
      <span aria-hidden="true" className={ok ? "text-primary" : "text-destructive"}>{ok ? "✓" : "✕"}</span>
      <span>{text}</span>
    </p>
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          aria-label="Link to one of your products"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && link.trim() && !busy) check(); }}
          placeholder="https://yourshop.com/product/oak-table"
          className="flex-1 min-w-0 rounded-md border border-input bg-card px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <Button variant="outline" size="sm" onClick={check} disabled={busy || !link.trim()}>
          {busy ? "Checking…" : "Check"}
        </Button>
      </div>
      <div role="status" className="flex flex-col gap-1.5">
        {busy && <p className="text-xs text-muted-foreground">Opening the page and reading the product. This can take up to a minute.</p>}
        {result?.script === "found"   && line(true,  "The Vistoom line is on your website.")}
        {result?.script === "missing" && line(false, "We don't see the Vistoom line on this page yet. If you just added it, clear your shop's cache and check again.")}
        {result?.script === "other"   && line(false, "This page has the Vistoom line of another shop. Paste the one from step 1.")}
        {result?.product && line(true, `Added to your Catalog: ${result.product.name}${result.product.checks?.length ? ". Please check its details there." : "."}`)}
        {result?.problem && line(false, READ_PROBLEMS[result.problem] ?? "The product couldn't be read. Check the link and try again.")}
        {result?.product && result.script === "found" && (
          <p className="text-xs text-muted-foreground">
            Now open the page: the button should be under “Add to cart”. If it isn't, place it by hand as described below.
          </p>
        )}
      </div>
    </div>
  );
}

export default function EmbedSetup({ merchantId }: Props) {
  const { origin } = window.location;
  const [checks, setChecks] = useState(0);   // the first check fills in the website

  const scriptTag = `<script src="${origin}/embed.js" data-shop="${merchantId}"></script>`;
  const buttonAttr = `<button data-vistoom-product>See in your room</button>`;

  return (
    <div className="flex flex-col gap-8 max-w-2xl">
      <div>
        <h2 className="text-xl text-foreground mb-1">Add Vistoom to your website</h2>
        <p className="text-sm text-muted-foreground">
          One line for your whole shop. The button and your products are added by themselves.
        </p>
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2 mb-2">
          <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-semibold flex-shrink-0">1</span>
          <p className="text-sm font-medium">Paste this line once in your shop</p>
        </div>
        <CopyBlock label="Your line" value={scriptTag} />
        <p className="text-xs text-muted-foreground mt-1 mb-3">
          The button appears for shoppers on all your furniture pages as soon as you save.
        </p>
        <WhereToPaste line={scriptTag} />
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2 mb-2">
          <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-semibold flex-shrink-0">2</span>
          <p className="text-sm font-medium">Check it with a link to one of your products</p>
        </div>
        <CheckShop merchantId={merchantId} onChecked={() => setChecks((n) => n + 1)} />
      </div>

      <SiteDomain key={checks} merchantId={merchantId} />

      <div className="rounded-lg border border-border bg-card p-4 flex flex-col gap-1">
        <p className="text-xs font-medium">How it works</p>
        <p className="text-xs text-muted-foreground">
          The button appears on product pages, under “Add to cart”, and stays off lamps, rugs and other things that aren't furniture.
          The first time a shopper clicks it, Vistoom reads the name, size and photos from that page and adds the product to
          your Catalog, where you can correct it. Shoppers photograph their room and see the product in it, without leaving your page.
        </p>
      </div>

      <details className="rounded-lg border border-border bg-card p-4">
        <summary className="text-xs font-medium cursor-pointer">Prefer to place the button yourself?</summary>
        <div className="flex flex-col gap-2 mt-3">
          <p className="text-xs text-muted-foreground">
            Put this in your product page template where you want the button. Pages that have it don't get the automatic one.
            To use a product you added by hand, copy its own button with <strong>ID</strong> in the Catalog tab.
          </p>
          <CopyBlock label="Product button" value={buttonAttr} />
          <p className="text-xs text-muted-foreground">
            To turn the automatic button off everywhere, add <code className="bg-secondary rounded px-1">data-button="manual"</code> to your line.
          </p>
        </div>
      </details>
    </div>
  );
}
