(function () {
  "use strict";

  const script  = document.currentScript;
  if (!script) return;
  const shopId  = script.dataset.shop;
  const origin  = new URL(script.src).origin;
  if (!shopId) { console.warn("[Vistoom] Missing data-shop attribute on embed script."); return; }

  // Shopper language: Polish if the shop's page or the browser is Polish, otherwise English.
  // Optional override: <script ... data-lang="pl"> or "en".
  function isPolish(l) { return (l || "").toLowerCase().indexOf("pl") === 0; }
  var LANG = (script.dataset.lang ? isPolish(script.dataset.lang)
    : isPolish(document.documentElement.lang) || isPolish(navigator.language)) ? "pl" : "en";
  var TXT = {
    en: { button: "Place this furniture in your room", poweredBy: "Powered by " },
    pl: { button: "Zobacz ten mebel w swoim pokoju",    poweredBy: "Obsługiwane przez " }
  }[LANG];

  // Magic wand icon (Lucide wand-2)
  const WAND_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex-shrink:0;vertical-align:middle;margin-top:-1px"><path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72Z"/><path d="m14 7 3 3"/><path d="M5 6v4"/><path d="M19 14v4"/><path d="M10 2v2"/><path d="M7 8H3"/><path d="M21 16h-4"/><path d="M11 3H9"/></svg>';

  // ── Inject overlay + button styles ─────────────────────────────────────────
  const style = document.createElement("style");
  style.textContent = [
    ".vistoom-overlay{position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,0.75);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;opacity:0;transition:opacity 0.2s ease}",
    ".vistoom-overlay.vistoom-visible{opacity:1}",
    ".vistoom-iframe{width:100%;max-width:920px;height:640px;max-height:94dvh;border:none;border-radius:16px;overflow:hidden;box-shadow:0 32px 80px rgba(0,0,0,0.6);background:#1c1c1c;transition:height 0.2s ease}",
    "@media(max-width:520px){.vistoom-overlay{padding:0;align-items:stretch;justify-content:stretch}.vistoom-iframe{max-width:100%;width:100%;height:100%;max-height:none;border-radius:0;transition:none}}",
    "[data-vistoom-product]{display:inline-flex!important;align-items:center!important;gap:8px!important;justify-content:center!important;background:linear-gradient(135deg,#F59E0B 0%,#F97316 100%)!important;color:#1a1a1a!important;border:none!important;border-radius:8px!important;padding:11px 22px!important;font-size:14px!important;font-weight:600!important;cursor:pointer!important;box-shadow:0 2px 12px rgba(245,158,11,0.40)!important;transition:transform 0.15s ease,box-shadow 0.15s ease!important;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif!important;letter-spacing:0.2px!important;text-decoration:none!important;line-height:1!important;white-space:nowrap!important;vertical-align:middle!important;outline:none!important}",
    "[data-vistoom-product]:hover{background:linear-gradient(135deg,#FBBF24 0%,#FB923C 100%)!important;box-shadow:0 4px 20px rgba(245,158,11,0.55)!important;transform:translateY(-1px)!important}",
    "[data-vistoom-product]:active{transform:translateY(0)!important;box-shadow:0 2px 8px rgba(245,158,11,0.30)!important}",
    "[data-vistoom-product]:focus-visible{box-shadow:0 0 0 3px rgba(245,158,11,0.50)!important}",
    ".vistoom-auto{display:block;clear:both;flex-basis:100%;grid-column:1/-1;width:100%;max-width:420px;margin:12px 0}",
    ".vistoom-auto [data-vistoom-product]{width:100%!important;white-space:normal!important;line-height:1.25!important}",
    ".vistoom-powered{display:flex;align-items:center;justify-content:center;gap:4px;margin-top:5px;font-size:10px;color:#888;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;text-decoration:none;user-select:none;transition:opacity 0.15s ease}",
    ".vistoom-powered:hover{opacity:0.7}"
  ].join("\n");
  document.head.appendChild(style);

  var isMobileDevice =
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  // ── Reading this product page (buttons without a product ID) ───────────────

  function bareHost(host) { return host.replace(/^www\./, ""); }

  // The address that identifies the product: the page's own canonical link, if it looks right.
  function pageUrl() {
    var link = document.querySelector('link[rel="canonical"]');
    try {
      var canonical = new URL(link.href);
      if (bareHost(canonical.host) === bareHost(location.host) && canonical.pathname !== "/") return canonical.href;
    } catch (e) { /* no canonical link */ }
    return location.href;
  }

  // A copy of the page with only what describes the product. Menus, forms, scripts and e-mail
  // addresses stay here, because they can contain the visitor's own details.
  function pageCopy() {
    var doc = new DOMParser().parseFromString(document.documentElement.outerHTML, "text/html");
    var sizes = [];
    if (!/\d\s*(cm|mm)\b/i.test(document.body.innerText)) {
      // Some shops only have the sizes inside scripts.
      doc.querySelectorAll("script:not([src])").forEach(function (s) {
        (s.textContent.match(/.{0,150}\d\s*(?:cm|mm)\b.{0,80}/gi) || []).slice(0, 10).forEach(function (m) { sizes.push(m); });
      });
    }
    doc.querySelectorAll(
      'script:not([type="application/ld+json"]),style,svg,noscript,iframe,template,nav,footer,input,textarea,' +
      "[data-vistoom-product],.vistoom-powered,.vistoom-overlay"
    ).forEach(function (el) { el.remove(); });
    doc.querySelectorAll("header").forEach(function (el) { if (!el.querySelector("h1")) el.remove(); });
    if (sizes.length) {
      var p = doc.createElement("p");
      p.textContent = sizes.slice(0, 10).join(" | ");
      doc.body.appendChild(p);
    }
    return doc.documentElement.outerHTML
      .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "")
      .slice(0, 1500000);
  }

  // Product photos as data URLs, for shops that don't let our server download them.
  function readPhotos(urls) {
    return Promise.all(urls.slice(0, 4).map(function (url) {
      return fetch(url)
        .then(function (r) { if (!r.ok) throw new Error("photo " + r.status); return r.blob(); })
        .then(createImageBitmap)
        .then(function (img) {
          var scale = Math.min(1, 1400 / Math.max(img.width, img.height));
          var canvas = document.createElement("canvas");
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          var ctx = canvas.getContext("2d");
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL("image/jpeg", 0.88);
        })
        .catch(function () { return null; });
    })).then(function (photos) { return photos.filter(Boolean); });
  }

  // ── Open overlay ───────────────────────────────────────────────────────────
  function openProduct(productId) {
    var auto = !productId || productId === "auto";
    var url = auto
      ? origin + "/try/" + shopId + "/auto?lang=" + LANG + "&page=" + encodeURIComponent(pageUrl()) + (isMobileDevice ? "&open=1" : "")
      : origin + "/try/" + shopId + "/" + encodeURIComponent(productId) + "?lang=" + LANG;

    // On mobile: navigate directly — no iframe, no browser-chrome gaps, truly full-screen.
    // (Without a product ID, the frame first gets the product ready and then does the same.)
    if (isMobileDevice && !auto) {
      window.location.href = url;
      return;
    }

    // Desktop: overlay + iframe
    const overlay = document.createElement("div");
    overlay.className = "vistoom-overlay";

    const iframe = document.createElement("iframe");
    iframe.className = "vistoom-iframe";
    iframe.src = url;
    iframe.allow = "camera; microphone; screen-wake-lock";
    iframe.title = "See in your room — powered by Vistoom";

    overlay.appendChild(iframe);
    document.body.appendChild(overlay);

    requestAnimationFrame(function () {
      requestAnimationFrame(function () { overlay.classList.add("vistoom-visible"); });
    });

    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) closeOverlay(overlay);
    });

    function onKey(e) {
      if (e.key === "Escape") { closeOverlay(overlay); document.removeEventListener("keydown", onKey); }
    }
    document.addEventListener("keydown", onKey);

    function onMessage(e) {
      if (e.source !== iframe.contentWindow || e.origin !== origin) return;
      var type = e.data && e.data.type;
      if (auto && type === "vistoom:need-page") {
        iframe.contentWindow.postMessage({ type: "vistoom:page", html: pageCopy() }, origin);
        return;
      }
      if (auto && type === "vistoom:need-photos" && Array.isArray(e.data.urls)) {
        readPhotos(e.data.urls).then(function (photos) {
          if (iframe.contentWindow) iframe.contentWindow.postMessage({ type: "vistoom:photos", photos: photos }, origin);
        });
        return;
      }
      if (auto && type === "vistoom:open") {
        // Coming back from the product with the browser's back button must not show the overlay.
        window.addEventListener("pagehide", function () { overlay.remove(); }, { once: true });
        window.location.href = origin + "/try/" + shopId + "/" + encodeURIComponent(e.data.productId) + "?lang=" + LANG;
        return;
      }
      if (e.data === "vistoom:close") { closeOverlay(overlay); window.removeEventListener("message", onMessage); return; }
      if (type === "vistoom:resize" && !isMobileDevice) {
        var maxH = Math.round(window.innerHeight * 0.92);
        iframe.style.height = Math.min(e.data.height, maxH) + "px";
      }
    }
    window.addEventListener("message", onMessage);
  }

  function closeOverlay(overlay) {
    overlay.classList.remove("vistoom-visible");
    setTimeout(function () { overlay.remove(); }, 200);
  }

  // ── Wire up all tagged elements ─────────────────────────────────────────────
  function wireElements() {
    // Buttons from before the app was renamed keep working.
    document.querySelectorAll("[data-furora-product]:not([data-vistoom-product])").forEach(function (el) {
      el.dataset.vistoomProduct = el.dataset.furoraProduct;
    });
    document.querySelectorAll("[data-vistoom-product]").forEach(function (el) {
      if (el.dataset.vistoomWired) return;
      el.dataset.vistoomWired = "1";

      // Clean button: wand icon + action text only
      el.innerHTML = WAND_SVG + '<span style="color:#1a1a1a;font-weight:600">' + TXT.button + '</span>';

      el.addEventListener("click", function (e) {
        e.preventDefault();
        openProduct(el.dataset.vistoomProduct);
      });

      // "Powered by vistoom" caption — links to Vistoom landing page
      if (!el.nextElementSibling || !el.nextElementSibling.classList.contains("vistoom-powered")) {
        var a = document.createElement("a");
        a.className = "vistoom-powered";
        a.href = origin;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.appendChild(document.createTextNode(TXT.poweredBy));
        var img = document.createElement("img");
        img.src = origin + "/logo.svg";
        img.height = 13;
        img.alt = "vistoom";
        img.style.cssText = "display:inline-block;vertical-align:middle;margin-top:-1px;pointer-events:none";
        a.appendChild(img);
        el.insertAdjacentElement("afterend", a);
      }
    });
  }

  // ── Placing the button by itself ───────────────────────────────────────────
  // The shop only pastes the script. On product pages we add the button under "Add to cart".
  // A button the shop placed itself always wins; <script ... data-button="manual"> turns this off.

  var CART_BUTTONS = [
    ".single_add_to_cart_button",                                     // WooCommerce
    '[data-button-action="add-to-cart"]',                             // PrestaShop
    "#product-addtocart-button",                                      // Magento
    "#projector_button_basket",                                       // IdoSell
    'form[action*="/cart/add"] [type="submit"], form[action*="/cart/add"] [name="add"]' // Shopify
  ].join(",");
  var CART_TEXT = /^\W*(dodaj do (koszyka|torby)|do koszyka|wrzuć do koszyka|kup teraz|add to (cart|basket|bag)|buy now)(?![a-ząćęłńóśźż])/i;

  // The first of these words in the name decides: "Lampa stołowa" is a lamp, "Pokrowiec na sofę" a cover.
  var FURNITURE = /(^|[^a-ząćęłńóśźż])(st[oó]ł(y|u)?(?![a-ząćęłńóśźż])|stoli[kc]|stołe?k|biurk|ław[aęyk]|konsol|sof[aęy]|kanap|narożnik|wersalk|fotel|krzes|hoker|taboret|puf|szezlong|łóżk|szaf|komod|regał|witryn|kredens|toaletk|półk|table|desk|sofa|couch|chair|stool|bench|bed(?![a-z])|wardrobe|cabinet|sideboard|dresser|bookcase|shel[fv])/i;
  var NOT_FURNITURE = /(^|[^a-ząćęłńóśźż])(lamp|żyrandol|kinkiet|plafon|żarów|dywan|chodnik|poduszk|poszewk|pościel|kołdr|prześcierad|materac|koc(?![a-ząćęłńóśźż])|narzut|zasłon|firan|pokrowi|obrus|podkładk|lustr|zegar|obraz|plakat|wazon|świec|doniczk|talerz|kubek|kubk|próbk|wzornik|karta podarunkowa|voucher|impregnat|chandelier|rug(?![a-z])|carpet|cushion|pillow|duvet|bedding|mattress|curtain|blanket|mirror|clock|poster|vase|candle|swatch|sample|gift card)/i;

  function notFurniture(name) {
    var not = name.search(NOT_FURNITURE), is = name.search(FURNITURE);
    return not >= 0 && (is < 0 || not < is);
  }

  // Products the page is about. Products listed on category pages are inside an ItemList, or
  // there are several of them.
  function structuredProducts() {
    var found = 0;
    function walk(node) {
      if (Array.isArray(node)) { node.forEach(walk); return; }
      if (!node || typeof node !== "object") return;
      var types = [].concat(node["@type"]).join(" ");
      if (/(^|[ /])Product(Group)?( |$)/.test(types)) { found++; return; }
      walk(node["@graph"]);
      walk(node.mainEntity);
    }
    document.querySelectorAll('script[type="application/ld+json"]').forEach(function (s) {
      try { walk(JSON.parse(s.textContent)); } catch (e) { /* broken data is common */ }
    });
    return found;
  }

  function isProductPage() {
    if (location.pathname === "/") return false;
    var og = document.querySelector('meta[property="og:type"]');
    if (og && /product(?!\.group)/i.test(og.content)) return true;
    if (document.body.matches(".single-product, .catalog-product-view, #product, .template-product")) return true;
    if (structuredProducts() === 1) return true;
    var items = document.querySelectorAll('[itemtype*="schema.org/Product"]:not([itemprop])');
    return items.length === 1 && !!items[0].querySelector("h1");
  }

  function isShown(el) {
    if (!el.getClientRects().length || getComputedStyle(el).visibility === "hidden") return false;
    // Bars that stick to the screen repeat the real cart button.
    for (var p = el; p && p !== document.body; p = p.parentElement) {
      if (getComputedStyle(p).position === "fixed") return false;
    }
    return true;
  }

  function after(a, b) { return !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); }

  function findCartButton(title) {
    function first(list) {
      var shown = list.filter(isShown);
      return shown.filter(function (el) { return after(title, el); })[0] || null;
    }
    return first([].slice.call(document.querySelectorAll(CART_BUTTONS))) ||
      first([].slice.call(document.querySelectorAll('button,a,input[type="submit"],[role="button"]')).filter(function (el) {
        return CART_TEXT.test((el.value || el.textContent || el.getAttribute("aria-label") || "").replace(/\s+/g, " "));
      }));
  }

  // The spot under the whole row that holds the cart button, so nothing in that row is squeezed.
  function rowOf(el, title) {
    var row = el;
    while (row.parentElement && row.parentElement !== document.body && !row.parentElement.contains(title)) {
      var box = getComputedStyle(row.parentElement);
      var sideBySide = (/flex/.test(box.display) && !/column/.test(box.flexDirection)) || /grid|table/.test(box.display) ||
        /inline/.test(getComputedStyle(row).display) || getComputedStyle(row).cssFloat !== "none";
      if (!sideBySide) break;
      row = row.parentElement;
    }
    return row;
  }

  var placed = null, placedFor = "", placings = 0;

  function placeButton() {
    if (script.dataset.button === "manual") return;
    if (placed && placedFor !== location.pathname) { placed.remove(); placed = null; placings = 0; }   // shops that change pages without loading
    if (placed && placed.isConnected) return;
    if (placings >= 20) return;   // a page that keeps removing it doesn't want it
    if (document.querySelector("[data-vistoom-product],[data-furora-product]")) return;
    var title = [].slice.call(document.querySelectorAll("h1")).filter(isShown)[0];
    if (!title || !isProductPage() || notFurniture(title.textContent)) return;

    var cart = findCartButton(title);
    var spot = cart ? rowOf(cart, title) : title;   // sold out or price on request: under the name
    placed = document.createElement("div");
    placed.className = "vistoom-auto";
    var button = document.createElement("button");
    button.type = "button";
    button.setAttribute("data-vistoom-product", "");
    placed.appendChild(button);
    placed.style.order = getComputedStyle(spot).order;   // some shops arrange the page with CSS
    spot.insertAdjacentElement("afterend", placed);
    placedFor = location.pathname;
    placings++;
  }

  // Wire on DOM ready + observe future elements (e.g. SPAs). The script usually sits in <head>,
  // where there is no body to observe yet.
  function start() {
    placeButton();
    wireElements();
    // Many shops build parts of the page late, so look again when it has settled.
    var timer = null;
    new MutationObserver(function () {
      wireElements();
      clearTimeout(timer);
      timer = setTimeout(function () { placeButton(); wireElements(); }, 300);
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
