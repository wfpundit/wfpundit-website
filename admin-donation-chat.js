(() => {
  const panel = document.getElementById("donationChatPanel");
  if (!panel) return;
  const list = document.getElementById("donationChatList");
  const thread = document.getElementById("donationChatThread");
  const status = document.getElementById("donationChatStatus");
  const badge = document.getElementById("donationChatUnread");
  const refreshButton = document.getElementById("refreshDonationChats");
  const adminTools = document.getElementById("adminTools");
  let conversations = [];
  let selectedId = "";
  let busy = false;

  function setStatus(value) { status.textContent = value || ""; }
  function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  }
  async function api(url, options) {
    const response = await fetch(url, Object.assign({ credentials: "same-origin", cache: "no-store" }, options || {}));
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || "The support inbox is unavailable.");
    return result;
  }

  function renderList() {
    list.replaceChildren();
    const totalUnread = conversations.reduce((sum, item) => sum + Number(item.unread_count || 0), 0);
    badge.textContent = String(totalUnread);
    badge.hidden = totalUnread === 0;
    if (!conversations.length) {
      const empty = document.createElement("div");
      empty.className = "donation-chat-empty";
      empty.textContent = "No donation support conversations yet. New messages from the Support page will appear here.";
      list.appendChild(empty);
      return;
    }
    conversations.forEach(item => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "donation-chat-list-item";
      button.setAttribute("aria-current", item.id === selectedId ? "true" : "false");
      const top = document.createElement("span");
      top.className = "donation-chat-list-top";
      const name = document.createElement("strong");
      name.textContent = item.visitor_name || "Reader";
      top.appendChild(name);
      const unread = Number(item.unread_count || 0);
      if (unread) {
        const count = document.createElement("span");
        count.className = "donation-chat-list-badge";
        count.textContent = unread > 99 ? "99+" : String(unread);
        top.appendChild(count);
      } else {
        const state = document.createElement("span");
        state.className = "donation-chat-state";
        state.textContent = item.status || "open";
        top.appendChild(state);
      }
      const detail = document.createElement("small");
      detail.textContent = (item.visitor_email || "") + " · " + (item.source_page || "/support");
      const preview = document.createElement("span");
      preview.className = "donation-chat-list-preview";
      preview.textContent = item.last_message || "No messages";
      const date = document.createElement("small");
      date.textContent = formatDate(item.updated_at);
      button.append(top, detail, preview, date);
      button.addEventListener("click", () => loadThread(item.id));
      list.appendChild(button);
    });
  }

  function makeBubble(message) {
    const bubble = document.createElement("div");
    bubble.className = "donation-chat-bubble" + (message.sender === "admin" ? " is-admin" : "");
    const body = document.createElement("div");
    body.textContent = message.body || "";
    const time = document.createElement("small");
    time.textContent = (message.sender === "admin" ? "WF Pundit · " : "Reader · ") + formatDate(message.created_at);
    bubble.append(body, time);
    return bubble;
  }

  async function loadThread(id) {
    selectedId = id;
    renderList();
    thread.innerHTML = '<div class="donation-chat-empty">Loading conversation…</div>';
    try {
      const result = await api("/api/admin/donation-chat?id=" + encodeURIComponent(id));
      renderThread(result.conversation, result.messages || []);
      await refreshList(false);
    } catch (error) {
      thread.innerHTML = "";
      const note = document.createElement("div");
      note.className = "donation-chat-empty";
      note.textContent = error.message;
      thread.appendChild(note);
      setStatus(error.message);
    }
  }

  function renderThread(conversation, messages) {
    thread.replaceChildren();
    const header = document.createElement("div");
    header.className = "donation-chat-thread-head";
    const identity = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = conversation.visitor_name || "Reader";
    const details = document.createElement("small");
    details.textContent = (conversation.visitor_email || "") + " · " + (conversation.source_page || "/support") + " · " + (conversation.status || "open");
    identity.append(name, details);
    const actions = document.createElement("div");
    actions.className = "donation-chat-thread-actions";
    const resolve = document.createElement("button");
    resolve.type = "button";
    resolve.className = "secondary";
    resolve.textContent = conversation.status === "resolved" ? "REOPEN" : "RESOLVE";
    resolve.addEventListener("click", () => changeStatus(conversation.id, conversation.status === "resolved" ? "reopen" : "resolve"));
    actions.appendChild(resolve);
    header.append(identity, actions);

    const messageList = document.createElement("div");
    messageList.className = "donation-chat-thread-messages";
    if (!messages.length) {
      const empty = document.createElement("div");
      empty.className = "donation-chat-empty";
      empty.textContent = "This conversation has no messages yet.";
      messageList.appendChild(empty);
    } else {
      messages.forEach(message => messageList.appendChild(makeBubble(message)));
    }

    const form = document.createElement("form");
    form.className = "donation-chat-reply";
    const textarea = document.createElement("textarea");
    textarea.name = "message";
    textarea.maxLength = 2000;
    textarea.required = true;
    textarea.placeholder = "Write your reply to " + (conversation.visitor_name || "the reader") + "…";
    textarea.setAttribute("aria-label", "Write a reply");
    const send = document.createElement("button");
    send.type = "submit";
    send.textContent = "SEND REPLY";
    form.append(textarea, send);
    form.addEventListener("submit", event => sendReply(event, conversation.id, send));
    thread.append(header, messageList, form);
    messageList.scrollTop = messageList.scrollHeight;
  }

  async function sendReply(event, id, button) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const textarea = form.elements.message;
    const message = textarea.value.trim();
    if (!message) return;
    busy = true;
    button.disabled = true;
    button.textContent = "SENDING…";
    try {
      const result = await api("/api/admin/donation-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reply", id, message })
      });
      textarea.value = "";
      setStatus(result.emailSent
        ? "Reply saved and an email notice sent to the reader."
        : "Reply saved. The reader will see it in the website chat when they return.");
      await loadThread(id);
    } catch (error) {
      setStatus(error.message);
      button.disabled = false;
      button.textContent = "SEND REPLY";
    } finally {
      busy = false;
    }
  }

  async function changeStatus(id, action) {
    try {
      await api("/api/admin/donation-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, id })
      });
      setStatus(action === "resolve" ? "Conversation marked as resolved." : "Conversation reopened.");
      await loadThread(id);
    } catch (error) { setStatus(error.message); }
  }

  async function refreshList(selectFirst) {
    const result = await api("/api/admin/donation-chat");
    conversations = result.conversations || [];
    renderList();
    if (!selectedId && selectFirst && conversations.length) {
      selectedId = conversations[0].id;
      await loadThread(selectedId);
    } else if (selectedId && !conversations.some(item => item.id === selectedId)) {
      selectedId = "";
      thread.innerHTML = '<div class="donation-chat-empty">Select a conversation to read and reply.</div>';
      renderList();
    }
    return conversations;
  }

  async function refreshAll() {
    if (busy) return;
    try {
      setStatus("Refreshing donation support inbox…");
      await refreshList(true);
      if (selectedId) {
        const result = await api("/api/admin/donation-chat?id=" + encodeURIComponent(selectedId));
        renderThread(result.conversation, result.messages || []);
        await refreshList(false);
      }
      setStatus(conversations.length ? "Inbox updated. New reader messages appear here automatically." : "Your donation support inbox is ready.");
    } catch (error) {
      setStatus(error.message);
    }
  }

  refreshButton.addEventListener("click", refreshAll);
  const mobileLink = document.querySelector('.mobile-admin-nav a[href="#donationChatPanel"]');
  if (mobileLink) mobileLink.addEventListener("click", () => { setTimeout(refreshAll, 150); });
  const topLink = document.querySelector('.admin-section-nav a[href="#donationChatPanel"]');
  if (topLink) topLink.addEventListener("click", () => { setTimeout(refreshAll, 150); });

  refreshAll();
  setInterval(() => {
    if (!document.hidden && adminTools && !adminTools.hidden && !busy) refreshAll();
  }, 15000);
})();
