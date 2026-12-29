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
      "In WordPress, open Plugins → Add New and install the free plugin WPCode.",
      "Open Code Snippets → Header & Footer.",
      "Paste your line into the Header box and save.",
    ],
    note: "Already have a plugin or theme setting for header code? Use that one instead.",
  },
  {
    id: "shoper", name: "Shoper",
    steps: [
      "Open Aplikacje i integracje → Własne integracje.",
      "Paste your line into Nagłówek strony, below anything that is already there.",
      "Click Zapisz.",
    ],
    note: "In older panels the menu is called Dodatki i integracje → Integracje własne.",
  },
  {
    id: "idosell", name: "IdoSell",
    steps: [
      "Open the HTML and JavaScript add-ons (Dodatki HTML i JavaScript) of your shop.",
      "Add a campaign, name it Vistoom, set it to active and choose your shop's domain.",
      "In the campaign, add a new add-on, paste your line and save.",
    ],
    note: "If the button doesn't appear, change where the add-on is displayed to the end of the body section.",
  },
  {
    id: "shopify", name: "Shopify",
    steps: [
      "Open Online Store and choose Edit code for your current theme.",
      "In the layout folder, open theme.liquid.",
      "Paste your line just above </head> and save.",
    ],
    note: "If you change your theme later, paste the line into the new one too.",
  },
  {
    id: "prestashop", name: "PrestaShop",
    steps: [
      "This one needs access to your shop's files, so you may want to ask the person who looks after them.",
      "In your theme's folder, open templates/_partials/head.tpl.",
      "Paste your line at the very end of the file and save.",
      "In the back office, open Advanced Parameters → Performance and clear the cache.",
    ],
    note: "Theme updates can overwrite this file. In a child theme, the line stays.",
  },
  {
    id: "magento", name: "Magento",
    steps: [
      "Open Content → Design → Configuration and click Edit next to your store.",
      "Open HTML Head and paste your line into Scripts and Style Sheets, below anything that is already there.",
      "Save the configuration, then clear the cache in System → Cache Management.",
    ],
  },
  {
    id: "other", name: "Another system",
    steps: [
      "Look in your shop's settings for a field called header code, custom code or scripts.",
      "Paste your line there and save. It has to be on every page, before </head>.",
      "Can't find it? Send the message below to the person who looks after your website.",
    ],
  },
];
