import { isSiteAdmin, json } from "../_auth.js";

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ success: false, error: "Analytics storage is unavailable." }, 503);
  if (!(await isSiteAdmin(request, env))) return json({ success: false, error: "Administrator access required." }, 403);

  try {
    await env.DB.prepare("DELETE FROM visitor_analytics WHERE visit_date < date('now', '-35 days')").run();
    const today = await env.DB.prepare("SELECT COUNT(*) AS total FROM visitor_analytics WHERE visit_date = date('now')").first();
    const week = await env.DB.prepare("SELECT COUNT(*) AS total FROM visitor_analytics WHERE visit_date >= date('now', '-6 days')").first();
    const month = await env.DB.prepare("SELECT COUNT(*) AS total FROM visitor_analytics WHERE visit_date >= date('now', '-29 days')").first();

    const locations = await env.DB.prepare(`
      SELECT country, COUNT(*) AS visitors FROM visitor_analytics
      WHERE visit_date >= date('now', '-29 days')
      GROUP BY country ORDER BY visitors DESC, country ASC LIMIT 30
    `).all();
    const regions = await env.DB.prepare(`
      SELECT region, country, COUNT(*) AS visitors FROM visitor_analytics
      WHERE visit_date >= date('now', '-29 days')
        AND region IS NOT NULL AND region != '' AND region != 'Unknown'
      GROUP BY region, country
      ORDER BY visitors DESC, region ASC LIMIT 30
    `).all();
    const cities = await env.DB.prepare(`
      SELECT city, region, country, COUNT(*) AS visitors FROM visitor_analytics
      WHERE visit_date >= date('now', '-29 days')
        AND city IS NOT NULL AND city != '' AND city != 'Unknown'
      GROUP BY city, region, country
      ORDER BY visitors DESC, city ASC LIMIT 30
    `).all();
    const daily = await env.DB.prepare(`
      SELECT visit_date, COUNT(*) AS visitors FROM visitor_analytics
      WHERE visit_date >= date('now', '-13 days')
      GROUP BY visit_date ORDER BY visit_date ASC
    `).all();

    const schema = await env.DB.prepare("PRAGMA table_info(visitor_analytics)").all();
    const columnNames = new Set((schema?.results || []).map(column => column.name));
    let devices = { results: [] }, browsers = { results: [] };
    const deviceBreakdownAvailable = columnNames.has("device_type") && columnNames.has("browser");
    const pageViewsAvailable = columnNames.has("page_views");
    let pageViewsToday = 0, pageViewsSevenDays = 0, pageViewsThirtyDays = 0;

    if (pageViewsAvailable) {
      const [todayViews, weekViews, monthViews] = await Promise.all([
        env.DB.prepare("SELECT COALESCE(SUM(page_views), 0) AS total FROM visitor_analytics WHERE visit_date = date('now')").first(),
        env.DB.prepare("SELECT COALESCE(SUM(page_views), 0) AS total FROM visitor_analytics WHERE visit_date >= date('now', '-6 days')").first(),
        env.DB.prepare("SELECT COALESCE(SUM(page_views), 0) AS total FROM visitor_analytics WHERE visit_date >= date('now', '-29 days')").first()
      ]);
      pageViewsToday = Number(todayViews?.total || 0);
      pageViewsSevenDays = Number(weekViews?.total || 0);
      pageViewsThirtyDays = Number(monthViews?.total || 0);
    }

    if (deviceBreakdownAvailable) {
      devices = await env.DB.prepare(`
        SELECT device_type, COUNT(*) AS visitors FROM visitor_analytics
        WHERE visit_date >= date('now', '-29 days')
        GROUP BY device_type ORDER BY visitors DESC, device_type ASC
      `).all();
      browsers = await env.DB.prepare(`
        SELECT browser, COUNT(*) AS visitors FROM visitor_analytics
        WHERE visit_date >= date('now', '-29 days')
        GROUP BY browser ORDER BY visitors DESC, browser ASC LIMIT 8
      `).all();
    }

    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS visitor_page_view_analytics (
        visit_date TEXT NOT NULL,
        page_key TEXT NOT NULL,
        visitor_hash TEXT NOT NULL,
        page_views INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (visit_date, page_key, visitor_hash)
      )
    `).run();
    const pageSchema = await env.DB.prepare("PRAGMA table_info(visitor_page_view_analytics)").all();
    const pageColumns = new Set((pageSchema?.results || []).map(column => column.name));
    for (const [column, definition] of Object.entries({ source: "TEXT NOT NULL DEFAULT 'unknown'", session_hash: "TEXT NOT NULL DEFAULT ''" })) {
      if (pageColumns.has(column)) continue;
      try { await env.DB.prepare(`ALTER TABLE visitor_page_view_analytics ADD COLUMN ${column} ${definition}`).run(); }
      catch (error) {
        const message = String(error?.message || error).toLowerCase();
        if (!message.includes("duplicate column") && !message.includes("already exists")) throw error;
      }
    }
    const pagesToday = await env.DB.prepare(`
      SELECT page_key, SUM(page_views) AS page_views, COUNT(*) AS unique_browsers,
             COUNT(DISTINCT NULLIF(session_hash, '')) AS sessions
      FROM visitor_page_view_analytics
      WHERE visit_date = date('now')
      GROUP BY page_key
      ORDER BY page_views DESC, page_key ASC
      LIMIT 100
    `).all();
    const sourcesToday = await env.DB.prepare(`
      SELECT source, SUM(page_views) AS page_views,
             COUNT(DISTINCT visitor_hash) AS unique_browsers,
             COUNT(DISTINCT NULLIF(session_hash, '')) AS sessions
      FROM visitor_page_view_analytics
      WHERE visit_date = date('now')
      GROUP BY source
      ORDER BY page_views DESC, source ASC
      LIMIT 20
    `).all();

    return json({
      success: true, period: "UTC", retentionDays: 35, deviceBreakdownAvailable, pageViewsAvailable,
      totals: {
        today: Number(today?.total || 0),
        sevenDays: Number(week?.total || 0),
        thirtyDays: Number(month?.total || 0),
        pageViewsToday,
        pageViewsSevenDays,
        pageViewsThirtyDays
      },
      pagesToday: pagesToday?.results || [],
      sourcesToday: sourcesToday?.results || [],
      locations: locations?.results || [],
      regions: regions?.results || [],
      cities: cities?.results || [],
      devices: devices?.results || [],
      browsers: browsers?.results || [],
      daily: daily?.results || []
    });
  } catch (error) {
    console.error("WF Pundit admin analytics read failed:", error);
    return json({ success: false, error: "Unable to load visitor analytics." }, 503);
  }
}
