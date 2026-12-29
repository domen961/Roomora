import { Mail, Section, Strong } from "./LegalPage";
import { COMPANY, STREET } from "./company";

/** Polish version of the terms. Keep it in step with TermsPage.tsx. */
export default function TermsPl() {
  return (
    <>
      <Section title="1. Umowa">
        <p>Niniejszy regulamin określa zasady korzystania z Vistoom, usługi prowadzonej przez {COMPANY}, {STREET} („my”). Zakładając konto lub korzystając z usługi, akceptujesz ten regulamin. Jeśli korzystasz z Vistoom w imieniu firmy, potwierdzasz, że masz prawo ją reprezentować.</p>
      </Section>

      <Section title="2. Usługa">
        <p>Vistoom udostępnia sprzedawcom narzędzie „zobacz w swoim pokoju” do osadzenia na stronie, które z pomocą AI umieszcza meble sprzedawcy na zdjęciu pokoju przekazanym przez klienta, oraz panel do zarządzania produktami i wykorzystaniem usługi. Wraz z rozwojem produktu funkcje mogą się zmieniać lub zostać wycofane.</p>
      </Section>

      <Section title="3. Konta">
        <p>Vistoom jest przeznaczony do użytku firmowego. Odpowiadasz za swoje dane logowania i za wszystkie działania wykonane na Twoim koncie. Podawaj prawdziwe informacje i dbaj o ich aktualność.</p>
      </Section>

      <Section title="4. Obowiązki sprzedawcy">
        <ul className="list-disc pl-5 flex flex-col gap-1">
          <li>Musisz mieć prawa do nazw, opisów i zdjęć produktów, które dodajesz lub importujesz.</li>
          <li>Odpowiadasz za poprawność danych produktów, w tym wymiarów, od których zależy wygląd wizualizacji.</li>
          <li>Musisz udostępniać narzędzie klientom zgodnie z prawem, w tym przekazać im wymagane informacje lub uzyskać wymagane zgody na przetwarzanie zdjęć ich pokoi.</li>
          <li>Musisz przestrzegać obowiązującego prawa oraz regulaminów stron, na których osadzasz narzędzie.</li>
        </ul>
      </Section>

      <Section title="5. Dozwolone korzystanie">
        <p>Nie wolno nadużywać usługi, w szczególności: przesyłać treści bezprawnych, naruszających cudze prawa lub szkodliwych; podejmować prób odtworzenia kodu źródłowego, przeciążenia usługi albo obejścia limitów lub zabezpieczeń; ani używać usługi do przetwarzania wizerunków osób w celu ich identyfikacji lub w jakimkolwiek celu niezgodnym z prawem.</p>
      </Section>

      <Section title="6. Punkty i wykorzystanie">
        <p>Wykorzystanie usługi jest rozliczane w „punktach” (Gen Points). Jeden punkt odpowiada wygenerowaniu jednej wizualizacji pokoju. Wygenerowanie kolejnej wizualizacji tego samego zdjęcia zużywa kolejny punkt. Ponowna próba po tym, jak wizualizacja nie dotarła, nie zużywa punktu. Punkty nie mają wartości pieniężnej, są przypisane do okresu Twojego planu, nie można ich przenosić ani otrzymać za nie zwrotu, chyba że wymaga tego prawo.</p>
      </Section>

      <Section title="7. Plany i opłaty">
        <p>Plany abonamentowe, zawarte w nich punkty i ceny są podane w aplikacji i mogą się zmienić po uprzednim powiadomieniu. W okresie bezpłatnym lub testowym usługa jest świadczona bez opłat. W przypadku płatnych planów opłaty są pobierane z góry za okres planu i nie zawierają należnych podatków, o ile nie zaznaczono inaczej.</p>
      </Section>

      <Section title="8. Własność intelektualna">
        <p>Zachowujesz wszystkie prawa do swoich treści (produktów, zdjęć i wygenerowanych wizualizacji swoich produktów). My zachowujemy wszystkie prawa do platformy, oprogramowania i marki Vistoom. Udzielasz nam ograniczonej licencji potrzebnej do przechowywania i przetwarzania Twoich treści w celu świadczenia usługi.</p>
      </Section>

      <Section title="9. Wizualizacje generowane przez AI — ważne">
        <p>
          Wizualizacje tworzy AI i są to <Strong>obrazy przybliżone, a nie dokładne odwzorowania</Strong>. Kolor, faktura, skala,
          proporcje, oświetlenie i ustawienie mogą różnić się od rzeczywistego produktu i rzeczywistego pokoju. Wizualizacje
          mają jedynie pomóc wyobraźni i nie należy traktować ich jako dokładnego przedstawienia przy podejmowaniu decyzji
          o zakupie. Nie gwarantujemy dokładności żadnej wizualizacji i ani my, ani sprzedawca nie odpowiadamy za różnice
          między wizualizacją a rzeczywistym produktem lub pokojem.
        </p>
      </Section>

      <Section title="10. Dostępność i wyłączenie gwarancji">
        <p>Usługa jest świadczona w stanie, w jakim jest, i w miarę dostępności, bez jakichkolwiek gwarancji, w najszerszym zakresie dozwolonym przez prawo. Nie gwarantujemy działania nieprzerwanego ani wolnego od błędów, a generowanie wizualizacji zależy od zewnętrznych dostawców AI, na których dostępność nie mamy wpływu.</p>
      </Section>

      <Section title="11. Ograniczenie odpowiedzialności">
        <p>W najszerszym zakresie dozwolonym przez prawo nie odpowiadamy za szkody pośrednie, uboczne lub wynikowe ani za utracone zyski lub dane. Nasza łączna odpowiedzialność związana z usługą jest ograniczona do kwoty zapłaconej nam przez Ciebie w ciągu dwunastu miesięcy przed zdarzeniem, z którego wynika roszczenie. Żadne postanowienie nie ogranicza odpowiedzialności, której zgodnie z prawem ograniczyć nie można.</p>
      </Section>

      <Section title="12. Zakończenie korzystania">
        <p>Możesz w każdej chwili przestać korzystać z Vistoom i usunąć konto. Możemy zawiesić lub zakończyć dostęp w razie naruszenia regulaminu lub w celu ochrony usługi. Po zakończeniu Twoje konto i powiązane dane są usuwane zgodnie z polityką prywatności.</p>
      </Section>

      <Section title="13. Prawo właściwe">
        <p>Regulamin podlega prawu polskiemu, a spory rozstrzygają właściwe sądy w Polsce, chyba że bezwzględnie obowiązujące przepisy o ochronie konsumentów stanowią inaczej.</p>
      </Section>

      <Section title="14. Zmiany">
        <p>Możemy od czasu do czasu aktualizować ten regulamin. Istotne zmiany zaznaczymy datą ostatniej aktualizacji, a w razie potrzeby poinformujemy o nich sprzedawców. Dalsze korzystanie z usługi po wejściu zmian w życie oznacza ich akceptację.</p>
      </Section>

      <Section title="15. Kontakt">
        <p>Pytania dotyczące regulaminu: <Mail />, {COMPANY}, {STREET}.</p>
      </Section>
    </>
  );
}
