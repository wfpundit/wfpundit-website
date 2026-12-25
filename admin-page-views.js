/* WF PUNDIT — ADMIN-ONLY CURRENT-PAGE VISITOR INSIGHTS */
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
  let panel = null;
  let latestData = null;

  function ensureStyles() {
    if (document.getElementById("wf-admin-pageviews-styles")) return;
    const isSupportPage = /^\\/support\\/?$/i.test(window.location.pathname);
    const style = document.createElement("style");
    style.id = "wf-admin-pageviews-styles";
    style.textContent = [
      `.wf-admin-pageviews{position:fixed;left:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 12px);z-index:${isSupportPage ? 1050 : 45};display:inline-flex;align-items:center;gap:8px;max-width:calc(100vw - 24px);padding:8px 11px;border:1px solid rgba(163,190,220,.3);border-radius:7px;background:rgba(13,27,44,.96);color:#edf4fc;font:inherit;line-height:1.2;box-shadow:0 5px 18px rgba(0,0,0,.16);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);cursor:pointer;pointer-events:auto}`,
      ".wf-admin-pageviews:hover{border-color:rgba(219,190,130,.75);transform:translateY(-1px)}",
      ".wf-admin-pageviews:focus-visible{outline:2px solid #e4c27f;outline-offset:3px}",
      ".wf-admin-pageviews-kicker{color:#9fb8d2;font-size:8px;font-weight:850;letter-spacing:.12em;text-transform:uppercase;white-space:nowrap}",
      ".wf-admin-pageviews strong{color:#fff;font-size:10px;font-weight:850;white-space:nowrap}",
      ".wf-admin-pageviews-caret{color:#e4c27f;font-size:12px}",
      `.wf-admin-pageviews-panel{position:fixed;left:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 55px);z-index:${isSupportPage ? 1051 : 46};width:min(390px,calc(100vw - 24px));max-height:min(68vh,560px);overflow:auto;padding:14px;border:1px solid rgba(145,175,205,.32);border-radius:12px;background:rgba(12,27,44,.98);color:#edf4fc;box-shadow:0 15px 42px rgba(0,0,0,.32);font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}`,
      ".wf-admin-pageviews-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:10px}",
      ".wf-admin-pageviews-head strong{display:block;font-size:12px;letter-spacing:.04em}",
      ".wf-admin-pageviews-head small{display:block;margin-top:4px;color:#9fb8d2;font-size:9px;overflow-wrap:anywhere}",
      ".wf-admin-pageviews-close{flex:none;border:1px solid #48617a;border-radius:7px;background:#1b344d;color:#fff;padding:5px 9px;font-size:11px;cursor:pointer}",
      ".wf-admin-pageviews-stats{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:9px 0 12px}",
      ".wf-admin-pageviews-stat{padding:9px;border:1px solid rgba(145,175,205,.18);border-radius:8px;background:rgba(110,150,190,.08)}",
      ".wf-admin-pageviews-stat span{display:block;color:#9fb8d2;font-size:8px;font-weight:800;text-transform:uppercase;letter-spacing:.08em}",
      ".wf-admin-pageviews-stat b{display:block;margin-top:4px;color:#fff;font-size:20px;font-variant-numeric:tabular-nums}",
      ".wf-admin-pageviews-list{display:grid;gap:7px}",
      ".wf-admin-pageviews-row{padding:9px;border:1px solid rgba(145,175,205,.17);border-radius:8px;background:rgba(110,150,190,.055)}",
      ".wf-admin-pageviews-row b{display:block;color:#fff;font-size:10px;line-height:1.5;overflow-wrap:anywhere}",
      ".wf-admin-pageviews-row span{display:block;margin-top:3px;color:#bdcbd9;font-size:9px;line-height:1.5;overflow-wrap:anywhere}",
      ".wf-admin-pageviews-empty{padding:13px 9px;border:1px dashed rgba(145,175,205,.25);border-radius:8px;color:#bdcbd9;font-size:10px;line-height:1.6}",
      "@media(prefers-reduced-motion:reduce){.wf-admin-pageviews{transition:none;transform:none}}"
    ].join("");
    document.head.appendChild(style);
  }

  function makeText(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = value;
    return node;
  }

  function closePanel() {
    panel?.remove();
    panel = null;
    label?.setAttribute("aria-expanded", "false");
  }

  function renderPanel(data) {
    closePanel();
    ensureStyles();
    panel = document.createElement("section");
    panel.className = "wf-admin-pageviews-panel";
    panel.id = "wf-admin-pageviews-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Administrator page visitor details");

    const head = document.createElement("div");
    head.className = "wf-admin-pageviews-head";
    const heading = document.createElement("div");
    heading.append(
      makeText("strong", "", "VISITOR DEVICES & LOCATIONS"),
      makeText("small", "", String(data.page || getCurrentPageKey()) + " · Today (UTC)")
    );
    const close = makeText("button", "wf-admin-pageviews-close", "Close");
    close.type = "button";
    close.addEventListener("click", closePanel);
    head.append(heading, close);

    const stats = document.createElement("div");
    stats.className = "wf-admin-pageviews-stats";
    for (const [name, value] of [
      ["Page views", data.pageViews],
      ["Unique browsers", data.uniqueBrowsers]
    ]) {
      const stat = document.createElement("div");
      stat.className = "wf-admin-pageviews-stat";
      stat.append(makeText("span", "", name), makeText("b", "", Number(value || 0).toLocaleString("en-GB")));
      stats.appendChild(stat);
    }

    const list = document.createElement("div");
    list.className = "wf-admin-pageviews-list";
    const visitors = Array.isArray(data.visitors) ? data.visitors : [];
    if (!visitors.length) {
      list.appendChild(makeText("div", "wf-admin-pageviews-empty", "No visitor details have been recorded for this page today yet. New visits will appear here when location details are available."));
    } else {
      visitors.forEach(visitor => {
        const row = document.createElement("article");
        row.className = "wf-admin-pageviews-row";
        const location = [visitor.city, visitor.region, visitor.country]
          .filter(value => value && value !== "Unknown").join(", ") || "Location unavailable";
        const device = [visitor.device, visitor.browser].filter(value => value && value !== "Unknown").join(" · ") || "Device unavailable";
        row.append(
          makeText("b", "", location),
          makeText("span", "", device + " · " + Number(visitor.pageViews || 0).toLocaleString("en-GB") + " page views"),
          makeText("span", "", visitor.lastSeen ? "Last activity: " + visitor.lastSeen + " UTC" : "Activity recorded today")
        );
        list.appendChild(row);
      });
    }
    panel.append(head, stats, list);
    document.body.appendChild(panel);
    label?.setAttribute("aria-expanded", "true");
  }

  async function fetchPageViews() {
    const response = await fetch("/api/admin/page-views?page=" + encodeURIComponent(getCurrentPageKey()), {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Accept": "application/json" }
    });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw new Error("Page insights unavailable.");
    const data = await response.json();
    return data && data.success === true ? data : null;
  }

  async function refreshPageViews() {
    try {
      const data = await fetchPageViews();
      if (!data) {
        label?.remove();
        label = null;
        closePanel();
        return;
      }
      latestData = data;
      ensureStyles();
      if (!label) {
        label = document.createElement("button");
        label.type = "button";
        label.className = "wf-admin-pageviews";
        label.setAttribute("aria-expanded", "false");
        label.setAttribute("aria-controls", "wf-admin-pageviews-panel");
        label.append(
          makeText("span", "wf-admin-pageviews-kicker", "Page insights"),
          makeText("strong", "wf-admin-pageviews-count", "0 views today"),
          makeText("span", "wf-admin-pageviews-caret", "▴")
        );
        label.addEventListener("click", async () => {
          if (panel) {
            closePanel();
            return;
          }
          try {
            const fresh = await fetchPageViews();
            if (fresh) {
              latestData = fresh;
              renderPanel(fresh);
            }
          } catch {}
        });
        document.body.appendChild(label);
      }
      const count = label.querySelector(".wf-admin-pageviews-count");
      if (count) count.textContent = Number(data.pageViews || 0).toLocaleString("en-GB") + " views today";
      label.setAttribute("aria-label", "Administrator-only page insights: " + Number(data.pageViews || 0) + " views today. Activate to view devices and locations.");
      if (panel) renderPanel(latestData);
    } catch {
      // Admin insights must never interfere with the public reading experience.
      label?.remove();
      label = null;
      closePanel();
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