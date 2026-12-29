import { Link } from "react-router-dom";
import { ArrowRight, Code, Sofa, Sparkles } from "lucide-react";
import Logo from "@/components/Logo";
import { INSTALL_GUIDES } from "@/lib/installGuide";
import { tr } from "@/lib/i18n";
import LangSwitch from "@/components/LangSwitch";

export default function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col">

      {/* Nav */}
      <header className="px-6 py-4 flex items-center justify-between border-b border-border/40">
        <Logo className="h-7" />
        <div className="flex items-center gap-4">
          <LangSwitch />
          <Link
            to="/login"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            {tr("Sign in →", "Zaloguj się →")}
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className="flex-1 flex flex-col items-center justify-center text-center px-6 py-24 gap-8">
        <div className="flex flex-col items-center gap-5 max-w-2xl">
          <span className="text-xs uppercase tracking-widest text-primary border border-primary/30 rounded-full px-4 py-1">
            {tr("AI-powered furniture visualisation", "Wizualizacja mebli z pomocą AI")}
          </span>
          <h1 className="text-5xl sm:text-6xl font-light tracking-wide leading-tight">
            {tr("Let customers see your furniture", "Pokaż klientom swoje meble")}<br />
            <span className="text-primary">{tr("in their own room.", "w ich własnym pokoju.")}</span>
          </h1>
          <p className="text-lg text-muted-foreground max-w-xl leading-relaxed">
            {tr("Paste one line into your shop. The button and your products are added by themselves, and customers see your furniture in a photo of their own room.", "Wklej jedną linijkę do swojego sklepu. Przycisk i produkty dodadzą się same, a klienci zobaczą Twoje meble na zdjęciu własnego pokoju.")}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-center">
          <Link
            to="/login"
            className="inline-flex items-center gap-2 bg-primary text-primary-foreground px-6 py-3 rounded-md text-sm font-medium hover:bg-primary/90 transition-colors"
          >
            {tr("Get started free ", "Zacznij za darmo ")}<ArrowRight className="h-4 w-4" />
          </Link>
          <a
            href="#how-it-works"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors px-4 py-3"
          >
            {tr("See how it works ↓", "Zobacz, jak to działa ↓")}
          </a>
        </div>

        {/* Mock preview */}
        <div className="mt-4 w-full max-w-2xl rounded-xl border border-border bg-card overflow-hidden shadow-lg">
          <div className="border-b border-border px-4 py-2.5 flex items-center gap-2">
            <div className="h-2.5 w-2.5 rounded-full bg-border" />
            <div className="h-2.5 w-2.5 rounded-full bg-border" />
            <div className="h-2.5 w-2.5 rounded-full bg-border" />
            <span className="ml-2 text-xs text-muted-foreground">{tr("yourshop.com/products/sofa", "twojsklep.pl/produkt/sofa")}</span>
          </div>
          <div className="p-8 flex flex-col sm:flex-row gap-8 items-center">
            <div className="w-36 h-36 rounded-lg bg-secondary flex items-center justify-center flex-shrink-0">
              <span className="text-xs text-muted-foreground text-center px-2">{tr("Product photo", "Zdjęcie produktu")}</span>
            </div>
            <div className="flex flex-col gap-3 flex-1 items-start">
              <div className="h-4 w-40 rounded bg-secondary" />
              <div className="h-3 w-56 rounded bg-secondary/70" />
              <div className="h-3 w-48 rounded bg-secondary/50" />
              <div className="mt-2 h-3 w-24 rounded bg-secondary/40" />
              <button className="mt-3 inline-flex items-center gap-2 bg-primary text-primary-foreground text-xs px-4 py-2 rounded-md font-medium">
                <Sparkles className="h-3.5 w-3.5" />
                {tr("See in your room", "Zobacz w swoim pokoju")}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="border-t border-border px-6 py-24">
        <div className="max-w-4xl mx-auto flex flex-col gap-16">
          <div className="text-center flex flex-col gap-3">
            <h2 className="text-3xl font-light tracking-wide">{tr("Three steps. That's it.", "Trzy kroki. To wszystko.")}</h2>
            <p className="text-muted-foreground">{tr("No 3D models, and no products to type in.", "Bez modeli 3D i bez ręcznego wpisywania produktów.")}</p>
          </div>

          <div className="grid sm:grid-cols-3 gap-8">
            {[
              {
                icon: <Code className="h-6 w-6 text-primary" />,
                step: "01",
                title: tr("Paste one line", "Wklej jedną linijkę"),
                body: tr("Copy your line from the dashboard and paste it into your shop once. We show you where it goes in your shop system.", "Skopiuj swoją linijkę z panelu i wklej ją raz w sklepie. Pokażemy Ci, gdzie to zrobić w Twoim systemie."),
              },
              {
                icon: <Sofa className="h-6 w-6 text-primary" />,
                step: "02",
                title: tr("Your products add themselves", "Produkty dodają się same"),
                body: tr("The button appears on your furniture pages. Vistoom reads each product's name, size and photos from its page. You can correct anything in your catalog.", "Przycisk pojawia się na stronach mebli. Vistoom odczytuje z nich nazwę, wymiary i zdjęcia każdego produktu. Wszystko możesz poprawić w swoim katalogu."),
              },
              {
                icon: <Sparkles className="h-6 w-6 text-primary" />,
                step: "03",
                title: tr("Customers see it live", "Klienci widzą mebel u siebie"),
                body: tr("Shoppers click the button, photograph their room and see your product in it before they buy.", "Klient klika przycisk, robi zdjęcie pokoju i jeszcze przed zakupem widzi w nim Twój produkt."),
              },
            ].map(({ icon, step, title, body }) => (
              <div key={step} className="flex flex-col gap-4">
                <div className="flex items-center gap-3">
                  <span className="text-xs text-muted-foreground/50 font-mono tabular-nums">{step}</span>
                  <div className="h-px flex-1 bg-border" />
                  {icon}
                </div>
                <h3 className="text-base font-medium">{title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Embed preview */}
      <section className="border-t border-border px-6 py-24 bg-card/40">
        <div className="max-w-2xl mx-auto flex flex-col gap-8 items-center text-center">
          <h2 className="text-3xl font-light tracking-wide">{tr("The whole integration.", "Cała integracja.")}</h2>
          <p className="text-muted-foreground">{tr("One line for your whole shop.", "Jedna linijka na cały sklep.")}</p>
          <div className="w-full text-left flex flex-col gap-4">
            <div className="rounded-lg border border-border bg-background overflow-hidden">
              <div className="px-4 py-2 border-b border-border flex items-center justify-between">
                <span className="text-xs text-muted-foreground font-mono">{tr("Paste once in your shop", "Wklej raz w swoim sklepie")}</span>
              </div>
              <pre className="px-4 py-4 text-xs text-muted-foreground font-mono overflow-x-auto leading-relaxed">
                <span className="text-primary/70">&lt;script</span>
                {` src="${window.location.origin}/embed.js"\n`}
                {'        '}
                <span className="text-primary/70">data-shop</span>
                {`="YOUR_SHOP_ID"></script>`}
              </pre>
            </div>
            <p className="text-sm text-muted-foreground text-center">
              {tr("Step-by-step instructions for ", "Instrukcje krok po kroku dla systemów ")}{INSTALL_GUIDES.filter((g) => g.id !== "other").map((g) => g.name.replace(/ \(.*/, "")).join(", ")}{tr(" and other systems.", " i innych.")}
            </p>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section className="border-t border-border px-6 py-24 bg-card/40">
        <div className="max-w-5xl mx-auto flex flex-col gap-12">
          <div className="text-center flex flex-col gap-3">
            <h2 className="text-3xl font-light tracking-wide">{tr("Simple, transparent pricing", "Prosty i przejrzysty cennik")}</h2>
            <p className="text-muted-foreground">{tr("One Gen Point = one customer AR placement. No hidden fees.", "1 punkt = 1 wizualizacja w pokoju klienta. Bez ukrytych opłat.")}</p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
            {[
              {
                name:     tr("Free", "Darmowy"),
                price:    "€0",
                points:   tr("25 AR try-ons", "25 wizualizacji"),
                popular:  false,
                features: [tr("25 Gen Points included", "25 punktów na start"), tr("Variant creator", "Kreator wariantów"), tr("Embed on any website", "Działa na każdej stronie"), tr("Community support", "Wsparcie społeczności")],
                cta:      { label: tr("Get started free", "Zacznij za darmo"), href: "/login", disabled: false },
              },
              {
                name:     "Starter",
                price:    "€120",
                points:   tr("300 AR try-ons / mo", "300 wizualizacji / mies."),
                popular:  false,
                features: [tr("300 Gen Points / month", "300 punktów miesięcznie"), tr("Variant creator", "Kreator wariantów"), tr("Embed on any website", "Działa na każdej stronie"), tr("Email support", "Wsparcie e-mailowe")],
                cta:      { label: tr("Coming soon", "Już wkrótce"), href: null, disabled: true },
              },
              {
                name:     "Pro",
                price:    "€240",
                points:   tr("1,000 AR try-ons / mo", "1000 wizualizacji / mies."),
                popular:  true,
                features: [tr("1,000 Gen Points / month", "1000 punktów miesięcznie"), tr("Variant creator", "Kreator wariantów"), tr("Embed on any website", "Działa na każdej stronie"), tr("Priority support", "Priorytetowe wsparcie")],
                cta:      { label: tr("Coming soon", "Już wkrótce"), href: null, disabled: true },
              },
              {
                name:     tr("Custom", "Indywidualny"),
                price:    tr("Let's talk", "Porozmawiajmy"),
                points:   tr("Tailored to your traffic", "Dopasowany do Twojego ruchu"),
                popular:  false,
                features: [tr("Volume-based pricing", "Cena zależna od liczby wizualizacji"), tr("High monthly limits", "Wysokie limity miesięczne"), tr("Variant creator", "Kreator wariantów"), tr("Dedicated support", "Dedykowany opiekun")],
                cta:      { label: tr("Contact us", "Napisz do nas"), href: "mailto:contact@vistoom.com?subject=Vistoom%20Custom%20Plan", disabled: false },
              },
            ].map((plan) => (
              <div
                key={plan.name}
                className={`relative rounded-xl border bg-card flex flex-col gap-5 p-6 ${
                  plan.popular ? "border-primary/60 shadow-lg shadow-primary/10" : "border-border"
                }`}
              >
                {plan.popular && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 text-[10px] font-semibold uppercase tracking-widest bg-primary text-primary-foreground rounded-full px-3 py-0.5">
                    {tr("Most popular", "Najpopularniejszy")}
                  </span>
                )}

                <div className="flex flex-col gap-1">
                  <p className="text-xs text-muted-foreground uppercase tracking-widest">{plan.name}</p>
                  <p className={`${/\d/.test(plan.price) ? "text-3xl" : "text-2xl leading-9"} font-light text-foreground`}>{plan.price}<span className="text-base text-muted-foreground">{plan.price.startsWith("€") && plan.price !== "€0" ? tr(" /mo", " /mies.") : ""}</span></p>
                  <p className="text-xs text-primary">{plan.points}</p>
                </div>

                <ul className="flex flex-col gap-2 flex-1">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-xs text-muted-foreground">
                      <span className="text-primary mt-0.5 flex-shrink-0">✓</span>
                      {f}
                    </li>
                  ))}
                </ul>

                {plan.cta.disabled ? (
                  <button disabled className="w-full rounded-md border border-border py-2.5 text-xs text-muted-foreground cursor-not-allowed opacity-50">
                    {plan.cta.label}
                  </button>
                ) : plan.cta.href!.startsWith("mailto:") || plan.cta.href!.startsWith("http") ? (
                  <a
                    href={plan.cta.href!}
                    className="w-full rounded-md bg-primary text-primary-foreground py-2.5 text-xs font-medium text-center hover:bg-primary/90 transition-colors"
                  >
                    {plan.cta.label}
                  </a>
                ) : (
                  <Link
                    to={plan.cta.href!}
                    className="w-full rounded-md bg-primary text-primary-foreground py-2.5 text-xs font-medium text-center hover:bg-primary/90 transition-colors"
                  >
                    {plan.cta.label}
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-border px-6 py-24">
        <div className="max-w-xl mx-auto flex flex-col items-center gap-6 text-center">
          <h2 className="text-4xl font-light tracking-wide">{tr("Ready to boost conversions?", "Chcesz sprzedawać więcej?")}</h2>
          <p className="text-muted-foreground">
            {tr("Set up your first product in under 10 minutes. No credit card required.", "Pierwszy produkt ustawisz w mniej niż 10 minut. Bez podawania karty.")}
          </p>
          <Link
            to="/login"
            className="inline-flex items-center gap-2 bg-primary text-primary-foreground px-8 py-3.5 rounded-md text-sm font-medium hover:bg-primary/90 transition-colors"
          >
            {tr("Create free account ", "Załóż darmowe konto ")}<ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border px-6 py-6 flex items-center justify-between">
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
