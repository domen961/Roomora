import { tr } from "@/lib/i18n";
/** Where the Vistoom line goes in each shop system. Menu names were checked in December 2026. */

export interface InstallGuide {
  id:     string;
  name:   string;
  steps:  string[];
  note?:  string;
}

export const INSTALL_GUIDES: InstallGuide[] = [
  {
    id: "woocommerce", name: "WooCommerce (WordPress)",
    steps: [
      tr("In WordPress, open Plugins → Add New and install the free plugin WPCode.", "W WordPressie otwórz Wtyczki → Dodaj nową i zainstaluj darmową wtyczkę WPCode."),
      tr("Open Code Snippets → Header & Footer.", "Otwórz Code Snippets → Header & Footer."),
      tr("Paste your line into the Header box and save.", "Wklej swoją linijkę w pole Header i zapisz."),
    ],
    note: tr("Already have a plugin or theme setting for header code? Use that one instead.", "Masz już wtyczkę lub ustawienie motywu na kod w nagłówku? Możesz użyć właśnie tego."),
  },
  {
    id: "shoper", name: "Shoper",
    steps: [
      tr("Open Aplikacje i integracje → Własne integracje.", "Otwórz Aplikacje i integracje → Własne integracje."),
      tr("Paste your line into Nagłówek strony, below anything that is already there.", "Wklej swoją linijkę w pole Nagłówek strony, pod tym, co już tam jest."),
      tr("Click Zapisz.", "Kliknij Zapisz."),
    ],
    note: tr("In older panels the menu is called Dodatki i integracje → Integracje własne.", "W starszym panelu menu nazywa się Dodatki i integracje → Integracje własne."),
  },
  {
    id: "idosell", name: "IdoSell",
    steps: [
      tr("Open the HTML and JavaScript add-ons (Dodatki HTML i JavaScript) of your shop.", "Otwórz w panelu Dodatki HTML i JavaScript (w ustawieniach wyglądu sklepu)."),
      tr("Add a campaign, name it Vistoom, set it to active and choose your shop's domain.", "Dodaj kampanię, nazwij ją Vistoom, ustaw jako aktywną i wybierz domenę sklepu."),
      tr("In the campaign, add a new add-on, paste your line and save.", "W tej kampanii dodaj nowy dodatek, wklej swoją linijkę i zapisz."),
    ],
    note: tr("If the button doesn't appear, change where the add-on is displayed to the end of the body section.", "Jeśli przycisk się nie pojawia, zmień miejsce wyświetlania dodatku na koniec sekcji body."),
  },
  {
    id: "shopify", name: "Shopify",
    steps: [
      tr("Open Online Store and choose Edit code for your current theme.", "Otwórz Sklep online i przy obecnym motywie wybierz Edytuj kod."),
      tr("In the layout folder, open theme.liquid.", "W folderze layout otwórz plik theme.liquid."),
      tr("Paste your line just above </head> and save.", "Wklej swoją linijkę tuż nad </head> i zapisz."),
    ],
    note: tr("If you change your theme later, paste the line into the new one too.", "Jeśli później zmienisz motyw, wklej linijkę także do nowego."),
  },
  {
    id: "prestashop", name: "PrestaShop",
    steps: [
      tr("This one needs access to your shop's files, so you may want to ask the person who looks after them.", "Tutaj potrzebny jest dostęp do plików sklepu, więc najlepiej poprosić osobę, która się nimi zajmuje."),
      tr("In your theme's folder, open templates/_partials/head.tpl.", "W folderze motywu otwórz plik templates/_partials/head.tpl."),
      tr("Paste your line at the very end of the file and save.", "Wklej swoją linijkę na samym końcu pliku i zapisz."),
      tr("In the back office, open Advanced Parameters → Performance and clear the cache.", "W panelu otwórz Zaawansowane → Wydajność i wyczyść pamięć podręczną."),
    ],
    note: tr("Theme updates can overwrite this file. In a child theme, the line stays.", "Aktualizacja motywu może nadpisać ten plik. W motywie potomnym linijka zostanie."),
  },
  {
    id: "magento", name: "Magento",
    steps: [
      tr("Open Content → Design → Configuration and click Edit next to your store.", "Otwórz Content → Design → Configuration i kliknij Edit przy swoim sklepie."),
      tr("Open HTML Head and paste your line into Scripts and Style Sheets, below anything that is already there.", "Otwórz HTML Head i wklej swoją linijkę w pole Scripts and Style Sheets, pod tym, co już tam jest."),
      tr("Save the configuration, then clear the cache in System → Cache Management.", "Zapisz, a potem wyczyść pamięć podręczną w System → Cache Management."),
    ],
  },
  {
    id: "other", name: tr("Another system", "Inny system"),
    steps: [
      tr("Look in your shop's settings for a field called header code, custom code or scripts.", "Poszukaj w ustawieniach sklepu pola na kod w nagłówku, własny kod lub skrypty."),
      tr("Paste your line there and save. It has to be on every page, before </head>.", "Wklej tam swoją linijkę i zapisz. Musi być na każdej stronie, przed </head>."),
      tr("Can't find it? Send the message below to the person who looks after your website.", "Nie możesz znaleźć takiego pola? Wyślij wiadomość poniżej osobie, która zajmuje się Twoją stroną."),
    ],
  },
];
