import { json } from "./_auth.js";
import { ensureNewsletterSubscribersTable } from "./_newsletter.js";

export async function onRequestGet({ request, env }) {
  const expected = String(env.WEEKLY_ROUNDUP_CRON_SECRET || "");
  const supplied = String(request.headers.get("Authorization") || "");

  if (!expected || supplied !== `Bearer ${expected}`) {
    return json({ success: false, error: "Not authorised." }, 401);
  }

  try {
    await ensureNewsletterSubscribersTable(env);

    const url = new URL(request.url);
    const page = Math.max(0, Math.min(100, Number(url.searchParams.get("page") || 0)));
    const pageSize = 100;

    const stories = await env.DB.prepare(`
      SELECT id, slug, title, summary, category, created_at
      FROM articles
      WHERE status = 'published'
        AND created_at >= datetime('now', '-7 days')
      ORDER BY created_at DESC
      LIMIT 12
    `).all();

    const subscribers = await env.DB.prepare(`
      SELECT email, first_name
      FROM newsletter_subscribers
      WHERE status = 'active'
        AND weekly_digest = 1
        AND (paused_until IS NULL OR julianday(paused_until) <= julianday('now'))
      ORDER BY id ASC
      LIMIT ? OFFSET ?
    `).bind(pageSize, page * pageSize).all();

    return json({
      success: true,
      generatedAt: new Date().toISOString(),
      stories: stories.results || [],
      subscribers: subscribers.results || [],
      page,
      pageSize,
      hasMoreSubscribers: (subscribers.results || []).length === pageSize
    });
  } catch (error) {
    console.error("Weekly roundup data error:", error);
    return json({
      success: false,
      error: "Unable to prepare weekly roundup data."
    }, 500);
  }
}
