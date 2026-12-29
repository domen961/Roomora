/** Messages that reach us in English, from the login service or the page reader, in the page's language. */

import { lang, tr } from "@/lib/i18n";

const LOGIN: [RegExp, string][] = [
  [/invalid login credentials/i,                     "Nieprawidłowy adres e-mail lub hasło."],
  [/already (been )?registered|already exists/i,     "Konto z tym adresem e-mail już istnieje."],
  [/at least (\d+) characters/i,                     "Hasło musi mieć co najmniej $1 znaków."],
  [/different from the old password/i,               "Nowe hasło musi być inne niż poprzednie."],
  [/validate email|invalid format|email.* invalid/i, "Ten adres e-mail jest nieprawidłowy."],
  [/after (\d+) seconds?/i,                          "Spróbuj ponownie za $1 s."],
  [/rate limit|too many/i,                           "Za dużo prób w krótkim czasie. Spróbuj ponownie później."],
  [/weak|pwned|easy to guess/i,                      "To hasło jest zbyt łatwe do odgadnięcia. Wybierz inne."],
  [/failed to fetch|network/i,                       "Brak połączenia. Sprawdź internet i spróbuj ponownie."],
  [/session|expired|jwt/i,                           "Sesja wygasła. Zaloguj się ponownie."],
];

const CHECKS: [RegExp, string][] = [
  [/^The page gives different sizes: ([\s\S]*)$/,    "Strona podaje różne wymiary: $1"],
  [/^Sold in several sizes \(also ([\s\S]*)\)\. Check.*$/, "Sprzedawany w kilku rozmiarach (także $1). Sprawdź, czy rozmiar poniżej zgadza się ze zdjęciami."],
  [/^The page doesn't give the full length and width.*$/, "Strona nie podaje pełnej długości i szerokości. Uzupełnij je."],
  [/^The page doesn't give the height, so we used (\d+) cm.*$/, "Strona nie podaje wysokości, więc wpisaliśmy $1 cm, czyli typową wysokość stołu jadalnego."],
  [/^The page doesn't give the height\. .*$/,        "Strona nie podaje wysokości. Uzupełnij ją, jeśli ją znasz."],
  [/^Your website doesn't let our server open.*$/,   "Twoja strona nie pozwala naszemu serwerowi otworzyć tego produktu, więc dane pochodzą z przeglądarki klienta. Sprawdź, czy są poprawne."],
  [/^The shop page says this product is no longer sold\.$/, "Według strony sklepu ten produkt nie jest już sprzedawany."],
];

/** A login or account error. */
export function loginError(err: unknown, fallback = tr("Something went wrong. Please try again.", "Coś poszło nie tak. Spróbuj ponownie.")): string {
  const text = (err as { message?: string } | null)?.message;
  if (!text) return fallback;
  if (lang === "en") return text;
  const known = LOGIN.find(([pattern]) => pattern.test(text));
  return known ? known[1].replace("$1", text.match(known[0])?.[1] ?? "") : fallback;
}

/** What the shop should check about an imported product. Stored in English, see productReader.ts. */
export function checkText(text: string): string {
  if (lang === "en") return text;
  const known = CHECKS.find(([pattern]) => pattern.test(text));
  return known ? known[1].replace("$1", () => (text.match(known[0])?.[1] ?? "").replace(/ and /g, " i ")) : text;
}
