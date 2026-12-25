/* WF PUNDIT — ANONYMOUS DAILY BROWSER ANALYTICS */
(() => {
  "use strict";

  const VISITOR_ID_KEY = "wf_pundit_anonymous_browser_id";
  const LEGACY_DAILY_ID_KEY = "wf_pundit_daily_country_analytics_id";
  const SESSION_ID_KEY = "wf_pundit_analytics_session_id";
  const UUID_PATTERN = /^[a-f0-9-]{36}$/i;

  function createVisitorId() {
    try {
      if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;
      const hex = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
      return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" +
        hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
    } catch {
      return "";
    }
  }

  function getOrCreateVisitorId(storage) {
    try {
      const saved = storage.getItem(VISITOR_ID_KEY) || "";
      if (UUID_PATTERN.test(saved)) return saved;

      // Reuse the previous daily identifier when upgrading, so returning
      // browsers do not receive a new identity just because this script changed.
      const legacy = storage.getItem(LEGACY_DAILY_ID_KEY) || "";
      const legacyId = legacy.split("|")[1] || "";
      const id = UUID_PATTERN.test(legacyId) ? legacyId : createVisitorId();
      if (!id) return "";
      storage.setItem(VISITOR_ID_KEY, id);
      return id;
    } catch {
      return "";
    }
  }

  function browserVisitorId() {
    // Prefer a persistent browser identifier. If local storage is blocked,
    // session storage is a limited fallback; if both are blocked, skip counting
    // rather than creating a different ID on every page load.
    try {
      const id = getOrCreateVisitorId(window.localStorage);
      if (id) return id;
    } catch {}

    try {
      return getOrCreateVisitorId(window.sessionStorage);
    } catch {
      return "";
    }
  }

  function analyticsSessionId() {
    try {
      const storage = window.sessionStorage;
      const saved = storage.getItem(SESSION_ID_KEY) || "";
      if (UUID_PATTERN.test(saved)) return saved;
      const id = createVisitorId();
      if (id) storage.setItem(SESSION_ID_KEY, id);
      return id;
    } catch { return ""; }
  }

  function trafficSource() {
    try {
      const params = new URLSearchParams(window.location.search);
      const tagged = (params.get("utm_source") || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
      if (tagged) return tagged;
      const host = document.referrer ? new URL(document.referrer).hostname.toLowerCase().replace(/^www\./, "") : "";
      if (!host || host === location.hostname) return "direct";
      if (/threads\.net$/.test(host)) return "threads";
      if (/facebook\.com$|fb\.com$/.test(host)) return "facebook";
      if (/instagram\.com$/.test(host)) return "instagram";
      if (/t\.co$|twitter\.com$|x\.com$/.test(host)) return "x";
      if (/whatsapp\.com$|wa\.me$/.test(host)) return "whatsapp";
      if (/t\.me$|telegram\.org$/.test(host)) return "telegram";
      if (/google\./.test(host)) return "google";
      if (/bing\.com$/.test(host)) return "bing";
      if (/duckduckgo\.com$/.test(host)) return "duckduckgo";
      if (/reddit\.com$/.test(host)) return "reddit";
      if (/linkedin\.com$/.test(host)) return "linkedin";
      return "referral";
    } catch { return "unknown"; }
  }

  async function recordAnonymousPageView() {
    const visitorId = browserVisitorId();
    const sessionId = analyticsSessionId();
    if (!visitorId || !sessionId) return;

    try {
      await fetch("/api/analytics/visit", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId,
          sessionId,
          source: trafficSource(),
          automatedBrowser: navigator.webdriver === true ||
            Boolean(window.callPhantom || window._phantom || window.__nightmare),
          page: window.location.pathname,
          articleSlug: /^\/article(?:\.html)?\/?$/i.test(window.location.pathname)
            ? (new URLSearchParams(window.location.search).get("slug") || "")
            : "",
          articleId: /^\/article(?:\.html)?\/?$/i.test(window.location.pathname)
            ? (new URLSearchParams(window.location.search).get("id") || "")
            : ""
        }),
        keepalive: true
      });
    } catch {
      // Analytics must never interfere with reading or using the website.
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", recordAnonymousPageView, { once: true });
  } else {
    recordAnonymousPageView();
  }
})();
