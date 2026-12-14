/* WF PUNDIT — OPTIONAL BROWSER PUSH FOR ANONYMOUS VISITORS */
(() => {
  "use strict";
  const DISMISSED_KEY = "wf_pundit_push_invitation_dismissed_at";
  const DISMISS_DAYS = 7;
  const TIMER_STARTED_KEY = "wf_pundit_push_invitation_timer_started_at";
  const SHOWN_THIS_TAB_KEY = "wf_pundit_push_invitation_shown_this_tab";
  const LAST_SHOWN_KEY = "wf_pundit_push_invitation_last_shown_at";
  const REPEAT_DELAY = 60000;
  const INVITATION_DELAY = 14000;
  const endpoint = "/api/push/subscription";

  function decodeApplicationKey(value) {
    const padding = "=".repeat((4 - value.length % 4) % 4);
    const raw = atob(String(value || "").replace(/-/g, "+").replace(/_/g, "/") + padding);
    return Uint8Array.from(raw, character => character.charCodeAt(0));
  }

  async function post(action, subscription) {
    const response = await fetch(endpoint, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ action, ...subscription })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || "Notification setup failed.");
    return result;
  }

  function dismissedRecently() {
    try {
      const value = Number(localStorage.getItem(DISMISSED_KEY) || 0);
      return value > 0 && Date.now() - value < DISMISS_DAYS * 86400000;
    } catch { return false; }
  }

  function rememberDismissal() {
    try { localStorage.setItem(DISMISSED_KEY, String(Date.now())); } catch {}
  }

  function buildInvitation() {
    const style = document.createElement("style");
    style.textContent = `
      .wf-push-invite{position:fixed;z-index:80;right:16px;bottom:88px;width:min(310px,calc(100vw - 32px));padding:16px 15px 14px;border:1px solid rgba(117,183,244,.48);border-radius:17px;background:radial-gradient(ellipse at 8% 0%,rgba(71,143,218,.24),transparent 48%),linear-gradient(145deg,#142b47,#091626 82%);color:#f5f8fc;box-shadow:0 16px 42px rgba(0,0,0,.34),inset 0 1px 0 rgba(255,255,255,.08);font-family:Inter,system-ui,sans-serif;animation:wfPushInviteIn .35s ease both}
      .wf-push-invite[hidden]{display:none}
      .wf-push-invite .wf-push-close{position:absolute;top:9px;right:9px;width:27px;min-height:27px;padding:0;border:1px solid rgba(210,230,250,.2);border-radius:50%;background:rgba(255,255,255,.08);color:#eaf4ff;font-size:17px;line-height:1;font-weight:500;display:grid;place-items:center;cursor:pointer;transition:background .2s ease,transform .2s ease}.wf-push-invite .wf-push-close:hover{background:rgba(255,255,255,.18);transform:rotate(90deg)}
      .wf-push-invite .wf-push-kicker{margin:0 30px 6px 0;color:#8dc9ff;font-size:8px;font-weight:900;letter-spacing:.14em;text-transform:uppercase}
      .wf-push-invite h2{margin:0 0 6px;font-size:15px;line-height:1.3;font-weight:900;color:#fff}
      .wf-push-invite p{margin:0;color:#c4d3e5;font-size:11px;line-height:1.5}
      .wf-push-invite .wf-push-actions{display:flex;gap:7px;margin-top:11px}
      .wf-push-invite .wf-push-actions button{min-height:35px;padding:7px 10px;border-radius:9px;border:1px solid #4389d9;font-size:10px;font-weight:850;cursor:pointer}
      .wf-push-invite .wf-push-enable{flex:1;background:linear-gradient(135deg,#4389d9,#2865aa);color:#fff}
      .wf-push-invite .wf-push-later{background:rgba(255,255,255,.07);border-color:rgba(190,215,242,.25);color:#dce8f6}
      .wf-push-invite .wf-push-actions button:disabled{opacity:.6;cursor:wait}
      @keyframes wfPushInviteIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
      @media(prefers-reduced-motion:reduce){.wf-push-invite{animation:none}}
      @media(max-width:480px){.wf-push-invite{right:12px;bottom:max(112px,calc(env(safe-area-inset-bottom) + 100px));width:min(292px,calc(100vw - 24px));max-height:calc(100dvh - 132px);overflow-y:auto;padding:14px 13px 12px;border-radius:15px}.wf-push-invite .wf-push-kicker{font-size:7px;letter-spacing:.11em}.wf-push-invite h2{font-size:14px}.wf-push-invite p{font-size:10px;line-height:1.45}.wf-push-invite .wf-push-actions{gap:6px;margin-top:9px}.wf-push-invite .wf-push-actions button{min-height:33px;padding:6px 8px;font-size:9px}.wf-push-invite .wf-push-close{top:8px;right:8px;width:25px;min-height:25px}}
    `;
    document.head.appendChild(style);
    const card = document.createElement("aside");
    card.className = "wf-push-invite";
    card.setAttribute("aria-label", "WF Pundit browser notification invitation");
    card.innerHTML = `
      <button type="button" class="wf-push-close" aria-label="Close notification invitation" title="Close">×</button>
      <div class="wf-push-kicker">WF PUNDIT · MATCHDAY TO EVERY DAY</div>
      <h2>Stay ahead of the game.</h2>
      <p>Get important women’s football stories and breaking updates on this device. No account or email needed.</p>
      <div class="wf-push-actions">
        <button type="button" class="wf-push-enable">ENABLE ALERTS</button>
        <button type="button" class="wf-push-later">NOT NOW</button>
      </div>
    `;
    document.body.appendChild(card);
    return card;
  }

  async function registerAndSubscribe(publicKey) {
    const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeApplicationKey(publicKey)
      });
    }
    await post("subscribe", subscription.toJSON());
    return subscription;
  }

  async function initialise() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
    if (Notification.permission === "denied") return;

    let settings;
    try {
      const response = await fetch(endpoint, { credentials: "same-origin", cache: "no-store" });
      settings = await response.json();
      if (!response.ok || !settings.success || !settings.configured || !settings.publicKey) return;
    } catch { return; }

    if (Notification.permission === "granted") {
      try { await registerAndSubscribe(settings.publicKey); } catch (error) {
        console.warn("WF Pundit browser alerts could not be restored:", error);
      }
      return;
    }

    if (dismissedRecently()) return;

    let invitationTimer = null;
    let repeatTimer = null;
    let cardVisible = false;

    function showInvitation() {
      if (!document.body || document.visibilityState === "hidden" || Notification.permission !== "default" || dismissedRecently() || cardVisible) return;
      const card = buildInvitation();
      cardVisible = true;
      try {
        sessionStorage.setItem(SHOWN_THIS_TAB_KEY, "1");
        sessionStorage.setItem(LAST_SHOWN_KEY, String(Date.now()));
      } catch {}
      const enable = card.querySelector(".wf-push-enable");
      const later = card.querySelector(".wf-push-later");
      const close = card.querySelector(".wf-push-close");

      function closeTemporarily() {
        card.remove();
        cardVisible = false;
        scheduleRepeat(REPEAT_DELAY);
      }
      close.addEventListener("click", closeTemporarily);
      later.addEventListener("click", () => {
        rememberDismissal();
        window.clearTimeout(repeatTimer);
        card.remove();
        cardVisible = false;
      });
      enable.addEventListener("click", async () => {
        enable.disabled = true;
        enable.textContent = "PLEASE WAIT…";
        try {
          const permission = await Notification.requestPermission();
          if (permission !== "granted") throw new Error("Notifications were not enabled. You can change this later in your browser settings.");
          await registerAndSubscribe(settings.publicKey);
          window.clearTimeout(repeatTimer);
          card.innerHTML = '<div class="wf-push-kicker">YOU’RE ALL SET</div><h2>WF Pundit alerts are on.</h2><p>You’ll receive important new stories and breaking updates on this device.</p>';
          window.setTimeout(() => { card.remove(); cardVisible = false; }, 4200);
        } catch (error) {
          const message = document.createElement("p");
          message.textContent = error.message || "Could not enable notifications.";
          message.style.marginTop = "10px";
          card.appendChild(message);
          enable.disabled = false;
          enable.textContent = "TRY AGAIN";
        }
      });
      // If left untouched, refresh the invitation after one minute.
      window.clearTimeout(repeatTimer);
      repeatTimer = window.setTimeout(() => {
        if (Notification.permission !== "default" || dismissedRecently() || document.visibilityState === "hidden") return;
        card.remove();
        cardVisible = false;
        showInvitation();
      }, REPEAT_DELAY);
    }

    function scheduleRepeat(delay) {
      window.clearTimeout(repeatTimer);
      repeatTimer = window.setTimeout(() => {
        if (document.visibilityState === "visible") showInvitation();
      }, delay);
    }

    // Initial invitation appears after 14 seconds. Subsequent invitations recur
    // every minute, including after same-tab navigation.
    let initialDelay = INVITATION_DELAY;
    try {
      const lastShown = Number(sessionStorage.getItem(LAST_SHOWN_KEY) || 0);
      if (lastShown) initialDelay = Math.max(0, REPEAT_DELAY - (Date.now() - lastShown));
      else {
        const startedAt = Number(sessionStorage.getItem(TIMER_STARTED_KEY) || 0);
        if (startedAt) initialDelay = Math.max(0, INVITATION_DELAY - (Date.now() - startedAt));
        else sessionStorage.setItem(TIMER_STARTED_KEY, String(Date.now()));
      }
    } catch {}
    invitationTimer = window.setTimeout(showInvitation, initialDelay);

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        window.clearTimeout(invitationTimer);
        window.clearTimeout(repeatTimer);
        document.querySelector(".wf-push-invite")?.remove();
        cardVisible = false;
        return;
      }
      if (Notification.permission !== "default" || dismissedRecently()) return;
      // On returning to the browser, give the visitor a fresh 14-second pause.
      try {
        sessionStorage.setItem(TIMER_STARTED_KEY, String(Date.now()));
        sessionStorage.removeItem(LAST_SHOWN_KEY);
      } catch {}
      invitationTimer = window.setTimeout(showInvitation, INVITATION_DELAY);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialise, { once: true });
  } else {
    initialise();
  }
})();
