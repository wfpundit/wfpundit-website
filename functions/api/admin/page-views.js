import { isSiteAdmin, json } from "../_auth.js";

async function ensurePageViewMetadata(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS visitor_page_view_analytics (
      visit_date TEXT NOT NULL,
      page_key TEXT NOT NULL,
      visitor_hash TEXT NOT NULL,
      page_views INTEGER NOT NULL DEFAULT 0,
      country TEXT NOT NULL DEFAULT 'Unknown',
      region TEXT NOT NULL DEFAULT 'Unknown',
      city TEXT NOT NULL DEFAULT 'Unknown',
      device_type TEXT NOT NULL DEFAULT 'Unknown',
      browser TEXT NOT NULL DEFAULT 'Unknown',
      last_seen TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (visit_date, page_key, visitor_hash)
    )
  `).run();

  const schema = await env.DB.prepare("PRAGMA table_info(visitor_page_view_analytics)").all();
  const columns = new Set((schema?.results || []).map(column => column.name));
  for (const [column, definition] of Object.entries({
    country: "TEXT NOT NULL DEFAULT 'Unknown'",
    region: "TEXT NOT NULL DEFAULT 'Unknown'",
    city: "TEXT NOT NULL DEFAULT 'Unknown'",
    device_type: "TEXT NOT NULL DEFAULT 'Unknown'",
    browser: "TEXT NOT NULL DEFAULT 'Unknown'",
    last_seen: "TEXT NOT NULL DEFAULT ''"
  })) {
    if (columns.has(column)) continue;
    try {
      await env.DB.prepare(`ALTER TABLE visitor_page_view_analytics ADD COLUMN ${column} ${definition}`).run();
    } catch (error) {
      const message = String(error?.message || error).toLowerCase();
      if (!message.includes("duplicate column") && !message.includes("already exists")) throw error;
    }
  }
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ success: false, error: "Analytics storage is unavailable." }, 503);
  if (!(await isSiteAdmin(request, env))) {
    return json({ success: false, error: "Administrator access required." }, 403);
  }

  try {
    const url = new URL(request.url);
    const rawPage = String(url.searchParams.get("page") || "/").trim();
    if (!rawPage.startsWith("/") || rawPage.startsWith("//") || rawPage.length > 240) {
      return json({ success: false, error: "Invalid page path." }, 400);
    }

    const parsedPage = new URL(rawPage, url.origin);
    if (parsedPage.origin !== url.origin) return json({ success: false, error: "Invalid page path." }, 400);

    let pageKey = parsedPage.pathname || "/";
    if (/^\/article(?:\.html)?\/?$/i.test(pageKey)) {
      const slug = String(parsedPage.searchParams.get("slug") || "").trim();
      const id = String(parsedPage.searchParams.get("id") || "").trim();
      if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug) && slug.length <= 180) {
        pageKey += "?slug=" + slug;
      } else if (/^\d{1,12}$/.test(id)) {
        pageKey += "?id=" + id;
      }
    }

    await ensurePageViewMetadata(env);
    const totals = await env.DB.prepare(`
      SELECT COALESCE(SUM(page_views), 0) AS page_views,
             COUNT(*) AS unique_browsers
      FROM visitor_page_view_analytics
      WHERE visit_date = date('now') AND page_key = ?
    `).bind(pageKey).first();

    const visitors = await env.DB.prepare(`
      SELECT city, region, country, device_type, browser,
             page_views, last_seen
      FROM visitor_page_view_analytics
      WHERE visit_date = date('now') AND page_key = ?
      ORDER BY last_seen DESC, page_views DESC
      LIMIT 100
    `).bind(pageKey).all();

    return json({
      success: true,
      page: pageKey,
      pageViews: Number(totals?.page_views || 0),
      uniqueBrowsers: Number(totals?.unique_browsers || 0),
      visitors: (visitors?.results || []).map(row => ({
        city: String(row.city || "Unknown"),
        region: String(row.region || "Unknown"),
        country: String(row.country || "Unknown"),
        device: String(row.device_type || "Unknown"),
        browser: String(row.browser || "Unknown"),
        pageViews: Number(row.page_views || 0),
        lastSeen: String(row.last_seen || "")
      })),
      period: "UTC"
    });
  } catch (error) {
    console.error("WF Pundit admin page-view lookup failed:", error);
    return json({ success: false, error: "Unable to load page views." }, 503);
  }
}