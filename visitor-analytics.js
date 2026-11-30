(() => {
  "use strict";

  const CONSENT_KEY = "wf_pundit_optional_analytics_consent";
  const DAILY_ID_KEY = "wf_pundit_daily_analytics_id";
  const STYLE_ID = "wf-analytics-consent-style";
  const PANEL_ID = "wf-analytics-consent-panel";

  const safeGet = key => {
    try { return localStorage.getItem(key); } catch { return null; }
  };
  const safeSet = (key, value) => {
    try { localStorage.setItem(key, value); return true; } catch { return false; }
  };

  function dailyVisitorId() {
    const today = new Date().toISOString().slice(0, 10);
    const saved = safeGet(DAILY_ID_KEY) || "";
    const parts = saved.split("|");
    if (parts[0] === today && /^[a-f0-9-]{36}$/i.test(parts[1] || "")) return parts[1];
    const id = typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, char => {
          const random = crypto.getRandomValues(new Uint8Array(1))[0] & 15;
          return (char === "x" ? random : (random & 3) | 8).toString(16);
        });
    safeSet(DAILY_ID_KEY, today + "|" + id);
    return id;
  }

  async function recordVisit() {
    if (safeGet(CONSENT_KEY) !== "accepted") return;
    try {
      await fetch("/api/analytics/visit", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consent: true, visitorId: dailyVisitorId() }),
        keepalive: true
      });
    } catch {
      // Analytics is optional and must never interfere with site content.
    }
  }

  function addStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      #wf-analytics-consent-panel{position:fixed;z-index:99990;right:18px;bottom:18px;width:min(430px,calc(100vw - 28px));padding:19px;border:1px solid rgba(120,170,225,.35);border-radius:17px;background:#101d30;color:#f4f8ff;box-shadow:0 18px 55px rgba(0,0,0,.34);font:14px/1.6 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
      #wf-analytics-consent-panel[hidden]{display:none}
      #wf-analytics-consent-panel h2{margin:0 0 7px;font-size:17px;line-height:1.3;font-weight:850;color:#fff}
      #wf-analytics-consent-panel p{margin:0;color:#c5d3e5;font-size:12px}
      #wf-analytics-consent-panel a{color:#9fd5ff;text-decoration:underline}
      .wf-analytics-actions{display:flex;gap:9px;margin-top:15px}
      .wf-analytics-actions button{flex:1;min-height:42px;border:1px solid #42648b;border-radius:9px;padding:9px 12px;font:800 12px/1.2 Inter,system-ui,sans-serif;cursor:pointer}
      #wf-analytics-accept{background:linear-gradient(135deg,#248be0,#1762bd);color:#fff;border-color:#398fe0}
      #wf-analytics-reject{background:#1b2b40;color:#f2f6fc}
      #wf-privacy-choices{position:fixed;z-index:99989;right:18px;bottom:18px;min-height:34px;padding:7px 11px;border:1px solid rgba(120,170,225,.4);border-radius:999px;background:#101d30;color:#dcecff;font:750 11px Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 5px 20px rgba(0,0,0,.2)}
      @media(max-width:520px){#wf-analytics-consent-panel{right:10px;bottom:10px;width:calc(100vw - 20px)}#wf-privacy-choices{right:12px;bottom:12px}}
    `;
    document.head.appendChild(style);
  }

  function buildInterface() {
    addStyles();
    let panel = document.getElementById(PANEL_ID);
    if (!panel) {
      panel = document.createElement("section");
      panel.id = PANEL_ID;
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-labelledby", "wf-analytics-title");
      panel.setAttribute("aria-describedby", "wf-analytics-description");
      panel.hidden = true;
      panel.innerHTML = `
        <h2 id="wf-analytics-title">Your privacy choices</h2>
        <p id="wf-analytics-description">WF Pundit would like your permission to count anonymous daily visits and estimate your country, region and city. This is optional. We do not save your IP address in our analytics database. You can change your choice at any time. <a href="/privacy-policy.html">Read our Privacy Policy</a>.</p>
        <div class="wf-analytics-actions">
          <button type="button" id="wf-analytics-reject">Reject optional analytics</button>
          <button type="button" id="wf-analytics-accept">Accept analytics</button>
        </div>`;
      document.body.appendChild(panel);
    }

    let settings = document.getElementById("wf-privacy-choices");
    if (!settings) {
      settings = document.createElement("button");
      settings.type = "button";
      settings.id = "wf-privacy-choices";
      settings.textContent = "Privacy choices";
      settings.setAttribute("aria-label", "Change privacy and analytics choices");
      document.body.appendChild(settings);
    }

    const close = () => { panel.hidden = true; settings.hidden = false; };
    const open = () => { panel.hidden = false; settings.hidden = true; };
    document.getElementById("wf-analytics-accept").onclick = () => {
      safeSet(CONSENT_KEY, "accepted");
      close();
      recordVisit();
    };
    document.getElementById("wf-analytics-reject").onclick = () => {
      safeSet(CONSENT_KEY, "rejected");
      close();
    };
    settings.onclick = open;

    const choice = safeGet(CONSENT_KEY);
    if (choice === "accepted") {
      close();
      recordVisit();
    } else if (choice === "rejected") {
      close();
    } else {
      open();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", buildInterface, { once: true });
  } else {
    buildInterface();
  }
})();
