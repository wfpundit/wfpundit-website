import { json, readJson, sha256, validOrigin } from "./_auth.js";
import { notifyAdminDevices } from "./_webpush.js";

let schemaReady;
export async function ensureDonationChatTables(env) {
  if (!schemaReady) {
    schemaReady = (async () => {
      await env.DB.prepare(
        "CREATE TABLE IF NOT EXISTS donation_chat_conversations (" +
        "id TEXT PRIMARY KEY, access_token_hash TEXT NOT NULL UNIQUE, " +
        "visitor_name TEXT NOT NULL, visitor_email TEXT NOT NULL, " +
        "source_page TEXT NOT NULL DEFAULT '/support', status TEXT NOT NULL DEFAULT 'open', " +
        "created_at TEXT NOT NULL, updated_at TEXT NOT NULL)"
      ).run();
      await env.DB.prepare(
        "CREATE TABLE IF NOT EXISTS donation_chat_messages (" +
        "id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, sender TEXT NOT NULL " +
        "CHECK(sender IN ('visitor','admin')), body TEXT NOT NULL, created_at TEXT NOT NULL, read_at TEXT, " +
        "FOREIGN KEY(conversation_id) REFERENCES donation_chat_conversations(id) ON DELETE CASCADE)"
      ).run();
      await env.DB.prepare("CREATE INDEX IF NOT EXISTS donation_chat_conversations_updated_idx ON donation_chat_conversations(updated_at DESC)").run();
      await env.DB.prepare("CREATE INDEX IF NOT EXISTS donation_chat_messages_conversation_idx ON donation_chat_messages(conversation_id, created_at)").run();
      await env.DB.prepare("CREATE INDEX IF NOT EXISTS donation_chat_messages_unread_idx ON donation_chat_messages(conversation_id, sender, read_at)").run();
    })().catch(error => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

function validChatToken(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{40,100}$/.test(value);
}

function cleanPage(value) {
  const page = String(value || "/support").trim();
  return /^\/[A-Za-z0-9/_-]{1,100}$/.test(page) ? page : "/support";
}

function validEmail(value) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ success: false, error: "Support chat is not available right now." }, 503);
  try {
    await ensureDonationChatTables(env);
    const token = request.headers.get("X-Donation-Chat-Token") || "";
    if (!validChatToken(token)) return json({ success: true, conversation: null, messages: [] });
    const tokenHash = await sha256(token);
    const conversation = await env.DB.prepare(
      "SELECT id, visitor_name, visitor_email, source_page, status, created_at, updated_at " +
      "FROM donation_chat_conversations WHERE access_token_hash = ? LIMIT 1"
    ).bind(tokenHash).first();
    if (!conversation) return json({ success: true, conversation: null, messages: [] });

    await env.DB.prepare(
      "UPDATE donation_chat_messages SET read_at = COALESCE(read_at, ?) " +
      "WHERE conversation_id = ? AND sender = 'admin'"
    ).bind(new Date().toISOString(), conversation.id).run();

    const result = await env.DB.prepare(
      "SELECT id, sender, body, created_at FROM donation_chat_messages " +
      "WHERE conversation_id = ? ORDER BY created_at ASC LIMIT 120"
    ).bind(conversation.id).all();
    return json({ success: true, conversation, messages: result.results || [] });
  } catch (error) {
    console.error("Donation support chat read failed:", error);
    return json({ success: false, error: "We couldn't load your support conversation." }, 503);
  }
}

export async function onRequestPost({ request, env, ctx }) {
  if (!validOrigin(request)) return json({ success: false, error: "Request could not be verified." }, 403);
  if (!env.DB) return json({ success: false, error: "Support chat is not available right now." }, 503);

  let data;
  try { data = await readJson(request); }
  catch { return json({ success: false, error: "Please send your message again." }, 400); }

  if (String(data.company || "").trim()) return json({ success: true });
  const token = data.accessToken;
  if (!validChatToken(token)) return json({ success: false, error: "This chat session has expired. Refresh the page and try again." }, 400);

  const body = typeof data.message === "string" ? data.message.trim() : "";
  if (!body || body.length > 2000) return json({ success: false, error: "Write a message of up to 2,000 characters." }, 400);

  const tokenHash = await sha256(token);
  const now = new Date().toISOString();
  try {
    await ensureDonationChatTables(env);
    let conversation = await env.DB.prepare(
      "SELECT id, visitor_name, visitor_email FROM donation_chat_conversations WHERE access_token_hash = ? LIMIT 1"
    ).bind(tokenHash).first();

    if (!conversation) {
      const name = typeof data.name === "string" ? data.name.trim().replace(/\s+/g, " ") : "";
      const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
      if (name.length < 2 || name.length > 80) return json({ success: false, error: "Enter your name so our team knows who they're speaking with." }, 400);
      if (!validEmail(email)) return json({ success: false, error: "Enter a valid email address." }, 400);
      const id = crypto.randomUUID();
      await env.DB.prepare(
        "INSERT INTO donation_chat_conversations " +
        "(id, access_token_hash, visitor_name, visitor_email, source_page, status, created_at, updated_at) " +
        "VALUES (?, ?, ?, ?, ?, 'open', ?, ?)"
      ).bind(id, tokenHash, name, email, cleanPage(data.page), now, now).run();
      conversation = { id, visitor_name: name, visitor_email: email };
    }

    const recent = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM donation_chat_messages " +
      "WHERE conversation_id = ? AND sender = 'visitor' AND datetime(created_at) >= datetime('now', '-1 minute')"
    ).bind(conversation.id).first();
    if (Number(recent?.total || 0) >= 6) {
      return json({ success: false, error: "You've sent several messages very quickly. Please wait a moment and try again." }, 429);
    }

    const messageId = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT INTO donation_chat_messages (id, conversation_id, sender, body, created_at) VALUES (?, ?, 'visitor', ?, ?)"
    ).bind(messageId, conversation.id, body, now).run();
    await env.DB.prepare(
      "UPDATE donation_chat_conversations SET status = 'open', updated_at = ? WHERE id = ?"
    ).bind(now, conversation.id).run();

    const notification = {
      title: "New donation support message",
      body: (conversation.visitor_name + ": " + body).slice(0, 170),
      url: "/admin.html#donationChatPanel",
      tag: "wf-donation-chat-" + conversation.id,
      ttl: 86400,
      icon: "/assets/wf-pundit-notification.svg",
      badge: "/assets/wf-pundit-notification.svg"
    };
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(notifyAdminDevices(env, notification).catch(error => console.error("Donation chat admin alert failed:", error)));
    } else {
      await notifyAdminDevices(env, notification).catch(error => console.error("Donation chat admin alert failed:", error));
    }

    return json({
      success: true,
      conversationId: conversation.id,
      message: { id: messageId, sender: "visitor", body, created_at: now }
    });
  } catch (error) {
    console.error("Donation support chat message failed:", error);
    return json({ success: false, error: "We couldn't send your message. Please try again." }, 503);
  }
}
