import { isSiteAdmin, json } from "../_auth.js";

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

    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS visitor_page_view_analytics (
        visit_date TEXT NOT NULL,
        page_key TEXT NOT NULL,
        visitor_hash TEXT NOT NULL,
        page_views INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (visit_date, page_key, visitor_hash)
      )
    `).run();

    const totals = await env.DB.prepare(`
      SELECT COALESCE(SUM(page_views), 0) AS page_views,
             COUNT(*) AS unique_browsers
      FROM visitor_page_view_analytics
      WHERE visit_date = date('now') AND page_key = ?
    `).bind(pageKey).first();

    return json({
      success: true,
      page: pageKey,
      pageViews: Number(totals?.page_views || 0),
      uniqueBrowsers: Number(totals?.unique_browsers || 0),
      period: "UTC"
    });
  } catch (error) {
    console.error("WF Pundit admin page-view lookup failed:", error);
    return json({ success: false, error: "Unable to load page views." }, 503);
  }
}
