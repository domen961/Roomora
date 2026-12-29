// Texts in English and Polish. Shoppers' texts are in the two lists below and used with t("key").
// Texts for shops (home page, login, dashboard) stand next to each other where they are used:
// tr("Save", "Zapisz").
//
// The language is chosen once, when the page loads: ?lang= in the address (the shop button passes
// on the language of the shop's page), then the visitor's own choice, then the browser's language.

export type Lang = "en" | "pl";

const CHOICE = "vistoom-lang";
const isLang = (l: unknown): l is Lang => l === "en" || l === "pl";

export function detectLang(): Lang {
  if (typeof window === "undefined") return "en";
  const asked = new URLSearchParams(window.location.search).get("lang");
  if (isLang(asked)) return asked;
  try {
    const chosen = localStorage.getItem(CHOICE);
    if (isLang(chosen)) return chosen;
  } catch { /* storage can be blocked */ }
  return (navigator.language || "").toLowerCase().startsWith("pl") ? "pl" : "en";
}

/** Remembers the choice and loads the page again in that language. */
export function chooseLang(next: Lang) {
  try { localStorage.setItem(CHOICE, next); } catch { /* then it lasts for this page only */ }
  const url = new URL(window.location.href);
  url.searchParams.delete("lang");
  try { if (localStorage.getItem(CHOICE) !== next) url.searchParams.set("lang", next); } catch { url.searchParams.set("lang", next); }
  if (url.href === window.location.href) window.location.reload();
  else window.location.replace(url.href);
}

const en = {
  // Capture screen
  photographRoom:     "Photograph your room",
  pointHint:          "Point where you'd like the furniture. Any existing piece of the same type is replaced automatically — no need to clear the room first.",
  naturalLight:       "Natural lighting gives the best results",
  chooseGallery:      "Choose from gallery",
  takePhoto:          "Take photo",
  // Desktop QR / upload
  usePhoneScan:       "Use your phone — just scan the code below",
  scanToOpen:         "Scan to open camera on phone",
  photoReceived:      "Photo received — processing…",
  scanWithPhone:      "Scan with your phone",
  opensCamera:        "Opens the camera directly on your device",
  orUpload:           "or upload from this device",
  uploadRoomPhoto:    "Upload a room photo",
  jpgPng:             "JPG or PNG — natural lighting works best",
  // Processing
  placingProduct:     "Placing the product in your room…",
  usually2030:        "Usually 20–30 seconds",
  sendingPhoto:       "Sending photo…",
  uploadingServer:    "Uploading to server",
  cameraDenied:       "The camera is blocked. Allow it in your browser's settings, or choose a photo from the gallery.",
  cameraFailed:       "The camera can't be started. Please choose a photo from the gallery.",
  roomWithFurniture:  "Your room with the furniture",
  // Errors
  somethingWrong:     "Something went wrong",
  tryAgain:           "Try again",
  back:               "Back",
  storeQuotaExhausted:"This store has used all its Gen Points for this period.",
  tooManyPictures:    "That's a lot of pictures in a short time. Please try again later.",
  notNow:             "We can't make a picture right now. Please try again in a while.",
  photoUnreadable:    "This photo can't be opened. Please choose another one or take a new one.",
  oops:               "Oops",
  close:              "Close",
  preparingProduct:   "Getting this product ready…",
  preparingHint:      "You're the first to try it here, so this takes about 15 seconds.",
  productUnavailable: "This product isn't available for room photos yet.",
  connectionLost:     "The connection was interrupted. Your photo is still here — please try again.",
  newPhoto:           "Take a new photo",
  notRoomTitle:       "This doesn't look like a room",
  notRoom:            "Please take a photo of the room where the furniture should stand, with part of the floor visible.",
  noFloorTitle:       "We can't see enough of the room",
  noFloor:            "Step back a little, so the floor where the furniture should stand is in the photo.",
  tooBigTitle:        "It may be too big for this space",
  tooBig:             "At its real size ({size}) this table doesn't seem to fit in the free space in your photo. Try another part of the room, or see it here anyway.",
  showAnyway:         "Show it anyway",
  // Result
  resultLabel:        "Result",
  inYourRoom:         "in your room",           // used as `${productName} ${inYourRoom}`
  heresRoom:          "Here's your room ✨",
  retry:              "Retry",
  download:           "Download",
  share:              "Share",
  tryAnother:         "Try another",
  regenerate:         "Regenerate",
  regenAgain:         "Result looks unrealistic? Try again with a new generation.",
  fix:                "Fix",
  fixing:             "Refining…",
  straighten:         "Straighten",
  fixFloor:           "Fix floor",
  makeHd:             "HD quality",
  generatingHd:       "Generating HD…",
  hdReady:            "HD version ready — download it below.",
  again:              "Again",
  moreOptions:        "More options",
  fixHint:            "Not quite right? Straighten the furniture or fix the floor.",
  poweredBy:          "Powered by",             // `${poweredBy} Vistoom & Gemini AI`
};

type Keys = keyof typeof en;

const pl: Record<Keys, string> = {
  photographRoom:     "Sfotografuj swój pokój",
  pointHint:          "Skieruj aparat na miejsce, w którym ma stanąć mebel. Stary mebel tego samego typu zniknie ze zdjęcia, więc nie musisz nic przestawiać.",
  naturalLight:       "Naturalne światło daje najlepszy efekt",
  chooseGallery:      "Wybierz z galerii",
  takePhoto:          "Zrób zdjęcie",
  usePhoneScan:       "Użyj telefonu — zeskanuj kod poniżej",
  scanToOpen:         "Zeskanuj, aby otworzyć aparat w telefonie",
  photoReceived:      "Zdjęcie odebrane — przetwarzanie…",
  scanWithPhone:      "Zeskanuj telefonem",
  opensCamera:        "Otwiera aparat bezpośrednio na Twoim urządzeniu",
  orUpload:           "lub prześlij z tego urządzenia",
  uploadRoomPhoto:    "Prześlij zdjęcie pokoju",
  jpgPng:             "JPG lub PNG — najlepiej przy naturalnym świetle",
  placingProduct:     "Umieszczam mebel w Twoim pokoju…",
  usually2030:        "Zwykle 20–30 sekund",
  sendingPhoto:       "Wysyłam zdjęcie…",
  uploadingServer:    "Przesyłanie na serwer",
  cameraDenied:       "Aparat jest zablokowany. Zezwól na niego w ustawieniach przeglądarki albo wybierz zdjęcie z galerii.",
  cameraFailed:       "Nie można uruchomić aparatu. Wybierz zdjęcie z galerii.",
  roomWithFurniture:  "Twój pokój z meblem",
  somethingWrong:     "Coś poszło nie tak",
  tryAgain:           "Spróbuj ponownie",
  back:               "Wstecz",
  storeQuotaExhausted:"Ten sklep wykorzystał wszystkie punkty generowania w tym okresie.",
  tooManyPictures:    "To już dużo zdjęć w krótkim czasie. Spróbuj ponownie później.",
  notNow:             "Teraz nie możemy przygotować zdjęcia. Spróbuj ponownie za jakiś czas.",
  photoUnreadable:    "Nie można otworzyć tego zdjęcia. Wybierz inne albo zrób nowe.",
  oops:               "Ups",
  close:              "Zamknij",
  preparingProduct:   "Przygotowuję ten produkt…",
  preparingHint:      "Nikt go tu jeszcze nie przymierzał, więc potrwa to około 15 sekund.",
  productUnavailable: "Tego produktu nie można jeszcze zobaczyć w pokoju.",
  connectionLost:     "Połączenie zostało przerwane. Twoje zdjęcie nadal tu jest — spróbuj ponownie.",
  newPhoto:           "Zrób nowe zdjęcie",
  notRoomTitle:       "To nie wygląda na zdjęcie pokoju",
  notRoom:            "Zrób zdjęcie pomieszczenia, w którym ma stanąć mebel, tak aby było widać część podłogi.",
  noFloorTitle:       "Widać za mało pomieszczenia",
  noFloor:            "Cofnij się trochę, tak aby na zdjęciu było widać podłogę w miejscu, w którym ma stanąć mebel.",
  tooBigTitle:        "Może się tu nie zmieścić",
  tooBig:             "W rzeczywistym rozmiarze ({size}) ten stół raczej nie zmieści się w wolnym miejscu na zdjęciu. Spróbuj w innej części pokoju albo zobacz go tutaj mimo to.",
  showAnyway:         "Pokaż mimo to",
  resultLabel:        "Wynik",
  inYourRoom:         "w Twoim pokoju",
  heresRoom:          "Oto Twój pokój ✨",
  retry:              "Od nowa",
  download:           "Pobierz",
  share:              "Udostępnij",
  tryAnother:         "Inne zdjęcie",
  regenerate:         "Generuj ponownie",
  regenAgain:         "Wynik wygląda nierealistycznie? Spróbuj wygenerować ponownie.",
  fix:                "Popraw",
  fixing:             "Poprawiam…",
  straighten:         "Wyprostuj",
  fixFloor:           "Popraw podłogę",
  makeHd:             "Jakość HD",
  generatingHd:       "Generuję HD…",
  hdReady:            "Wersja HD gotowa — pobierz ją poniżej.",
  again:              "Jeszcze raz",
  moreOptions:        "Więcej opcji",
  fixHint:            "Nie do końca tak? Wyprostuj mebel lub popraw podłogę.",
  poweredBy:          "Obsługiwane przez",
};

export const lang = detectLang();
const table = lang === "pl" ? pl : en;

if (typeof document !== "undefined") {
  document.documentElement.lang = lang;
  if (lang === "pl") {
    document.title = "Vistoom — Zobacz mebel w swoim pokoju";
    document.querySelector('meta[name="description"]')?.setAttribute("content",
      "Klienci widzą Twoje meble w swoim pokoju jeszcze przed zakupem. Wklejasz jedną linijkę kodu, a produkty dodają się same. Działa z Shoperem, IdoSell, WooCommerce i innymi.");
  }
}

/** The text in the page's language. */
export const tr = (english: string, polish: string): string => (lang === "pl" ? polish : english);

/** Translate a key into the shopper's detected language. */
export function t(key: Keys): string {
  return table[key] ?? en[key] ?? key;
}
