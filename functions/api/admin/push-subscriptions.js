import { adminAuthorised, json, readJson, validOrigin } from "../_auth.js";
import { sendWebPush } from "../_webpush.js";
import { ensureVisitorPushSubscriptions } from "../_visitor-push.js";

async function ensureSubscriptionsTable(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS admin_push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
}

export async function onRequestGet({ request, env }) {
  if (!env.DB || !(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Administrator access required." }, 403);
  }
  try {
    await ensureSubscriptionsTable(env);
    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM admin_push_subscriptions").first();
    return json({
      success: true,
      publicKey: env.WEB_PUSH_PUBLIC_KEY || "",
      configured: Boolean(env.WEB_PUSH_PUBLIC_KEY && env.WEB_PUSH_PRIVATE_KEY),
      deviceCount: Number(count?.total || 0)
    });
  } catch (error) {
    console.error("WF Pundit push settings read failed:", error);
    return json({ success: false, error: "Unable to load push notification settings." }, 503);
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.DB || !validOrigin(request) || !(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Administrator access required." }, 403);
  }
  let body;
  try { body = await readJson(request); }
  catch { return json({ success: false, error: "Invalid notification request." }, 400); }

  try {
    await ensureSubscriptionsTable(env);
    const action = String(body.action || "");
    if (action === "subscribe") {
      const endpoint = String(body.endpoint || "");
      const p256dh = String(body.keys?.p256dh || "");
      const auth = String(body.keys?.auth || "");
      let parsed;
      try { parsed = new URL(endpoint); } catch { return json({ success: false, error: "Invalid browser push endpoint." }, 400); }
      if (parsed.protocol !== "https:" || endpoint.length > 2048 || p256dh.length > 200 || auth.length > 100) {
        return json({ success: false, error: "Invalid browser push subscription." }, 400);
      }
      if (!env.WEB_PUSH_PUBLIC_KEY || !env.WEB_PUSH_PRIVATE_KEY) {
        return json({ success: false, error: "Push notifications are not configured on the website yet." }, 503);
      }
      await ensureVisitorPushSubscriptions(env);
      await env.DB.prepare("DELETE FROM visitor_push_subscriptions WHERE endpoint = ?").bind(endpoint).run();
      await env.DB.prepare(`
        INSERT INTO admin_push_subscriptions (endpoint, p256dh, auth, last_seen_at)
        VALUES (?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, last_seen_at = CURRENT_TIMESTAMP
      `).bind(endpoint, p256dh, auth).run();
      return json({ success: true, message: "This device is now subscribed to WF Pundit visitor alerts." });
    }

    if (action === "unsubscribe") {
      const endpoint = String(body.endpoint || "");
      if (endpoint) await env.DB.prepare("DELETE FROM admin_push_subscriptions WHERE endpoint = ?").bind(endpoint).run();
      return json({ success: true, message: "Visitor alerts have been disabled for this device." });
    }

    if (action === "test") {
      if (!env.WEB_PUSH_PUBLIC_KEY || !env.WEB_PUSH_PRIVATE_KEY) {
        return json({ success: false, error: "Add the Web Push keys to Cloudflare before sending a test." }, 503);
      }
      const endpoint = String(body.endpoint || "");
      const row = await env.DB.prepare("SELECT endpoint, p256dh, auth FROM admin_push_subscriptions WHERE endpoint = ? LIMIT 1").bind(endpoint).first();
      if (!row) return json({ success: false, error: "This device is not subscribed yet." }, 404);
      const result = await sendWebPush({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, {
        title: "WF Pundit notifications are working",
        body: "Your Android device is ready to receive new visitor alerts.",
        url: "/admin.html",
        tag: "wf-pundit-push-test"
      }, env);
      if (!result.ok) return json({ success: false, error: "The push service returned HTTP " + result.status + "." }, 502);
      return json({ success: true, message: "Test notification sent to this device." });
    }
    return json({ success: false, error: "Unknown notification action." }, 400);
  } catch (error) {
    console.error("WF Pundit push subscription action failed:", error);
    return json({ success: false, error: "Unable to update notification settings." }, 503);
  }
}
