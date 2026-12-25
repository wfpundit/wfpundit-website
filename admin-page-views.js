/* WF PUNDIT — ADMIN-ONLY CURRENT-PAGE VIEW LABEL */
(() => {
  "use strict";

  function getCurrentPageKey() {
    const page = new URL(window.location.href);
    let key = page.pathname || "/";
    if (/^\/article(?:\.html)?\/?$/i.test(key)) {
      const slug = page.searchParams.get("slug") || "";
      const id = page.searchParams.get("id") || "";
      if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug) && slug.length <= 180) {
        key += "?slug=" + slug;
      } else if (/^\d{1,12}$/.test(id)) {
        key += "?id=" + id;
      }
    }
    return key;
  }

  let label = null;
  function ensureLabel() {
    if (label) return label;

    const style = document.createElement("style");
    style.textContent = [
      ".wf-admin-pageviews{position:fixed;left:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 12px);z-index:45;display:flex;align-items:center;gap:8px;max-width:calc(100vw - 24px);padding:7px 10px;border:1px solid rgba(163,190,220,.26);border-radius:7px;background:rgba(13,27,44,.94);color:#edf4fc;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;line-height:1.2;box-shadow:0 5px 18px rgba(0,0,0,.16);pointer-events:none;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}",
      ".wf-admin-pageviews-kicker{color:#9fb8d2;font-size:8px;font-weight:850;letter-spacing:.12em;text-transform:uppercase;white-space:nowrap}",
      ".wf-admin-pageviews strong{color:#fff;font-size:10px;font-weight:850;white-space:nowrap}",
      "@media(prefers-reduced-motion:reduce){.wf-admin-pageviews{transition:none}}"
    ].join("");
    document.head.appendChild(style);

    label = document.createElement("aside");
    label.className = "wf-admin-pageviews";
    label.setAttribute("role", "status");
    label.setAttribute("aria-live", "polite");
    label.setAttribute("aria-label", "Administrator-only page views today");
    const kicker = document.createElement("span");
    kicker.className = "wf-admin-pageviews-kicker";
    kicker.textContent = "Page insights";
    const count = document.createElement("strong");
    count.className = "wf-admin-pageviews-count";
    count.textContent = "Loading…";
    label.append(kicker, count);
    document.body.appendChild(label);
    return label;
  }

  async function refreshPageViews() {
    try {
      const response = await fetch("/api/admin/page-views?page=" + encodeURIComponent(getCurrentPageKey()), {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Accept": "application/json" }
      });
      if (response.status === 401 || response.status === 403 || !response.ok) {
        label?.remove();
        label = null;
        return;
      }
      const data = await response.json();
      if (!data || data.success !== true) return;
      const node = ensureLabel();
      const count = node.querySelector(".wf-admin-pageviews-count");
      if (count) count.textContent = Number(data.pageViews || 0).toLocaleString("en-GB") + " views today";
      node.setAttribute("aria-label", "Administrator-only page views today: " + Number(data.pageViews || 0));
    } catch {
      // Page analytics must never interfere with the public reading experience.
      label?.remove();
      label = null;
    }
  }

  function start() {
    refreshPageViews();
    window.setInterval(refreshPageViews, 60000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
