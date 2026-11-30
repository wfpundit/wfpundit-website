/* WF PUNDIT — AUTOMATIC COUNTRY-ONLY ANONYMOUS VISITOR COUNTS */
(() => {
  "use strict";
  const DAILY_ID_KEY = "wf_pundit_daily_country_analytics_id";

  function dailyVisitorId() {
    const today = new Date().toISOString().slice(0, 10);
    try {
      const saved = localStorage.getItem(DAILY_ID_KEY) || "";
      const parts = saved.split("|");
      if (parts[0] === today && /^[a-f0-9-]{36}$/i.test(parts[1] || "")) return parts[1];
      const id = typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, char => {
            const random = crypto.getRandomValues(new Uint8Array(1))[0] & 15;
            return (char === "x" ? random : (random & 3) | 8).toString(16);
          });
      localStorage.setItem(DAILY_ID_KEY, today + "|" + id);
      return id;
    } catch {
      return typeof crypto.randomUUID === "function" ? crypto.randomUUID() : "";
    }
  }

  async function recordAnonymousVisit() {
    const visitorId = dailyVisitorId();
    if (!visitorId) return;
    try {
      await fetch("/api/analytics/visit", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visitorId }),
        keepalive: true
      });
    } catch {
      // Analytics must never interfere with reading or using the website.
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", recordAnonymousVisit, { once: true });
  } else {
    recordAnonymousVisit();
  }
})();
