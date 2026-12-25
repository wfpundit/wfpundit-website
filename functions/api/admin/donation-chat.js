import { adminAuthorised, json, readJson, validOrigin } from "../_auth.js";
import { ensureDonationChatTables } from "../donation-chat.js";

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

async function sendReplyEmail(env, conversation, message) {
  if (!env.RESEND_API_KEY) return false;
  const safeName = escapeHtml(conversation.visitor_name);
  const safeMessage = escapeHtml(message).replace(/\n/g, "<br>");
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + env.RESEND_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: "WF Pundit Support <support@wfpundit.uk>",
        to: [conversation.visitor_email],
        reply_to: "support@wfpundit.uk",
        subject: "WF Pundit has replied to your donation support message",
        html: "<!doctype html><html><body style=\"margin:0;padding:28px 14px;background:#f2f5f9;font-family:Arial,sans-serif;color:#24364d\">" +
          "<main style=\"max-width:600px;margin:auto;padding:28px;background:#fff;border:1px solid #dbe5f0;border-radius:12px\">" +
          "<div style=\"font-size:20px;font-weight:800;color:#16375c\">WF PUNDIT · READER SUPPORT</div>" +
          "<p>Hello " + safeName + ",</p><p>Our team has replied to your donation support conversation:</p>" +
          "<blockquote style=\"margin:16px 0;padding:15px;border-left:3px solid #3b82f6;background:#f2f6fc;line-height:1.7\">" + safeMessage + "</blockquote>" +
          "<p>To continue the conversation, return to the same browser and device you used to contact us:</p>" +
          "<p><a href=\"https://www.wfpundit.uk/support\" style=\"color:#2469b8;font-weight:700\">Open WF Pundit Support</a></p>" +
          "<p style=\"color:#66788c;font-size:12px\">WF Pundit Support · support@wfpundit.uk</p></main></body></html>",
        text: "Hello " + conversation.visitor_name + ",\n\nOur team has replied to your donation support conversation:\n\n" +
          message + "\n\nTo continue the conversation, return to the same browser and device you used to contact us:\n" +
          "https://www.wfpundit.uk/support\n\nWF Pundit Support\nsupport@wfpundit.uk"
      })
    });
    if (!response.ok) {
      console.error("Donation support reply email failed:", response.status, (await response.text()).slice(0, 300));
      return false;
    }
    return true;
  } catch (error) {
    console.error("Donation support reply email error:", error);
    return false;
  }
}

export async function onRequestGet({ request, env }) {
  if (!(await adminAuthorised(request, env))) return json({ success: false, error: "Administrator access required." }, 403);
  if (!env.DB) return json({ success: false, error: "Support chat storage is unavailable." }, 503);
  try {
    await ensureDonationChatTables(env);
    const url = new URL(request.url);
    const id = String(url.searchParams.get("id") || "").trim();

    if (id) {
      const conversation = await env.DB.prepare(
        "SELECT id, visitor_name, visitor_email, source_page, status, created_at, updated_at " +
        "FROM donation_chat_conversations WHERE id = ? LIMIT 1"
      ).bind(id).first();
      if (!conversation) return json({ success: false, error: "Conversation not found." }, 404);
      await env.DB.prepare(
        "UPDATE donation_chat_messages SET read_at = COALESCE(read_at, ?) " +
        "WHERE conversation_id = ? AND sender = 'visitor'"
      ).bind(new Date().toISOString(), id).run();
      const messages = await env.DB.prepare(
        "SELECT id, sender, body, created_at FROM donation_chat_messages " +
        "WHERE conversation_id = ? ORDER BY created_at ASC LIMIT 120"
      ).bind(id).all();
      return json({ success: true, conversation, messages: messages.results || [] });
    }

    const result = await env.DB.prepare(
      "SELECT c.id, c.visitor_name, c.visitor_email, c.source_page, c.status, c.created_at, c.updated_at, " +
      "(SELECT m.body FROM donation_chat_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message, " +
      "(SELECT COUNT(*) FROM donation_chat_messages u WHERE u.conversation_id = c.id AND u.sender = 'visitor' AND u.read_at IS NULL) AS unread_count " +
      "FROM donation_chat_conversations c ORDER BY c.updated_at DESC LIMIT 100"
    ).all();
    return json({ success: true, conversations: result.results || [] });
  } catch (error) {
    console.error("Admin donation chat read failed:", error);
    return json({ success: false, error: "Unable to load donation support conversations." }, 503);
  }
}

export async function onRequestPost({ request, env }) {
  if (!validOrigin(request) || !(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Administrator access required." }, 403);
  }
  if (!env.DB) return json({ success: false, error: "Support chat storage is unavailable." }, 503);
  let data;
  try { data = await readJson(request); }
  catch { return json({ success: false, error: "Please submit the action again." }, 400); }

  const action = String(data.action || "");
  const id = String(data.id || "").trim();
  if (!id || id.length > 80) return json({ success: false, error: "Select a conversation first." }, 400);

  try {
    await ensureDonationChatTables(env);
    const conversation = await env.DB.prepare(
      "SELECT id, visitor_name, visitor_email, status FROM donation_chat_conversations WHERE id = ? LIMIT 1"
    ).bind(id).first();
    if (!conversation) return json({ success: false, error: "Conversation not found." }, 404);

    if (action === "resolve" || action === "reopen") {
      const status = action === "resolve" ? "resolved" : "open";
      await env.DB.prepare("UPDATE donation_chat_conversations SET status = ?, updated_at = ? WHERE id = ?")
        .bind(status, new Date().toISOString(), id).run();
      return json({ success: true, status });
    }

    if (action !== "reply") return json({ success: false, error: "Unknown support chat action." }, 400);
    const message = typeof data.message === "string" ? data.message.trim() : "";
    if (!message || message.length > 2000) return json({ success: false, error: "Write a reply of up to 2,000 characters." }, 400);

    const now = new Date().toISOString();
    const messageId = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT INTO donation_chat_messages (id, conversation_id, sender, body, created_at) VALUES (?, ?, 'admin', ?, ?)"
    ).bind(messageId, id, message, now).run();
    await env.DB.prepare(
      "UPDATE donation_chat_conversations SET status = 'open', updated_at = ? WHERE id = ?"
    ).bind(now, id).run();

    const emailSent = await sendReplyEmail(env, conversation, message);
    return json({
      success: true,
      emailSent,
      message: { id: messageId, sender: "admin", body: message, created_at: now }
    });
  } catch (error) {
    console.error("Admin donation chat action failed:", error);
    return json({ success: false, error: "We couldn't complete that support chat action." }, 503);
  }
}
