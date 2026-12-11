import { isSiteAdmin, json } from "../_auth.js";

async function ensureArticleViewTable(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS article_view_analytics (
      visit_date TEXT NOT NULL,
      article_id INTEGER NOT NULL,
      visitor_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (visit_date, article_id, visitor_hash)
    )
  `).run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_article_view_analytics_article_date ON article_view_analytics (article_id, visit_date)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_article_view_analytics_date ON article_view_analytics (visit_date)").run();
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ success: false, error: "Analytics storage is unavailable." }, 503);
  if (!(await isSiteAdmin(request, env))) return json({ success: false, error: "Administrator access required." }, 403);

  try {
    await ensureArticleViewTable(env);
    const [lifetime, week, month, published, articles] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS total FROM article_view_analytics").first(),
      env.DB.prepare("SELECT COUNT(*) AS total FROM article_view_analytics WHERE visit_date >= date('now', '-6 days')").first(),
      env.DB.prepare("SELECT COUNT(*) AS total FROM article_view_analytics WHERE visit_date >= date('now', '-29 days')").first(),
      env.DB.prepare("SELECT COUNT(*) AS total FROM articles WHERE status = 'published'").first(),
      env.DB.prepare(`
        SELECT
          a.id, a.title, a.slug, a.created_at,
          COUNT(v.article_id) AS views,
          SUM(CASE WHEN v.visit_date >= date('now', '-6 days') THEN 1 ELSE 0 END) AS views_7d,
          SUM(CASE WHEN v.visit_date >= date('now', '-29 days') THEN 1 ELSE 0 END) AS views_30d
        FROM articles a
        LEFT JOIN article_view_analytics v ON v.article_id = a.id
        WHERE a.status = 'published'
        GROUP BY a.id, a.title, a.slug, a.created_at
        ORDER BY views DESC, a.created_at DESC
      `).all()
    ]);

    return json({
      success: true,
      countingMethod: "one browser per article per UTC day",
      trackingStarted: "after-deployment",
      totals: {
        lifetime: Number(lifetime?.total || 0),
        sevenDays: Number(week?.total || 0),
        thirtyDays: Number(month?.total || 0),
        publishedArticles: Number(published?.total || 0)
      },
      articles: (articles?.results || []).map(item => ({
        id: Number(item.id),
        title: String(item.title || "Untitled article"),
        slug: String(item.slug || ""),
        created_at: item.created_at || "",
        views: Number(item.views || 0),
        views_7d: Number(item.views_7d || 0),
        views_30d: Number(item.views_30d || 0)
      }))
    });
  } catch (error) {
    console.error("WF Pundit article analytics read failed:", error);
    return json({ success: false, error: "Unable to load article performance." }, 503);
  }
}
