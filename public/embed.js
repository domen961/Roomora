(function () {
  "use strict";

  const script  = document.currentScript;
  if (!script) return;
  const shopId  = script.dataset.shop;
  const origin  = new URL(script.src).origin;
  if (!shopId) { console.warn("[Vistoom] Missing data-shop attribute on embed script."); return; }

  // Shopper language — Polish browsers get Polish, everyone else English (matches the app).
  // Optional override: <script ... data-lang="pl"> or "en".
  var LANG = (script.dataset.lang || navigator.language || "").toLowerCase().indexOf("pl") === 0 ? "pl" : "en";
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
      ? origin + "/try/" + shopId + "/auto?page=" + encodeURIComponent(pageUrl()) + (isMobileDevice ? "&open=1" : "")
      : origin + "/try/" + shopId + "/" + encodeURIComponent(productId);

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
        window.location.href = origin + "/try/" + shopId + "/" + encodeURIComponent(e.data.productId);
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

  // Wire on DOM ready + observe future elements (e.g. SPAs). The script usually sits in <head>,
  // where there is no body to observe yet.
  function start() {
    wireElements();
    new MutationObserver(wireElements).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
