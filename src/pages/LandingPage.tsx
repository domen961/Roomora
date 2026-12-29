import { Link } from "react-router-dom";
import { ArrowRight, Check, Plus } from "lucide-react";
import Logo from "@/components/Logo";
import LangSwitch from "@/components/LangSwitch";
import BeforeAfter from "@/components/landing/BeforeAfter";
import RoomScene from "@/components/landing/RoomScene";
import ShopperSteps from "@/components/landing/ShopperSteps";
import { INSTALL_GUIDES } from "@/lib/installGuide";
import { tr } from "@/lib/i18n";

const EMAIL = "contact@vistoom.com";

/** Real before/after photos, once we may publish them: { before: "/landing/before.jpg", after: "/landing/after.jpg" } */
const PHOTOS: { before: string; after: string } | null = null as { before: string; after: string } | null;

/** Address of a sample product people can try. The button shows once this is filled in. */
const DEMO_URL: string | null = null as string | null;

const WRAP = "mx-auto w-full max-w-6xl px-5 sm:px-8";
const H2 = "text-3xl sm:text-[2.6rem] !font-medium !tracking-tight leading-[1.1] text-balance";
const PRIMARY = "inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-primary px-6 py-3 font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary";
const SECONDARY = "inline-flex min-h-12 items-center justify-center rounded-md border border-white/25 px-6 py-3 transition-colors hover:border-white/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary";

const PLANS = [
  { name: tr("Free", "Darmowy"),        price: tr("€0", "0 €"), points: tr("25 pictures to start", "25 wizualizacji na start"), note: tr("Everything included, so you can test it in your shop.", "Wszystkie funkcje, żeby sprawdzić je w swoim sklepie."), cta: { label: tr("Get started free", "Zacznij za darmo"), href: "/login" } },
  { name: "Starter",                    price: tr("€89", "89 €"), points: tr("300 pictures a month", "300 wizualizacji miesięcznie"), note: tr("Email support.", "Wsparcie e-mailowe."), cta: null },
  { name: "Pro",                        price: tr("€199", "199 €"), points: tr("800 pictures a month", "800 wizualizacji miesięcznie"), note: tr("Priority support.", "Priorytetowe wsparcie."), cta: null },
  { name: tr("Custom", "Indywidualny"), price: tr("Let's talk", "Porozmawiajmy"), points: tr("Matched to your traffic", "Dopasowany do Twojego ruchu"), note: tr("Price depends on the number of pictures.", "Cena zależy od liczby wizualizacji."), cta: { label: tr("Write to us", "Napisz do nas"), href: `mailto:${EMAIL}?subject=Vistoom` } },
];

const QUESTIONS = [
  { q: tr("Do I need 3D models of my furniture?", "Czy potrzebuję modeli 3D swoich mebli?"),
    a: tr("No. Vistoom works from the photos and sizes that are already on your product pages.", "Nie. Vistoom korzysta ze zdjęć i wymiarów, które już masz na stronach produktów.") },
  { q: tr("How do I add it to my shop?", "Jak dodać Vistoom do sklepu?"),
    a: tr("You paste one line of code into your shop's settings, once. Your dashboard shows where it goes in your shop system, and has a ready message for the person who looks after your website.", "Wklejasz raz jedną linijkę kodu w ustawieniach sklepu. W panelu pokazujemy, gdzie to zrobić w Twoim systemie, i dajemy gotową wiadomość dla osoby, która zajmuje się Twoją stroną.") },
  { q: tr("How accurate are the pictures?", "Jak dokładne są wizualizacje?"),
    a: tr("They are made by AI and are close, not exact. The size comes from your product data and the look from your photos, but colour, light and proportions can differ a little from the real thing. They help people picture the furniture; they don't replace measuring.", "Tworzy je AI, więc są przybliżone, a nie idealne. Wielkość bierzemy z danych produktu, a wygląd z Twoich zdjęć, ale kolor, światło i proporcje mogą się trochę różnić od rzeczywistości. Pomagają wyobrazić sobie mebel, ale nie zastępują mierzenia.") },
  { q: tr("What happens to my customers' photos?", "Co się dzieje ze zdjęciami moich klientów?"),
    a: tr("They are used only to make the picture the customer asked for. Finished pictures are normally deleted right after delivery, and within about a day at the latest. We don't sell them or train our own models on them.", "Służą tylko do przygotowania wizualizacji, o którą prosi klient. Gotowe obrazy zwykle usuwamy zaraz po dostarczeniu, a najpóźniej w ciągu około doby. Nie sprzedajemy ich i nie trenujemy na nich własnych modeli.") },
  { q: tr("Which furniture does it work with?", "Z jakimi meblami to działa?"),
    a: tr("Tables, chairs, armchairs, sofas, beds and wardrobes. On lamps, rugs and other products the button stays hidden.", "Ze stołami, krzesłami, fotelami, sofami, łóżkami i szafami. Przy lampach, dywanach i innych produktach przycisk się nie pojawia.") },
  { q: tr("What does it cost?", "Ile to kosztuje?"),
    a: tr("You start with 25 free pictures and don't give any card details. Paid plans are coming soon. If you need more before then, write to us.", "Zaczynasz od 25 darmowych wizualizacji, bez podawania karty. Płatne plany pojawią się wkrótce. Jeśli potrzebujesz więcej już teraz, napisz do nas.") },
];

export default function LandingPage() {
  const systems = INSTALL_GUIDES.filter((g) => g.id !== "other").map((g) => g.name.replace(/ \(.*/, ""));

  return (
    <div className="min-h-screen text-base">
      <header className={`${WRAP} flex items-center justify-between gap-4 py-5`}>
        <Logo className="h-7" />
        <nav className="hidden items-center gap-7 text-[15px] text-muted-foreground md:flex">
          <a href="#how-it-works" className="hover:text-foreground">{tr("How it works", "Jak to działa")}</a>
          <a href="#pricing" className="hover:text-foreground">{tr("Pricing", "Cennik")}</a>
          <a href="#questions" className="hover:text-foreground">{tr("Questions", "Pytania")}</a>
        </nav>
        <div className="flex items-center gap-3 sm:gap-5">
          <LangSwitch />
          <Link to="/login" className="py-2 text-[15px] hover:text-primary">{tr("Sign in", "Zaloguj się")}</Link>
        </div>
      </header>

      <main>
        {/* Opening: what it does, shown */}
        <section className={`${WRAP} grid items-center gap-10 pb-20 pt-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14 lg:pb-28 lg:pt-14`}>
          <div className="flex flex-col gap-6">
            <h1 className="text-[2.6rem] !font-medium !tracking-tight leading-[1.05] text-balance sm:text-6xl lg:text-[3.6rem]">
              {tr("Your furniture, in your customer's own room", "Twoje meble w pokoju Twojego klienta")}
            </h1>
            <p className="max-w-lg text-lg leading-relaxed text-muted-foreground">
              {tr("Shoppers take one photo of their room and see your sofa, table or chair in it before they buy.", "Klient robi jedno zdjęcie pokoju i jeszcze przed zakupem widzi w nim Twoją sofę, stół lub krzesło.")}
            </p>
            <p className="max-w-lg text-lg leading-relaxed">
              <strong className="font-medium">{tr("You paste one line of code. Your products add themselves, at their real size.", "Ty wklejasz jedną linijkę kodu. Produkty dodają się same, w prawdziwych wymiarach.")}</strong>{" "}
              <span className="text-muted-foreground">{tr("Works with Shoper, IdoSell, WooCommerce and more.", "Działa z Shoperem, IdoSell, WooCommerce i innymi.")}</span>
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link to="/login" className={PRIMARY}>{tr("Get started free", "Zacznij za darmo")}<ArrowRight className="h-4 w-4" /></Link>
              {DEMO_URL
                ? <a href={DEMO_URL} className={SECONDARY}>{tr("Try it on a sample product", "Wypróbuj na przykładzie")}</a>
                : <a href="#how-it-works" className={SECONDARY}>{tr("See how it works", "Zobacz, jak to działa")}</a>}
            </div>
            <p className="text-sm text-muted-foreground">{tr("25 free pictures. No card needed.", "25 darmowych wizualizacji. Bez podawania karty.")}</p>
          </div>
          <figure className="flex flex-col gap-3">
            <BeforeAfter
              before={PHOTOS ? <img src={PHOTOS.before} alt={tr("A room with the old sofa", "Pokój ze starą sofą")} /> : <RoomScene sofa="old" close className="h-full w-full" />}
              after={PHOTOS ? <img src={PHOTOS.after} alt={tr("The same room with the new sofa", "Ten sam pokój z nową sofą")} /> : <RoomScene sofa="new" close className="h-full w-full" />}
            />
            <figcaption className="text-sm text-muted-foreground">
              {tr("Drag to compare.", "Przesuń, aby porównać.")}{!PHOTOS && tr(" This is a drawn example.", " To przykład w formie rysunku.")}
            </figcaption>
          </figure>
        </section>

        {/* The shopper */}
        <section id="how-it-works" className="scroll-mt-4 bg-card py-20 lg:py-28">
          <div className={`${WRAP} flex flex-col gap-14`}>
            <h2 className={`${H2} mx-auto max-w-2xl text-center`}>{tr("What your customer does", "Co robi Twój klient")}</h2>
            <ShopperSteps />
          </div>
        </section>

        {/* The shop */}
        <section className="bg-primary py-20 text-primary-foreground lg:py-28">
          <div className={`${WRAP} grid gap-12 lg:grid-cols-2 lg:gap-16`}>
            <div className="flex flex-col gap-5">
              <h2 className={H2}>{tr("What you do: paste one line", "Co robisz Ty: wklejasz jedną linijkę")}</h2>
              <p className="max-w-lg text-lg leading-relaxed">
                {tr("The button appears on your furniture pages by itself. The first time someone clicks it, Vistoom reads the name, size and photos from that page and adds the product to your catalog.", "Przycisk sam pojawia się na stronach mebli. Gdy ktoś kliknie go po raz pierwszy, Vistoom odczytuje z tej strony nazwę, wymiary i zdjęcia i dodaje produkt do Twojego katalogu.")}
              </p>
              <ul className="flex flex-col gap-3">
                {[tr("No 3D models", "Bez modeli 3D"), tr("No typing in products", "Bez wpisywania produktów"), tr("You can correct every product in your dashboard", "Każdy produkt możesz poprawić w panelu")].map((x) => (
                  <li key={x} className="flex items-start gap-3 font-medium"><Check className="mt-0.5 h-5 w-5 flex-none" />{x}</li>
                ))}
              </ul>
            </div>
            <div className="flex min-w-0 flex-col justify-center gap-6">
              <pre className="whitespace-pre-wrap rounded-lg bg-[#141414] p-5 font-mono text-[15px] leading-relaxed text-white [overflow-wrap:anywhere] sm:p-7">
                {"<script src=\"https://www.vistoom.com/embed.js\"\n  data-shop=\""}<span className="text-primary">{tr("your-shop-number", "numer-twojego-sklepu")}</span>{"\"></script>"}
              </pre>
              <div className="flex flex-col gap-3">
                <p>{tr("Step-by-step instructions for:", "Instrukcje krok po kroku dla:")}</p>
                <ul className="flex flex-wrap gap-2">
                  {[...systems, tr("other systems", "innych systemów")].map((s) => <li key={s} className="rounded border border-black/35 px-3 py-1.5 font-medium">{s}</li>)}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="scroll-mt-4 py-20 lg:py-28">
          <div className={`${WRAP} flex flex-col gap-10`}>
            <div className="flex max-w-2xl flex-col gap-3">
              <h2 className={H2}>{tr("Start free, choose a plan later", "Zacznij za darmo, plan wybierz później")}</h2>
              <p className="text-lg text-muted-foreground">{tr("One point is one picture in a customer's room.", "1 punkt to 1 wizualizacja w pokoju klienta.")}</p>
            </div>
            {/* Cards side by side; the shared rows keep prices, buttons and texts level across them. */}
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {PLANS.map((p) => (
                <li key={p.name} className="row-span-4 grid grid-rows-subgrid gap-y-5 rounded-lg border border-white/15 bg-card p-5 xl:p-6">
                  <h3 className="text-xl !font-medium !tracking-normal">{p.name}</h3>
                  <p className={`tabular-nums ${/\d/.test(p.price) ? "text-4xl" : "text-2xl leading-10"}`}>{p.price}{/[1-9]/.test(p.price) && <>
                    <span className="text-base text-muted-foreground">{tr(" / month", " / mies.")}</span>
                    <span className="block text-base text-muted-foreground">{tr("+ VAT", "netto + VAT")}</span>
                  </>}</p>
                  {p.cta
                    ? p.cta.href.startsWith("/")
                      ? <Link to={p.cta.href} className={`${PRIMARY} !px-3`}>{p.cta.label}</Link>
                      : <a href={p.cta.href} className={`${SECONDARY} !px-3`}>{p.cta.label}</a>
                    : <p className="flex min-h-12 items-center text-muted-foreground">{tr("Coming soon", "Już wkrótce")}</p>}
                  <div className="flex flex-col gap-1 border-t border-white/15 pt-5"><p className="font-medium">{p.points}</p><p className="text-muted-foreground">{p.note}</p></div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Questions */}
        <section id="questions" className="scroll-mt-4 bg-card py-20 lg:py-28">
          <div className={`${WRAP} grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16`}>
            <div className="flex flex-col gap-4">
              <h2 className={H2}>{tr("Questions and answers", "Pytania i odpowiedzi")}</h2>
              <p className="text-muted-foreground">{tr("Something else? Write to ", "Masz inne pytanie? Napisz: ")}<a href={`mailto:${EMAIL}`} className="text-primary underline-offset-4 hover:underline">{EMAIL}</a></p>
            </div>
            <div className="border-t border-white/20">
              {QUESTIONS.map(({ q, a }, i) => (
                <details key={q} open={i === 0} className="group border-b border-white/20">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-medium hover:text-primary [&::-webkit-details-marker]:hidden">
                    {q}<Plus className="h-5 w-5 flex-none transition-transform group-open:rotate-45 motion-reduce:transition-none" />
                  </summary>
                  <p className="max-w-2xl pb-6 leading-relaxed text-muted-foreground">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Close */}
        <section className="py-20 lg:py-28">
          <div className={`${WRAP} flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center`}>
            <h2 className={`${H2} max-w-2xl`}>{tr("Try it on your own furniture", "Sprawdź na własnych meblach")}</h2>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Link to="/login" className={PRIMARY}>{tr("Create free account", "Załóż darmowe konto")}<ArrowRight className="h-4 w-4" /></Link>
              <a href={`mailto:${EMAIL}`} className={SECONDARY}>{tr("Ask us a question", "Zadaj nam pytanie")}</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className={`${WRAP} flex flex-wrap items-center justify-between gap-4 py-7 text-sm text-muted-foreground`}>
          <Logo className="h-5 opacity-70" />
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link to="/privacy" className="hover:text-foreground">{tr("Privacy", "Prywatność")}</Link>
            <Link to="/terms" className="hover:text-foreground">{tr("Terms", "Regulamin")}</Link>
            <span>© 2026 Vistoom</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
