(() => {
  if (document.getElementById("wfDonationHelpButton")) return;

  const style = document.createElement("style");
  style.id = "wfDonationHelpChatStyles";
  style.textContent = '#wfDonationHelpButton{position:fixed;left:16px;bottom:calc(18px + env(safe-area-inset-bottom,0px));z-index:1040;display:inline-flex;align-items:center;gap:11px;min-height:58px;padding:7px 19px 7px 8px;border:1px solid rgba(231,201,145,.82);border-radius:16px;background:linear-gradient(125deg,#173b61 0%,#102944 58%,#0b1e34 100%);color:#fff;font:850 12px/1.2 Inter,system-ui,sans-serif;letter-spacing:.015em;box-shadow:0 12px 32px rgba(5,20,39,.34),inset 0 1px 0 rgba(255,255,255,.14);cursor:pointer;transition:transform .2s ease,box-shadow .2s ease,border-color .2s ease;-webkit-tap-highlight-color:transparent;isolation:isolate}#wfDonationHelpButton:before{content:"";position:absolute;inset:0;border-radius:inherit;background:linear-gradient(110deg,transparent 22%,rgba(255,255,255,.12) 48%,transparent 72%);transform:translateX(-120%);transition:transform .65s ease;pointer-events:none;z-index:-1}#wfDonationHelpButton:hover{transform:translateY(-3px);border-color:#f1d7a7;box-shadow:0 17px 38px rgba(5,20,39,.42),0 0 0 4px rgba(219,184,119,.12),inset 0 1px 0 rgba(255,255,255,.16)}#wfDonationHelpButton:hover:before{transform:translateX(120%)}#wfDonationHelpButton:active{transform:translateY(-1px)}#wfDonationHelpButton:focus-visible,#wfDonationHelpPanel button:focus-visible,#wfDonationHelpPanel input:focus-visible,#wfDonationHelpPanel textarea:focus-visible{outline:3px solid #e6c58e;outline-offset:4px}#wfDonationHelpButton .wf-donation-help-icon{position:relative;display:grid;place-items:center;width:40px;height:40px;flex:none;border:1px solid rgba(255,255,255,.72);border-radius:12px;background:linear-gradient(145deg,#f2d8a8,#d7ad69);color:#173451;box-shadow:inset 0 1px 1px rgba(255,255,255,.65),0 3px 9px rgba(0,0,0,.16)}#wfDonationHelpButton .wf-donation-help-icon svg{display:block;width:21px;height:21px}#wfDonationHelpButton .wf-donation-help-copy{display:grid;gap:4px;text-align:left}#wfDonationHelpButton .wf-donation-help-title{font-size:12px;font-weight:950;letter-spacing:.01em}#wfDonationHelpButton .wf-donation-help-caption{color:#d6e1ed;font-size:9px;font-weight:600;letter-spacing:.025em}#wfDonationHelpButton .wf-donation-help-arrow{margin-left:3px;color:#e8c88f;font-size:18px;font-weight:500;transition:transform .2s ease}#wfDonationHelpButton:hover .wf-donation-help-arrow{transform:translateX(3px)}#wfDonationHelpPanel{position:fixed;left:16px;bottom:calc(88px + env(safe-area-inset-bottom,0px));z-index:1041;display:flex;flex-direction:column;width:min(380px,calc(100vw - 32px));height:min(530px,calc(100dvh - 124px));max-height:calc(100dvh - 124px);overflow:hidden;border:1px solid #b9c9d9;border-radius:18px;background:#f7f9fc;color:#17283d;box-shadow:0 24px 68px rgba(0,0,0,.34);font-family:Inter,system-ui,sans-serif}#wfDonationHelpPanel[hidden]{display:none!important}.wf-donation-chat-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 17px;background:linear-gradient(120deg,#173a60,#0b2037);color:#fff;border-bottom:2px solid #d8b879}.wf-donation-chat-brand{font-size:12px;font-weight:950;letter-spacing:.075em}.wf-donation-chat-subtitle{margin-top:5px;color:#c4d4e5;font-size:9px;line-height:1.45}.wf-donation-chat-close{display:grid;place-items:center;width:35px;height:35px;flex:none;border:1px solid #647f9b;border-radius:10px;background:#ffffff10;color:#fff;font-size:20px;line-height:1}.wf-donation-chat-content{display:flex;flex:1;min-height:0;flex-direction:column;padding:13px;background:#f2f6fb}.wf-donation-chat-note{margin:0 0 10px;padding:10px 11px;border:1px solid #d7e3f0;border-left:3px solid #d3ad70;border-radius:9px;background:#fff;color:#526981;font-size:10px;line-height:1.6}.wf-donation-chat-status{min-height:16px;margin:0 0 7px;color:#42638a;font-size:10px;line-height:1.4}.wf-donation-chat-messages{display:flex;flex:1;min-height:0;flex-direction:column;gap:9px;overflow:auto;padding:2px 2px 12px;overscroll-behavior:contain}.wf-donation-chat-message{max-width:88%;padding:10px 12px;border:1px solid #d9e3ed;border-radius:12px 12px 12px 3px;background:#fff;color:#253a52;font-size:12px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}.wf-donation-chat-message.is-visitor{align-self:flex-end;border-color:#2f72bc;border-radius:12px 12px 3px 12px;background:#2d70b8;color:#fff}.wf-donation-chat-message small{display:block;margin-top:5px;color:inherit;opacity:.68;font-size:8px}.wf-donation-chat-form{display:grid;gap:8px;margin-top:8px}.wf-donation-chat-fields{display:grid;grid-template-columns:1fr 1fr;gap:7px}.wf-donation-chat-form input,.wf-donation-chat-form textarea{width:100%;min-width:0;border:1px solid #cbd8e7;border-radius:9px;background:#fff;color:#1b2f46;padding:10px 11px;font:500 12px/1.45 Inter,system-ui,sans-serif}.wf-donation-chat-form textarea{min-height:65px;max-height:120px;resize:vertical}.wf-donation-chat-form input::placeholder,.wf-donation-chat-form textarea::placeholder{color:#8495a9}.wf-donation-chat-send{min-height:42px;border:1px solid #2865a6;border-radius:9px;background:linear-gradient(110deg,#347fc8,#205b9b);color:#fff;font:900 10px/1 Inter,system-ui,sans-serif;letter-spacing:.07em;text-transform:uppercase}.wf-donation-chat-send:disabled{opacity:.6;cursor:wait}.wf-donation-chat-smallprint{margin:0;color:#718298;font-size:8px;line-height:1.45}.wf-donation-chat-honeypot{position:absolute!important;left:-10000px!important;width:1px!important;height:1px!important;overflow:hidden!important}@media(max-width:480px){#wfDonationHelpButton{left:11px;bottom:calc(13px + env(safe-area-inset-bottom,0px));min-height:54px;gap:9px;padding:6px 14px 6px 7px;border-radius:14px}#wfDonationHelpButton .wf-donation-help-icon{width:37px;height:37px;border-radius:11px}#wfDonationHelpButton .wf-donation-help-title{font-size:11px}#wfDonationHelpButton .wf-donation-help-caption{font-size:8px}#wfDonationHelpPanel{left:10px;bottom:calc(78px + env(safe-area-inset-bottom,0px));width:calc(100vw - 20px);height:min(500px,calc(100dvh - 106px));max-height:calc(100dvh - 106px)}.wf-donation-chat-content{padding:10px}.wf-donation-chat-fields{grid-template-columns:1fr}}@media(prefers-reduced-motion:reduce){#wfDonationHelpButton,#wfDonationHelpButton:before,#wfDonationHelpButton .wf-donation-help-arrow{transition:none}}';
  document.head.appendChild(style);

  const button = document.createElement("button");
  button.id = "wfDonationHelpButton";
  button.type = "button";
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-expanded", "false");
  button.innerHTML = '<span class="wf-donation-help-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5 18.5 3.8 21l4.1-1.2c1.2.6 2.6.9 4.1.9 5 0 9-3.7 9-8.3S17 4 12 4 3 7.7 3 12.3c0 2.4.8 4.5 2 6.2Z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 12h8M8 8.8h5.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></span><span class="wf-donation-help-copy"><span class="wf-donation-help-title">Need help with donation?</span><span class="wf-donation-help-caption">Talk to the WF Pundit team</span></span><span class="wf-donation-help-arrow" aria-hidden="true">›</span>';
  document.body.appendChild(button);

  const panel = document.createElement("section");
  panel.id = "wfDonationHelpPanel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "false");
  panel.setAttribute("aria-label", "WF Pundit donation support chat");
  panel.hidden = true;
  panel.innerHTML =
    '<div class="wf-donation-chat-head"><div><div class="wf-donation-chat-brand">WF PUNDIT · DONATION HELP</div><div class="wf-donation-chat-subtitle">Ask us about a contribution or a checkout problem.</div></div><button class="wf-donation-chat-close" type="button" aria-label="Close chat">×</button></div>' +
    '<div class="wf-donation-chat-content"><p class="wf-donation-chat-note">Send us a message and our team will reply here. Your conversation is saved on this browser so you can return to it.</p><p class="wf-donation-chat-status" id="wfDonationChatStatus" role="status" aria-live="polite"></p><div class="wf-donation-chat-messages" id="wfDonationChatMessages" aria-live="polite"></div><div id="wfDonationChatFormHost"></div></div>';
  document.body.appendChild(panel);

  const status = panel.querySelector("#wfDonationChatStatus");
  const messages = panel.querySelector("#wfDonationChatMessages");
  const formHost = panel.querySelector("#wfDonationChatFormHost");
  const closeButton = panel.querySelector(".wf-donation-chat-close");
  const storageKey = "wf-donation-support-chat-token";
  let accessToken = "";
  let conversation = null;
  let pollTimer = null;
  let sending = false;

  function getToken() {
    try {
      let token = localStorage.getItem(storageKey) || "";
      if (!/^[A-Za-z0-9_-]{40,100}$/.test(token)) {
        const bytes = crypto.getRandomValues(new Uint8Array(32));
        let binary = "";
        bytes.forEach(byte => { binary += String.fromCharCode(byte); });
        token = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
        localStorage.setItem(storageKey, token);
      }
      return token;
    } catch {
      return "";
    }
  }

  function setStatus(value) { status.textContent = value || ""; }

  function makeMessage(message) {
    const bubble = document.createElement("div");
    bubble.className = "wf-donation-chat-message" + (message.sender === "visitor" ? " is-visitor" : "");
    const body = document.createElement("div");
    body.textContent = message.body || "";
    const time = document.createElement("small");
    const date = new Date(message.created_at);
    time.textContent = Number.isNaN(date.getTime()) ? "" : date.toLocaleString([], { dateStyle: "short", timeStyle: "short" });
    bubble.append(body, time);
    return bubble;
  }

  function renderMessages(items) {
    messages.replaceChildren();
    if (!items.length) {
      const note = document.createElement("p");
      note.className = "wf-donation-chat-note";
      note.textContent = "Your conversation will appear here.";
      messages.appendChild(note);
    } else {
      items.forEach(item => messages.appendChild(makeMessage(item)));
    }
    messages.scrollTop = messages.scrollHeight;
  }

  function renderStartForm() {
    formHost.innerHTML =
      '<form class="wf-donation-chat-form" id="wfDonationChatStartForm">' +
      '<div class="wf-donation-chat-fields"><input name="name" autocomplete="name" maxlength="80" required placeholder="Your name" aria-label="Your name">' +
      '<input name="email" type="email" autocomplete="email" maxlength="254" required placeholder="Email address" aria-label="Email address"></div>' +
      '<label class="wf-donation-chat-honeypot" aria-hidden="true">Company<input name="company" tabindex="-1" autocomplete="off"></label>' +
      '<textarea name="message" maxlength="2000" required placeholder="How can we help with your donation?" aria-label="Your message"></textarea>' +
      '<button class="wf-donation-chat-send" type="submit">SEND MESSAGE</button>' +
      '<p class="wf-donation-chat-smallprint">Your email is used to identify your conversation and receive a notice when our team replies.</p></form>';
    formHost.querySelector("form").addEventListener("submit", event => submitMessage(event, true));
  }

  function renderReplyForm() {
    formHost.innerHTML =
      '<form class="wf-donation-chat-form" id="wfDonationChatReplyForm">' +
      '<textarea name="message" maxlength="2000" required placeholder="Write a message…" aria-label="Write a message"></textarea>' +
      '<button class="wf-donation-chat-send" type="submit">SEND</button></form>';
    formHost.querySelector("form").addEventListener("submit", event => submitMessage(event, false));
  }

  async function loadConversation(showStatus) {
    if (!accessToken) {
      setStatus("This browser could not save a secure chat session. Please enable site storage and refresh.");
      renderStartForm();
      return;
    }
    try {
      const response = await fetch("/api/donation-chat", {
        headers: { "X-Donation-Chat-Token": accessToken },
        credentials: "same-origin",
        cache: "no-store"
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Chat is temporarily unavailable.");
      conversation = result.conversation || null;
      if (conversation) {
        renderMessages(result.messages || []);
        renderReplyForm();
        if (showStatus) setStatus(conversation.status === "resolved" ? "This conversation has been marked as resolved. You can still send us another message." : "You're connected to your saved conversation.");
      } else {
        renderMessages([]);
        renderStartForm();
        if (showStatus) setStatus("Tell us how we can help.");
      }
    } catch (error) {
      setStatus(error.message || "We couldn't load the chat. Please try again.");
      if (!formHost.children.length) renderStartForm();
    }
  }

  async function submitMessage(event, isFirstMessage) {
    event.preventDefault();
    if (sending) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const message = String(formData.get("message") || "").trim();
    if (!message) return;
    const submit = form.querySelector("button[type=submit]");
    sending = true;
    if (submit) { submit.disabled = true; submit.textContent = "SENDING…"; }
    setStatus("Sending your message…");
    try {
      const payload = {
        action: "send",
        accessToken,
        message,
        page: location.pathname,
        company: String(formData.get("company") || "")
      };
      if (isFirstMessage) {
        payload.name = String(formData.get("name") || "");
        payload.email = String(formData.get("email") || "");
      }
      const response = await fetch("/api/donation-chat", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Your message could not be sent.");
      conversation = { id: result.conversationId };
      form.reset();
      setStatus("Message sent. We'll reply in this chat and email you when a reply is available.");
      await loadConversation(false);
    } catch (error) {
      setStatus(error.message || "Your message could not be sent. Please try again.");
      if (submit) { submit.disabled = false; submit.textContent = isFirstMessage ? "SEND MESSAGE" : "SEND"; }
    } finally {
      sending = false;
    }
  }

  function openPanel() {
    panel.hidden = false;
    button.setAttribute("aria-expanded", "true");
    closeButton.focus();
    if (!accessToken) accessToken = getToken();
    loadConversation(true);
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      if (!panel.hidden && !document.hidden && !sending) loadConversation(false);
    }, 7000);
  }

  function closePanel() {
    panel.hidden = true;
    button.setAttribute("aria-expanded", "false");
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
    button.focus();
  }

  button.addEventListener("click", () => panel.hidden ? openPanel() : closePanel());
  closeButton.addEventListener("click", closePanel);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !panel.hidden) closePanel();
  });
})();
