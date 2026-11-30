import { isSiteAdmin, json } from "../_auth.js";

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ success: false, error: "Analytics storage is unavailable." }, 503);
  if (!(await isSiteAdmin(request, env))) {
    return json({ success: false, error: "Administrator access required." }, 403);
  }

  try {
    await env.DB.prepare("DELETE FROM visitor_analytics WHERE visit_date < date('now', '-35 days')").run();

    const today = await env.DB.prepare(`
      SELECT COUNT(*) AS total FROM visitor_analytics
      WHERE visit_date = date('now')
    `).first();

    const week = await env.DB.prepare(`
      SELECT COUNT(*) AS total FROM visitor_analytics
      WHERE visit_date >= date('now', '-6 days')
    `).first();

    const month = await env.DB.prepare(`
      SELECT COUNT(*) AS total FROM visitor_analytics
      WHERE visit_date >= date('now', '-29 days')
    `).first();

    await env.DB.prepare("UPDATE visitor_analytics SET region = 'Unknown', city = 'Unknown' WHERE region != 'Unknown' OR city != 'Unknown'").run();

    const locations = await env.DB.prepare(`
      SELECT country, COUNT(*) AS visitors
      FROM visitor_analytics
      WHERE visit_date >= date('now', '-29 days')
      GROUP BY country
      HAVING COUNT(*) >= 1
      ORDER BY visitors DESC, country ASC
      LIMIT 30
    `).all();

    const daily = await env.DB.prepare(`
      SELECT visit_date, COUNT(*) AS visitors
      FROM visitor_analytics
      WHERE visit_date >= date('now', '-13 days')
      GROUP BY visit_date
      ORDER BY visit_date ASC
    `).all();

    return json({
      success: true,
      period: "UTC",
      retentionDays: 35,
      totals: {
        today: Number(today?.total || 0),
        sevenDays: Number(week?.total || 0),
        thirtyDays: Number(month?.total || 0)
      },
      locations: locations?.results || [],
      daily: daily?.results || []
    });
  } catch (error) {
    console.error("WF Pundit admin analytics read failed:", error);
    return json({ success: false, error: "Unable to load visitor analytics." }, 503);
  }
}
