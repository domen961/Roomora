import { Mail, Section, Strong } from "./LegalPage";
import { COMPANY, STREET } from "./company";

/** Polish version of the privacy policy. Keep it in step with PrivacyPage.tsx. */
export default function PrivacyPl() {
  return (
    <>
      <Section title="1. Kim jesteśmy">
        <p>
          Vistoom („my”) to usługa prowadzona przez {COMPANY}, {STREET}. Vistoom pozwala internetowym sklepom meblowym
          („sprzedawcom”) dodać na stronach produktów przycisk „zobacz w swoim pokoju”, dzięki któremu ich klienci mogą
          z pomocą AI zobaczyć mebel na zdjęciu własnego pokoju. W sprawach dotyczących prywatności prosimy
          o kontakt: <Mail />.
        </p>
      </Section>

      <Section title="2. Jakie dane przetwarzamy">
        <p>W zależności od sposobu korzystania z Vistoom przetwarzamy:</p>
        <ul className="list-disc pl-5 flex flex-col gap-1">
          <li><Strong>Dane konta sprzedawcy</Strong> — adres e-mail, nazwę sklepu, identyfikatory logowania oraz (przy logowaniu przez Google) podstawowe dane profilu udostępniane przez Google.</li>
          <li><Strong>Dane katalogu sprzedawcy</Strong> — nazwy, opisy, wymiary i zdjęcia produktów, które sprzedawca dodaje lub importuje.</li>
          <li><Strong>Zdjęcia pokoi klientów</Strong> — gdy klient korzysta z funkcji „zobacz w swoim pokoju”, przetwarzamy zrobione lub przesłane przez niego zdjęcie, aby przygotować wizualizację (zob. pkt 4).</li>
          <li><Strong>Dane o korzystaniu z usługi</Strong> — liczbę wygenerowanych wizualizacji („punktów”) i czas ich wykonania, na potrzeby limitów i rozliczeń.</li>
          <li><Strong>Ochronę przed nadużyciami</Strong> — aby ograniczyć liczbę wizualizacji, o które może poprosić jedna osoba, liczymy zapytania z danego adresu IP. Adres przechowujemy wyłącznie w zakodowanej postaci, która zmienia się codziennie, i usuwamy w ciągu około trzech dni.</li>
          <li><Strong>Niezbędne pliki cookie / tokeny</Strong> — służą wyłącznie do utrzymania zalogowania sprzedawcy. Nie używamy reklamowych ani śledzących plików cookie.</li>
        </ul>
      </Section>

      <Section title="3. W jakim celu i na jakiej podstawie">
        <p>Dane wykorzystujemy, aby: świadczyć i utrzymywać usługę; przygotowywać wizualizacje; pilnować limitów i (w stosownych przypadkach) rozliczać sprzedawców; zabezpieczać usługę i zapobiegać nadużyciom oraz odpowiadać na zgłoszenia. Podstawą prawną jest wykonanie umowy, nasz prawnie uzasadniony interes polegający na prowadzeniu i zabezpieczaniu usługi oraz zgoda, jeśli jest wymagana.</p>
      </Section>

      <Section title="4. Zdjęcia pokoi i przetwarzanie przez AI">
        <p>
          Zdjęcia pokoi klientów służą wyłącznie do przygotowania zamówionej wizualizacji. W tym celu zdjęcie jest wysyłane
          do naszych dostawców AI — <Strong>OpenAI</Strong> (generowanie obrazu) oraz <Strong>Anthropic (Claude)</Strong> (pomiary
          i kontrola jakości) — i wraca jako przetworzony obraz.
        </p>
        <p>
          Aby wizualizacja nie przepadła, gdy telefon się zablokuje lub straci połączenie, gotowy obraz jest przez krótki czas
          przechowywany w prywatnym magazynie, do którego dostęp ma tylko nasz serwer. <Strong>Zwykle usuwamy go zaraz po
          dostarczeniu</Strong>, a obrazy, których nikt nie odebrał, są usuwane automatycznie, najpóźniej w ciągu około doby.
        </p>
        <p>
          Gdy telefon przekazuje obraz do komputera, obraz jest przechowywany w naszej bazie danych, dopóki komputer go nie odbierze.
          Można go otworzyć tylko za pomocą jednorazowego kodu z ekranu tego komputera, przez maksymalnie 15 minut, i jest <Strong>usuwany
          automatycznie, najpóźniej w ciągu około doby</Strong>. Nie używamy zdjęć pokoi do trenowania własnych modeli i nie
          sprzedajemy ich. Na zdjęciach pokoi nie powinno być osób, twarzy ani innych wrażliwych treści.
        </p>
      </Section>

      <Section title="5. Podmioty, którym powierzamy dane">
        <p>Przy świadczeniu usługi korzystamy z następujących dostawców:</p>
        <ul className="list-disc pl-5 flex flex-col gap-1">
          <li><Strong>Supabase</Strong> — logowanie, baza danych i przechowywanie plików.</li>
          <li><Strong>OpenAI</Strong> — generowanie obrazów (gpt-image): wizualizacji w pokoju i wariantów produktów.</li>
          <li><Strong>Anthropic</Strong> — Claude AI (pomiary pokoju, kontrola wyniku, odczytywanie danych produktów).</li>
          <li><Strong>Google</Strong> — wyłącznie logowanie przez Google (konta sprzedawców).</li>
          <li><Strong>Vercel</Strong> — hosting aplikacji i funkcje serwerowe.</li>
        </ul>
        <p>Niektórzy z tych dostawców mogą przetwarzać dane poza Polską / EOG. W takich przypadkach przekazywanie danych jest objęte odpowiednimi zabezpieczeniami, takimi jak standardowe klauzule umowne.</p>
      </Section>

      <Section title="6. Jak długo przechowujemy dane">
        <p>Dane konta i katalogu sprzedawcy przechowujemy tak długo, jak długo konto jest aktywne. Zdjęcia pokoi przekazywane między urządzeniami oraz gotowe wizualizacje czekające na odbiór są usuwane automatycznie (zob. pkt 4). Gdy sprzedawca usuwa konto, usuwamy jego konto, katalog i powiązane pliki.</p>
      </Section>

      <Section title="7. Twoje prawa">
        <p>Zgodnie z obowiązującymi przepisami (w tym RODO) możesz zażądać dostępu do swoich danych osobowych, ich sprostowania lub usunięcia, wnieść sprzeciw wobec przetwarzania lub zażądać jego ograniczenia, a także zażądać przeniesienia danych. Sprzedawcy mogą w każdej chwili usunąć konto i wszystkie powiązane dane w panelu: <span className="text-foreground">Konto → Usuwanie konta</span>. Aby skorzystać z tych praw, napisz na adres <Mail />. Masz też prawo wnieść skargę do właściwego organu ochrony danych.</p>
      </Section>

      <Section title="8. Bezpieczeństwo">
        <p>Dane chronimy za pomocą szyfrowania transmisji, kontroli dostępu i sprawdzonych dostawców infrastruktury. Żaden system nie jest całkowicie bezpieczny, ale dbamy o ochronę Twoich danych i poinformujemy Cię o istotnych incydentach, jeśli będzie to wymagane.</p>
      </Section>

      <Section title="9. Dzieci">
        <p>Vistoom jest przeznaczony dla firm i nie jest skierowany do dzieci. Nie zbieramy świadomie danych osobowych dzieci.</p>
      </Section>

      <Section title="10. Zmiany">
        <p>Możemy od czasu do czasu aktualizować tę politykę. Istotne zmiany zaznaczymy datą ostatniej aktualizacji podaną powyżej, a w razie potrzeby poinformujemy o nich sprzedawców.</p>
      </Section>

      <Section title="11. Kontakt">
        <p>Pytania dotyczące tej polityki lub Twoich danych: <Mail />, {COMPANY}, {STREET}.</p>
      </Section>
    </>
  );
}
