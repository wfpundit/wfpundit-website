import { adminAuthorised, json } from "../_auth.js";
import { ensureNewsletterSubscribersTable } from "../_newsletter.js";

function ukWeekKey(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const date = new Date(Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day)
  ));
  if (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
  const day = date.getUTCDay();
  date.setUTCDate(date.getUTCDate() - ((day + 6) % 7));
  return date.toISOString().slice(0, 10);
}

async function ensureControlTable(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS weekly_roundup_control (
      week_key TEXT PRIMARY KEY,
      preview_sent_at TEXT,
      approved_at TEXT,
      sent_at TEXT,
      updated_at TEXT NOT NULL
    )
  `).run();
}

export async function onRequestGet({ request, env }) {
  if (!(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Unauthorised." }, 401);
  }
  if (!env.DB) {
    return json({ success: false, error: "The production database is not available." }, 503);
  }

  try {
    await ensureNewsletterSubscribersTable(env);
    await ensureControlTable(env);
    const weekKey = ukWeekKey();
    const [control, subscribers, stories] = await Promise.all([
      env.DB.prepare(`
        SELECT preview_sent_at, approved_at, sent_at
        FROM weekly_roundup_control WHERE week_key = ? LIMIT 1
      `).bind(weekKey).first(),
      env.DB.prepare(`
        SELECT COUNT(*) AS total
        FROM newsletter_subscribers
        WHERE status = 'active' AND weekly_digest = 1
          AND (paused_until IS NULL OR julianday(paused_until) <= julianday('now'))
      `).first(),
      env.DB.prepare(`
        SELECT COUNT(*) AS total
        FROM articles
        WHERE status = 'published' AND created_at >= datetime('now', '-7 days')
      `).first()
    ]);

    return json({
      success: true,
      weekKey,
      previewSentAt: control?.preview_sent_at || null,
      approvedAt: control?.approved_at || null,
      sentAt: control?.sent_at || null,
      eligibleSubscribers: Number(subscribers?.total || 0),
      publishedStories: Number(stories?.total || 0),
      previewRecipient: "support@wfpundit.uk",
      previewTime: "Sunday 18:00 Europe/London (automatic private preview)",
      sendTime: "Monday 09:00 Europe/London",
      approvalRequired: true
    });
  } catch (error) {
    console.error("Admin weekly roundup status failed:", error);
    return json({ success: false, error: "Unable to load weekly roundup status." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Unauthorised." }, 401);
  }
  if (!env.WEEKLY_ROUNDUP_CRON_SECRET) {
    return json({
      success: false,
      error: "Weekly roundup controls are not connected. Check the production WEEKLY_ROUNDUP_CRON_SECRET setting."
    }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ success: false, error: "Please submit the preview request again." }, 400);
  }

  const isDesignTest = body?.action === "send-design-test";
  if (body?.action !== "send-preview" && !isDesignTest) {
    return json({ success: false, error: "Unsupported weekly roundup action." }, 400);
  }

  try {
    const endpoint = new URL("/api/weekly-roundup-preview", request.url);
    const response = await fetch(endpoint.toString(), {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + env.WEEKLY_ROUNDUP_CRON_SECRET,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ trigger: isDesignTest ? "design-test" : "admin-dashboard" })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) {
      return json({
        success: false,
        error: result.error || "The weekly roundup preview could not be generated."
      }, response.status || 502);
    }
    return json({
      success: true,
      alreadyPreviewed: Boolean(result.alreadyPreviewed),
      previewSent: Boolean(result.previewSent),
      designTestSent: Boolean(result.designTestSent),
      weekKey: result.weekKey,
      articles: Number(result.articles || 0),
      recipient: result.recipient || "support@wfpundit.uk",
      message: result.designTestSent
        ? "The updated design test has been emailed to support@wfpundit.uk. It did not change the weekly preview status or send to subscribers."
        : result.alreadyPreviewed
          ? "A preview has already been generated for this week's edition. Check your WF Pundit Support inbox."
          : "The private preview has been emailed to support@wfpundit.uk. It has not been sent to subscribers."
    });
  } catch (error) {
    console.error("Admin weekly roundup preview request failed:", error);
    return json({ success: false, error: "The weekly roundup preview could not be generated." }, 502);
  }
}
