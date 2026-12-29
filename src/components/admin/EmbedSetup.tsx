import { useEffect, useState } from "react";
import { Copy, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { getSiteDomain, updateSiteDomain } from "@/lib/db";
import { INSTALL_GUIDES } from "@/lib/installGuide";
import { checkShopPage, type ShopCheck } from "@/lib/shopCheck";
import { tr } from "@/lib/i18n";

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
          title={tr("Copy", "Kopiuj")}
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
      <label htmlFor="site-domain" className="text-xs uppercase tracking-widest text-muted-foreground">{tr("Your website", "Twoja strona")}</label>
      <div className="flex gap-2">
        <input
          id="site-domain"
          value={value}
          onChange={(e) => { setValue(e.target.value); setStatus(""); }}
          placeholder={tr("Filled in after the first click on your button", "Uzupełni się po pierwszym kliknięciu przycisku")}
          className="flex-1 rounded-md border border-input bg-card px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <Button variant="outline" size="sm" onClick={save} disabled={status === "saving" || value.trim() === (saved ?? "")}>
          {status === "saving" ? tr("Saving…", "Zapisuję…") : status === "saved" ? tr("Saved", "Zapisano") : tr("Save", "Zapisz")}
        </Button>
      </div>
      <p className={cn("text-xs", status === "error" ? "text-destructive" : "text-muted-foreground")}>
        {status === "error"
          ? tr("Couldn't load or save the website. Check the address and try again.", "Nie udało się wczytać lub zapisać strony. Sprawdź adres i spróbuj ponownie.")
          : tr("Only this website can add products to your catalog automatically.", "Tylko z tej strony produkty mogą dodawać się same do Twojego katalogu.")}
      </p>
    </div>
  );
}

/** Where to paste the line in the shop's own system, and a message for whoever does it for them. */
function WhereToPaste({ line }: { line: string }) {
  const [id, setId] = useState("");
  const guide = INSTALL_GUIDES.find((g) => g.id === id);

  const message = tr(
`Hi! Please add this line to our online shop, on every page, just before </head>:

${line}

It adds a "See it in your room" button to our furniture pages. Nothing else has to be changed. The button appears for customers as soon as the line is saved.

Questions: contact@vistoom.com`,
`Dzień dobry! Proszę dodać tę linijkę do naszego sklepu internetowego, na każdej stronie, tuż przed </head>:

${line}

Dodaje ona przycisk „Zobacz ten mebel w swoim pokoju” na stronach naszych mebli. Nic więcej nie trzeba zmieniać. Klienci zobaczą przycisk od razu po zapisaniu.

Pytania: contact@vistoom.com`);

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
        {tr("Which system does your shop run on?", "Na jakim systemie działa Twój sklep?")}
        <select
          value={id}
          onChange={(e) => setId(e.target.value)}
          className="rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="">{tr("Choose to see where the line goes", "Wybierz, a pokażemy, gdzie wkleić linijkę")}</option>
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
        <summary className="text-xs font-medium cursor-pointer">{tr("Someone else looks after your website? Send them this", "Ktoś inny zajmuje się Twoją stroną? Wyślij tej osobie wiadomość")}</summary>
        <div className="mt-3"><CopyBlock label={tr("Message", "Wiadomość")} value={message} /></div>
      </details>
    </div>
  );
}

const READ_PROBLEMS: Record<string, string> = {
  not_a_product:     tr("This page doesn't look like a piece of furniture. Try the page of one table, chair or sofa.", "To nie wygląda na stronę mebla. Spróbuj ze stroną jednego stołu, krzesła lub sofy."),
  wrong_site:        tr("This page is on a different website than the one saved under \"Your website\" below.", "Ta strona jest w innej domenie niż ta zapisana poniżej w polu „Twoja strona”."),
  too_many_attempts: tr("This page was tried too often today. Try another product, or this one tomorrow.", "Ta strona była dziś sprawdzana zbyt wiele razy. Wybierz inny produkt albo spróbuj jutro."),
  daily_limit:       tr("Today's limit for new products is reached. Try again tomorrow.", "Dzisiejszy limit nowych produktów został wykorzystany. Spróbuj jutro."),
  blocked:           tr("Your website doesn't let our server open this page. That's fine: open the page yourself and click the Vistoom button there.", "Twoja strona nie pozwala naszemu serwerowi otworzyć tego produktu. To nic złego: otwórz go w przeglądarce i kliknij tam przycisk Vistoom."),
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
          aria-label={tr("Link to one of your products", "Link do jednego z Twoich produktów")}
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && link.trim() && !busy) check(); }}
          placeholder={tr("https://yourshop.com/product/oak-table", "https://twojsklep.pl/produkt/stol-debowy")}
          className="flex-1 min-w-0 rounded-md border border-input bg-card px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <Button variant="outline" size="sm" onClick={check} disabled={busy || !link.trim()}>
          {busy ? tr("Checking…", "Sprawdzam…") : tr("Check", "Sprawdź")}
        </Button>
      </div>
      <div role="status" className="flex flex-col gap-1.5">
        {busy && <p className="text-xs text-muted-foreground">{tr("Opening the page and reading the product. This can take up to a minute.", "Otwieram stronę i odczytuję produkt. Może to potrwać do minuty.")}</p>}
        {result?.script === "found"   && line(true,  tr("The Vistoom line is on your website.", "Linijka Vistoom jest na Twojej stronie."))}
        {result?.script === "missing" && line(false, tr("We don't see the Vistoom line on this page yet. If you just added it, clear your shop's cache and check again.", "Nie widzimy jeszcze linijki Vistoom na tej stronie. Jeśli została dodana przed chwilą, wyczyść pamięć podręczną sklepu i sprawdź ponownie."))}
        {result?.script === "other"   && line(false, tr("This page has the Vistoom line of another shop. Paste the one from step 1.", "Na tej stronie jest linijka Vistoom innego sklepu. Wklej tę z kroku 1."))}
        {result?.product && line(true, `${tr("Added to your Catalog:", "Dodano do katalogu:")} ${result.product.name}${result.product.checks?.length ? tr(". Please check its details there.", ". Sprawdź tam jego dane.") : "."}`)}
        {result?.problem && line(false, READ_PROBLEMS[result.problem] ?? tr("The product couldn't be read. Check the link and try again.", "Nie udało się odczytać produktu. Sprawdź link i spróbuj ponownie."))}
        {result?.product && result.script === "found" && (
          <p className="text-xs text-muted-foreground">
            {tr("Now open the page: the button should be under “Add to cart”. If it isn't, place it by hand as described below.", "Teraz otwórz tę stronę: przycisk powinien być pod „Dodaj do koszyka”. Jeśli go tam nie ma, wstaw go ręcznie według opisu poniżej.")}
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
        <h2 className="text-xl text-foreground mb-1">{tr("Add Vistoom to your website", "Dodaj Vistoom do swojej strony")}</h2>
        <p className="text-sm text-muted-foreground">
          {tr("One line for your whole shop. The button and your products are added by themselves.", "Jedna linijka na cały sklep. Przycisk i produkty dodadzą się same.")}
        </p>
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2 mb-2">
          <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-semibold flex-shrink-0">1</span>
          <p className="text-sm font-medium">{tr("Paste this line once in your shop", "Wklej tę linijkę raz w swoim sklepie")}</p>
        </div>
        <CopyBlock label={tr("Your line", "Twoja linijka")} value={scriptTag} />
        <p className="text-xs text-muted-foreground mt-1 mb-3">
          {tr("The button appears for shoppers on all your furniture pages as soon as you save.", "Gdy tylko zapiszesz, klienci zobaczą przycisk na stronach wszystkich mebli.")}
        </p>
        <WhereToPaste line={scriptTag} />
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2 mb-2">
          <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-semibold flex-shrink-0">2</span>
          <p className="text-sm font-medium">{tr("Check it with a link to one of your products", "Sprawdź, wklejając link do jednego z produktów")}</p>
        </div>
        <CheckShop merchantId={merchantId} onChecked={() => setChecks((n) => n + 1)} />
      </div>

      <SiteDomain key={checks} merchantId={merchantId} />

      <div className="rounded-lg border border-border bg-card p-4 flex flex-col gap-1">
        <p className="text-xs font-medium">{tr("How it works", "Jak to działa")}</p>
        <p className="text-xs text-muted-foreground">
          {tr("The button appears on product pages, under “Add to cart”, and stays off lamps, rugs and other things that aren't furniture. The first time a shopper clicks it, Vistoom reads the name, size and photos from that page and adds the product to your Catalog, where you can correct it. Shoppers photograph their room and see the product in it, without leaving your page.", "Przycisk pojawia się na stronach produktów, pod „Dodaj do koszyka”, ale nie przy lampach, dywanach i innych rzeczach, które nie są meblami. Gdy klient kliknie go po raz pierwszy, Vistoom odczyta z tej strony nazwę, wymiary i zdjęcia i doda produkt do katalogu, gdzie możesz go poprawić. Klient robi zdjęcie pokoju i widzi w nim produkt, nie opuszczając Twojej strony.")}
        </p>
      </div>

      <details className="rounded-lg border border-border bg-card p-4">
        <summary className="text-xs font-medium cursor-pointer">{tr("Prefer to place the button yourself?", "Wolisz wstawić przycisk samodzielnie?")}</summary>
        <div className="flex flex-col gap-2 mt-3">
          <p className="text-xs text-muted-foreground">
            {tr("Put this in your product page template where you want the button. Pages that have it don't get the automatic one. To use a product you added by hand, copy its own button with ", "Wklej ten kod w szablonie strony produktu, w miejscu, w którym ma być przycisk. Na takich stronach nie pojawi się przycisk automatyczny. Kod przycisku dla produktu dodanego ręcznie skopiujesz przyciskiem ")}<strong>ID</strong>{tr(" in the Catalog tab.", " w zakładce Katalog.")}
          </p>
          <CopyBlock label={tr("Product button", "Przycisk produktu")} value={buttonAttr} />
          <p className="text-xs text-muted-foreground">
            {tr("To turn the automatic button off everywhere, add ", "Aby wyłączyć automatyczny przycisk na całej stronie, dodaj ")}<code className="bg-secondary rounded px-1">data-button="manual"</code>{tr(" to your line.", " do swojej linijki.")}
          </p>
        </div>
      </details>
    </div>
  );
}
