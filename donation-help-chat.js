(() => {
  if (document.getElementById("wfDonationHelpButton")) return;

  const style = document.createElement("style");
  style.id = "wfDonationHelpChatStyles";
  style.textContent = '#wfDonationHelpButton{position:fixed;left:14px;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:1040;display:inline-flex;align-items:center;gap:9px;min-height:48px;padding:7px 16px 7px 9px;border:1px solid rgba(255,255,255,.24);border-radius:999px;background:linear-gradient(135deg,#173b63,#102641);color:#fff;font:850 11px/1.2 Inter,system-ui,sans-serif;letter-spacing:.01em;box-shadow:0 10px 28px rgba(4,15,30,.32);cursor:pointer;-webkit-tap-highlight-color:transparent}#wfDonationHelpButton:hover{background:linear-gradient(135deg,#24548a,#173552);transform:translateY(-2px)}#wfDonationHelpButton:focus-visible,#wfDonationHelpPanel button:focus-visible,#wfDonationHelpPanel input:focus-visible,#wfDonationHelpPanel textarea:focus-visible{outline:3px solid #e6c58e;outline-offset:3px}#wfDonationHelpButton .wf-donation-help-icon{display:grid;place-items:center;width:30px;height:30px;flex:none;border:1px solid #d8b879;border-radius:50%;background:#e7ca95;color:#243b59;font:900 16px/1 Georgia,serif}#wfDonationHelpPanel{position:fixed;left:14px;bottom:calc(76px + env(safe-area-inset-bottom,0px));z-index:1041;display:flex;flex-direction:column;width:min(370px,calc(100vw - 28px));height:min(520px,calc(100dvh - 112px));max-height:calc(100dvh - 112px);overflow:hidden;border:1px solid #47617f;border-radius:17px;background:#f7f9fc;color:#17283d;box-shadow:0 24px 68px rgba(0,0,0,.34);font-family:Inter,system-ui,sans-serif}#wfDonationHelpPanel[hidden]{display:none!important}.wf-donation-chat-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:15px 16px;background:linear-gradient(120deg,#142e4d,#0d2036);color:#fff}.wf-donation-chat-brand{font-size:12px;font-weight:950;letter-spacing:.055em}.wf-donation-chat-subtitle{margin-top:4px;color:#bfd0e5;font-size:9px;line-height:1.4}.wf-donation-chat-close{display:grid;place-items:center;width:34px;height:34px;flex:none;border:1px solid #647f9b;border-radius:9px;background:#ffffff10;color:#fff;font-size:20px;line-height:1}.wf-donation-chat-content{display:flex;flex:1;min-height:0;flex-direction:column;padding:13px;background:#f2f6fb}.wf-donation-chat-note{margin:0 0 10px;padding:9px 10px;border:1px solid #d7e3f0;border-radius:9px;background:#fff;color:#5b6e83;font-size:10px;line-height:1.55}.wf-donation-chat-status{min-height:16px;margin:0 0 7px;color:#42638a;font-size:10px;line-height:1.4}.wf-donation-chat-messages{display:flex;flex:1;min-height:0;flex-direction:column;gap:9px;overflow:auto;padding:2px 2px 12px;overscroll-behavior:contain}.wf-donation-chat-message{max-width:88%;padding:10px 12px;border:1px solid #d9e3ed;border-radius:12px 12px 12px 3px;background:#fff;color:#253a52;font-size:12px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}.wf-donation-chat-message.is-visitor{align-self:flex-end;border-color:#2f72bc;border-radius:12px 12px 3px 12px;background:#2d70b8;color:#fff}.wf-donation-chat-message small{display:block;margin-top:5px;color:inherit;opacity:.68;font-size:8px}.wf-donation-chat-form{display:grid;gap:8px;margin-top:8px}.wf-donation-chat-fields{display:grid;grid-template-columns:1fr 1fr;gap:7px}.wf-donation-chat-form input,.wf-donation-chat-form textarea{width:100%;min-width:0;border:1px solid #cbd8e7;border-radius:9px;background:#fff;color:#1b2f46;padding:10px 11px;font:500 12px/1.45 Inter,system-ui,sans-serif}.wf-donation-chat-form textarea{min-height:65px;max-height:120px;resize:vertical}.wf-donation-chat-form input::placeholder,.wf-donation-chat-form textarea::placeholder{color:#8495a9}.wf-donation-chat-send{min-height:42px;border:1px solid #2865a6;border-radius:9px;background:#3278c5;color:#fff;font:900 10px/1 Inter,system-ui,sans-serif;letter-spacing:.07em;text-transform:uppercase}.wf-donation-chat-send:disabled{opacity:.6;cursor:wait}.wf-donation-chat-smallprint{margin:0;color:#718298;font-size:8px;line-height:1.45}.wf-donation-chat-honeypot{position:absolute!important;left:-10000px!important;width:1px!important;height:1px!important;overflow:hidden!important}@media(max-width:480px){#wfDonationHelpButton{left:10px;bottom:calc(12px + env(safe-area-inset-bottom,0px));min-height:45px;padding:6px 13px 6px 8px;font-size:10px}#wfDonationHelpPanel{left:10px;bottom:calc(68px + env(safe-area-inset-bottom,0px));width:calc(100vw - 20px);height:min(500px,calc(100dvh - 96px));max-height:calc(100dvh - 96px)}.wf-donation-chat-content{padding:10px}.wf-donation-chat-fields{grid-template-columns:1fr}}@media(prefers-reduced-motion:reduce){#wfDonationHelpButton{transition:none}}';
  document.head.appendChild(style);

  const button = document.createElement("button");
  button.id = "wfDonationHelpButton";
  button.type = "button";
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-expanded", "false");
  button.innerHTML = '<span class="wf-donation-help-icon" aria-hidden="true">?</span><span>Need help with donation?</span>';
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
