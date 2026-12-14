import { sendWebPush } from "./_webpush.js";

export async function ensureVisitorPushSubscriptions(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS visitor_push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      country_code TEXT,
      country_name TEXT,
      region_name TEXT,
      city_name TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS admin_push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL, auth TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
  for (const column of ["country_code TEXT", "country_name TEXT", "region_name TEXT", "city_name TEXT"]) {
    try {
      await env.DB.prepare("ALTER TABLE visitor_push_subscriptions ADD COLUMN " + column).run();
    } catch (error) {
      if (!/duplicate column name/i.test(String(error?.message || error))) throw error;
    }
  }
}

export async function saveVisitorPushSubscription(env, subscription) {
  await ensureVisitorPushSubscriptions(env);
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS admin_push_subscriptions (id INTEGER PRIMARY KEY AUTOINCREMENT, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`).run();
  const adminDevice = await env.DB.prepare("SELECT 1 AS found FROM admin_push_subscriptions WHERE endpoint = ? LIMIT 1").bind(subscription.endpoint).first();
  if (adminDevice) return false;
  await env.DB.prepare(`
    INSERT INTO visitor_push_subscriptions
      (endpoint, p256dh, auth, country_code, country_name, region_name, city_name, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(endpoint) DO UPDATE SET
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      country_code = excluded.country_code,
      country_name = excluded.country_name,
      region_name = excluded.region_name,
      city_name = excluded.city_name,
      last_seen_at = CURRENT_TIMESTAMP
  `).bind(
    subscription.endpoint,
    subscription.keys.p256dh,
    subscription.keys.auth,
    subscription.countryCode || null,
    subscription.countryName || null,
    subscription.regionName || null,
    subscription.cityName || null
  ).run();
  return true;
}

export async function removeVisitorPushSubscription(env, endpoint) {
  await ensureVisitorPushSubscriptions(env);
  await env.DB.prepare("DELETE FROM visitor_push_subscriptions WHERE endpoint = ?")
    .bind(endpoint).run();
  await env.DB.prepare("DELETE FROM admin_push_subscriptions WHERE endpoint = ?")
    .bind(endpoint).run();
}

export async function notifyVisitorPushSubscribers(env, article) {
  if (!env.DB || !env.WEB_PUSH_PUBLIC_KEY || !env.WEB_PUSH_PRIVATE_KEY) {
    return { skipped: true, reason: "push_not_configured" };
  }

  await ensureVisitorPushSubscriptions(env);
  const rows = await env.DB.prepare(
    `SELECT id, endpoint, p256dh, auth FROM visitor_push_subscriptions
     UNION ALL
     SELECT id, endpoint, p256dh, auth FROM admin_push_subscriptions
     ORDER BY id ASC`
  ).all();
  const subscribers = rows.results || [];
  if (!subscribers.length) return { sent: 0, failed: 0, removed: 0 };

  const slug = String(article.slug || "").trim();
  const articleUrl = slug
    ? "https://www.wfpundit.uk/article?slug=" + encodeURIComponent(slug)
    : "https://www.wfpundit.uk/article?id=" + encodeURIComponent(article.id);
  const summary = String(article.summary || "").replace(/\s+/g, " ").trim();
  const payload = {
    title: String(article.title || "New story on WF Pundit").slice(0, 90),
    body: (summary || "A new women's football story is now available on WF Pundit.").slice(0, 220),
    url: articleUrl,
    tag: "wf-pundit-article-" + String(article.id || Date.now()),
    ttl: 86400,
    icon: "/assets/wf-pundit-notification.svg",
    badge: "/assets/wf-pundit-notification.svg"
  };

  let sent = 0, failed = 0, removed = 0;
  for (let offset = 0; offset < subscribers.length; offset += 20) {
    const batch = subscribers.slice(offset, offset + 20);
    await Promise.all(batch.map(async row => {
      try {
        const result = await sendWebPush({
          endpoint: row.endpoint,
          keys: { p256dh: row.p256dh, auth: row.auth }
        }, payload, env);
        if (result.status === 404 || result.status === 410) {
          await removeVisitorPushSubscription(env, row.endpoint);
          removed++;
        } else if (result.ok) {
          sent++;
        } else {
          failed++;
          console.warn("WF Pundit visitor push returned HTTP", result.status);
        }
      } catch (error) {
        failed++;
        console.error("WF Pundit visitor push failed:", error);
      }
    }));
  }
  return { sent, failed, removed };
}

export async function sendVisitorPushBroadcast(env, payload) {
  if (!env.DB || !env.WEB_PUSH_PUBLIC_KEY || !env.WEB_PUSH_PRIVATE_KEY) {
    return { sent: 0, failed: 0, removed: 0, skipped: true };
  }
  await ensureVisitorPushSubscriptions(env);
  const rows = await env.DB.prepare(
    `SELECT id, endpoint, p256dh, auth FROM visitor_push_subscriptions
     UNION ALL
     SELECT id, endpoint, p256dh, auth FROM admin_push_subscriptions
     ORDER BY id ASC`
  ).all();
  const subscribers = rows.results || [];
  let sent = 0, failed = 0, removed = 0;
  for (let offset = 0; offset < subscribers.length; offset += 20) {
    const batch = subscribers.slice(offset, offset + 20);
    await Promise.all(batch.map(async row => {
      try {
        const result = await sendWebPush({
          endpoint: row.endpoint,
          keys: { p256dh: row.p256dh, auth: row.auth }
        }, payload, env);
        if (result.status === 404 || result.status === 410) {
          await removeVisitorPushSubscription(env, row.endpoint);
          removed++;
        } else if (result.ok) {
          sent++;
        } else {
          failed++;
          console.warn("WF Pundit visitor broadcast returned HTTP", result.status);
        }
      } catch (error) {
        failed++;
        console.error("WF Pundit visitor broadcast failed:", error);
      }
    }));
  }
  return { sent, failed, removed, total: subscribers.length };
}
