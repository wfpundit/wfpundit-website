import { adminAuthorised, json, readJson, validOrigin } from "../_auth.js";
import { ensureVisitorPushSubscriptions, sendVisitorPushBroadcast } from "../_visitor-push.js";

function safeInternalPath(value) {
  const raw = String(value || "/").trim();
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.length > 1200) return null;
  try {
    const parsed = new URL(raw, "https://www.wfpundit.uk");
    if (parsed.origin !== "https://www.wfpundit.uk") return null;
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return null;
  }
}

export async function onRequestGet({ request, env }) {
  if (!env.DB || !(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Administrator access required." }, 403);
  }
  try {
    await ensureVisitorPushSubscriptions(env);
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS admin_push_subscriptions (id INTEGER PRIMARY KEY AUTOINCREMENT, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`).run();
    const eligible = " FROM visitor_push_subscriptions v WHERE NOT EXISTS (SELECT 1 FROM admin_push_subscriptions a WHERE a.endpoint = v.endpoint)";
    const count = await env.DB.prepare("SELECT COUNT(*) AS total" + eligible).first();
    const countries = await env.DB.prepare(`
      SELECT COALESCE(NULLIF(v.country_name, ''), 'Country unavailable') AS country,
             COALESCE(NULLIF(v.region_name, ''), 'Region unavailable') AS region,
             COALESCE(NULLIF(v.city_name, ''), 'Location unavailable') AS city,
             COUNT(*) AS subscribers
      FROM visitor_push_subscriptions v
      WHERE NOT EXISTS (SELECT 1 FROM admin_push_subscriptions a WHERE a.endpoint = v.endpoint)
      GROUP BY country, region, city
      ORDER BY subscribers DESC, country COLLATE NOCASE ASC, region COLLATE NOCASE ASC, city COLLATE NOCASE ASC LIMIT 200
    `).all();
    return json({
      success: true,
      configured: Boolean(env.WEB_PUSH_PUBLIC_KEY && env.WEB_PUSH_PRIVATE_KEY),
      subscriberCount: Number(count?.total || 0),
      locationCounts: (countries.results || []).map(row => ({ country: String(row.country || "Country unavailable"), region: String(row.region || "Region unavailable"), city: String(row.city || "Location unavailable"), subscribers: Number(row.subscribers || 0) }))
    });
  } catch (error) {
    console.error("WF Pundit visitor push count failed:", error);
    return json({ success: false, error: "Unable to load visitor notification settings." }, 503);
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.DB || !validOrigin(request) || !(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Administrator access required." }, 403);
  }
  let body;
  try { body = await readJson(request); }
  catch { return json({ success: false, error: "Invalid notification message." }, 400); }

  const title = String(body.title || "").trim();
  const message = String(body.message || "").trim();
  const url = safeInternalPath(body.url);
  if (!title || title.length > 90 || !message || message.length > 220 || !url) {
    return json({
      success: false,
      error: "Add a headline (up to 90 characters), message (up to 220 characters) and a valid WF Pundit link."
    }, 400);
  }
  if (!env.WEB_PUSH_PUBLIC_KEY || !env.WEB_PUSH_PRIVATE_KEY) {
    return json({ success: false, error: "Configure the secure Web Push keys in Cloudflare first." }, 503);
  }

  try {
    const result = await sendVisitorPushBroadcast(env, {
      title,
      body: message,
      url,
      tag: "wf-pundit-editorial-" + Date.now(),
      ttl: 86400,
      icon: "/assets/wf-pundit-notification.svg",
      badge: "/assets/wf-pundit-notification.svg"
    });
    return json({
      success: true,
      sent: result.sent,
      failed: result.failed,
      removed: result.removed,
      total: result.total || 0,
      message: result.total
        ? "Notification sent to " + result.sent + " of " + result.total + " subscribed browsers."
        : "There are no visitor browsers subscribed yet."
    });
  } catch (error) {
    console.error("WF Pundit editorial push broadcast failed:", error);
    return json({ success: false, error: "Unable to send the visitor notification." }, 503);
  }
}
