import { json } from "./_auth.js";
import { buildFeedbackSection } from "./_email-feedback.js";
import { matchesNewsletterArticle } from "./_newsletter.js";
import { ensureNewsletterSubscribersTable } from "./_newsletter.js";

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function plainText(value = "") {
  return String(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function articleSummary(article) {
  const summary = plainText(article.summary || "");
  if (summary) return summary.length > 360 ? summary.slice(0, 357).trimEnd() + "…" : summary;

  const content = plainText(article.content || "");
  if (!content) return "Read the full story on WF Pundit.";
  const sentences = content.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [content];
  let excerpt = "";
  for (const sentence of sentences) {
    const next = (excerpt + " " + sentence.trim()).trim();
    if (next.length > 360) break;
    excerpt = next;
    if (excerpt.length >= 180) break;
  }
  if (!excerpt) excerpt = content.slice(0, 357).trimEnd();
  return excerpt.length > 360 ? excerpt.slice(0, 357).trimEnd() + "…" : excerpt;
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function createUnsubscribeToken(email, env) {
  const secret = env.NEWSLETTER_UNSUBSCRIBE_SECRET || env.BREVO_API_KEY;
  if (!secret) throw new Error("Newsletter unsubscribe signing is not configured.");

  const payload = base64Url(new TextEncoder().encode(JSON.stringify({
    email,
    exp: Math.floor(Date.now() / 1000) + 31536000
  })));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload)
  );
  return payload + "." + base64Url(new Uint8Array(signature));
}

function ukWeekKey(now) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const monday = new Date(Date.UTC(
    Number(values.year), Number(values.month) - 1, Number(values.day)
  ));
  const day = monday.getUTCDay();
  monday.setUTCDate(monday.getUTCDate() - ((day + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

function getWeekWindow(now) {
  const end = new Date(now);
  const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const monday = new Date(Date.UTC(
    now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()
  ));
  const day = monday.getUTCDay();
  monday.setUTCDate(monday.getUTCDate() - ((day + 6) % 7));
  return {
    start: start.toISOString(),
    end: end.toISOString(),
    weekKey: monday.toISOString().slice(0, 10)
  };
}

function dateLabel(start, end) {
  const options = { day: "numeric", month: "short", timeZone: "UTC" };
  const left = new Intl.DateTimeFormat("en-GB", options).format(new Date(start));
  const right = new Intl.DateTimeFormat("en-GB", {
    ...options, year: "numeric"
  }).format(new Date(end));
  return left + " – " + right;
}

function safeImageUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function buildArticleUrl(article, siteUrl) {
  const slug = String(article.slug || "").trim();
  const path = slug
    ? "/article?slug=" + encodeURIComponent(slug)
    : "/article?id=" + encodeURIComponent(article.id);
  return siteUrl + path;
}

function buildDigestHtml(articles, period, unsubscribeUrl, siteUrl) {
  const cards = articles.map(article => {
    const title = escapeHtml(article.title || "Women's football story");
    const summary = escapeHtml(articleSummary(article));
    const category = escapeHtml(article.category || "Women's Football");
    const image = safeImageUrl(article.image_url);
    const link = buildArticleUrl(article, siteUrl);
    return `
      <tr><td style="padding:0 0 18px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e4eaf2;border-radius:13px;overflow:hidden;background:#fff">
          ${image ? `<tr><td><a href="${escapeHtml(link)}"><img src="${escapeHtml(image)}" alt="" width="560" style="display:block;width:100%;max-width:560px;height:auto"></a></td></tr>` : ""}
          <tr><td style="padding:18px 19px">
            <div style="font-size:10px;letter-spacing:1.2px;text-transform:uppercase;font-weight:bold;color:#2878dc">${category}</div>
            <h2 style="font-size:18px;line-height:1.4;margin:8px 0;color:#172033">${title}</h2>
            <p style="font-size:14px;line-height:1.7;color:#526078;margin:0 0 13px">${summary}</p>
            <a href="${escapeHtml(link)}" style="display:inline-block;background:linear-gradient(110deg,#1b9fc5,#1769e8);color:#fff;text-decoration:none;font-size:11px;font-weight:800;padding:11px 16px;border-radius:8px;letter-spacing:.25px">READ FULL STORY</a>
          </td></tr>
        </table>
      </td></tr>`;
  }).join("");

  return `<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;background:#eef3f9;font-family:Arial,Helvetica,sans-serif;color:#172033">
    <main style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #e1e8f1;border-radius:18px;padding:27px 24px;box-shadow:0 12px 35px rgba(20,40,70,.07)">
      <div style="font-size:22px;font-weight:900;letter-spacing:-.5px;color:#142238">wf_pundit <span style="display:inline-block;background:#2878dc;color:#fff;border-radius:50%;width:17px;height:17px;line-height:17px;text-align:center;font-size:11px">✓</span></div>
      <div style="height:3px;width:44px;background:#2878dc;margin:17px 0 22px"></div>
      <div style="background:linear-gradient(125deg,#102b4d,#10213a 62%,#173b66);border-radius:14px;padding:27px 23px;color:#fff">
        <div style="font-size:10px;letter-spacing:2px;font-weight:800;color:#8edcf5">YOUR WEEKLY BRIEFING</div>
        <h1 style="font-size:27px;line-height:1.2;letter-spacing:-.6px;margin:11px 0 8px;color:#fff">The Weekly Women's Football Roundup</h1>
        <p style="margin:0;color:#d5e2f3;font-size:13px;line-height:1.6">${escapeHtml(period)}</p>
      </div>
      <p style="font-size:14px;line-height:1.7;color:#42536a;margin:22px 0">Here are the latest stories published on WF Pundit over the past week, brought together in one quick read.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${cards}</table>
      <p style="font-size:13px;line-height:1.7;color:#526078;margin:4px 0 20px">Thank you for reading WF Pundit. Women's football. Every story matters.</p>
      ${buildFeedbackSection()}
      <div style="border-top:1px solid #e5eaf1;padding-top:16px;text-align:center;font-size:11px;line-height:1.7;color:#718096">
        <strong style="color:#172033">WF Pundit</strong><br>
        Questions or feedback? <a href="mailto:support@wfpundit.uk" style="color:#2878dc">support@wfpundit.uk</a><br>
        You receive this email because you enabled the Weekly Women's Football Roundup.<br>
        <a href="${escapeHtml(unsubscribeUrl)}" style="color:#2878dc;text-decoration:underline">Unsubscribe from WF Pundit emails</a>
      </div>
    </main></body></html>`;
}

async function sendDigestEmail(env, subscriber, articles, period, siteUrl) {
  const email = String(subscriber.email || "").trim().toLowerCase();
  const firstName = String(subscriber.first_name || "").trim().split(/\s+/)[0] || "there";
  const token = await createUnsubscribeToken(email, env);
  const unsubscribeUrl = siteUrl + "/api/newsletter-unsubscribe?token=" + encodeURIComponent(token);
  const htmlContent = buildDigestHtml(articles, period, unsubscribeUrl, siteUrl);
  const textStories = articles.map(article =>
    (article.title || "Women's football story") + "\n" +
    articleSummary(article) + "\n" +
    buildArticleUrl(article, siteUrl)
  ).join("\n\n");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + env.RESEND_API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: env.RESEND_NEWSLETTER_FROM_EMAIL || env.RESEND_FROM_EMAIL || "WF Pundit Newsletter <newsletter@wfpundit.uk>",
      to: [email],
      reply_to: "support@wfpundit.uk",
      subject: "Your Weekly Women's Football Roundup | WF Pundit",
      html: htmlContent.replace(
        "<p style=\"font-size:14px;line-height:1.7;color:#42536a;margin:22px 0\">Here are the latest stories published on WF Pundit over the past week, brought together in one quick read.</p>",
        "<p style=\"font-size:14px;line-height:1.7;color:#42536a;margin:22px 0\">Hello " + escapeHtml(firstName) + ", here are the latest stories published on WF Pundit over the past week, brought together in one quick read.</p>"
      ),
      text: "Hello " + firstName + ",\n\nYour weekly women's football roundup (" +
        period + ").\n\n" + textStories +
        "\n\nWF Pundit — Women's football. Every story matters.\n" +
        "Unsubscribe: " + unsubscribeUrl
    })
  });

  if (!response.ok) {
    throw new Error("Resend email send failed (" + response.status + "): " + (await response.text()).slice(0, 500));
  }
}

export async function onRequestPost({ request, env }) {
  const supplied = request.headers.get("Authorization") || "";
  if (!env.WEEKLY_ROUNDUP_CRON_SECRET ||
      supplied !== "Bearer " + env.WEEKLY_ROUNDUP_CRON_SECRET) {
    return json({ success: false, error: "Unauthorised." }, 401);
  }

  if (!env.DB || !env.RESEND_API_KEY) {
    return json({ success: false, error: "Weekly roundup service is not configured. Check RESEND_API_KEY." }, 500);
  }

  try {
    const siteUrl = String(env.PUBLIC_SITE_URL || "https://www.wfpundit.uk").replace(/\/$/, "");
    const now = new Date();
    const window = getWeekWindow(now);
    const currentUkWeekKey = ukWeekKey(now);
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS weekly_roundup_control (
        week_key TEXT PRIMARY KEY,
        preview_sent_at TEXT,
        approved_at TEXT,
        sent_at TEXT,
        updated_at TEXT NOT NULL
      )
    `).run();
    // Pick the newest approved edition that has not yet been sent. This also
    // supports previews approved after Monday's scheduled send time: they are
    // delivered on the next Monday run rather than becoming stranded.
    const control = await env.DB.prepare(`
      SELECT week_key, approved_at, sent_at
      FROM weekly_roundup_control
      WHERE approved_at IS NOT NULL AND sent_at IS NULL AND week_key <= ?
      ORDER BY week_key DESC
      LIMIT 1
    `).bind(currentUkWeekKey).first();
    if (!control?.approved_at) {
      return json({
        success: false,
        sent: 0,
        reason: "There is no approved weekly roundup waiting to be sent.",
        weekKey: currentUkWeekKey
      }, 403);
    }
    window.weekKey = control.week_key;

    const articlesResult = await env.DB.prepare(`
      SELECT id, slug, title, summary, content, category, image_url, created_at
      FROM articles
      WHERE status = 'published' AND created_at >= ? AND created_at <= ?
      ORDER BY created_at DESC
      LIMIT 20
    `).bind(window.start, window.end).all();
    const articles = articlesResult.results || [];

    if (!articles.length) {
      return json({
        success: true,
        sent: 0,
        skipped: 0,
        reason: "No published WF Pundit articles were found in the last seven days.",
        weekKey: window.weekKey
      });
    }

    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS newsletter_digest_sends (
        week_key TEXT NOT NULL,
        email TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'sending',
        sent_at TEXT,
        updated_at TEXT NOT NULL,
        error_message TEXT DEFAULT '',
        PRIMARY KEY (week_key, email)
      )
    `).run();

    await ensureNewsletterSubscribersTable(env);
    const subscribersResult = await env.DB.prepare(`
      SELECT email, first_name, all_news, interests_json
      FROM newsletter_subscribers
      WHERE status = 'active' AND weekly_digest = 1
        AND (paused_until IS NULL OR julianday(paused_until) <= julianday('now'))
      ORDER BY id ASC
    `).all();
    const subscribers = subscribersResult.results || [];
    const period = dateLabel(window.start, window.end);
    let sent = 0;
    let skipped = 0;
    const failures = [];

    for (const subscriber of subscribers) {
      const email = String(subscriber.email || "").trim().toLowerCase();
      if (!email) { skipped++; continue; }

      const subscriberArticles = articles.filter(article =>
        matchesNewsletterArticle({
          all_news: subscriber.all_news,
          interests: subscriber.interests_json
        }, article)
      );

      // Do not send an empty or irrelevant roundup to a reader with
      // selected interests that do not match this week's published stories.
      if (!subscriberArticles.length) {
        skipped++;
        continue;
      }

      const existing = await env.DB.prepare(`
        SELECT status FROM newsletter_digest_sends
        WHERE week_key = ? AND email = ? LIMIT 1
      `).bind(window.weekKey, email).first();

      if (existing?.status === "sent" || existing?.status === "sending") {
        skipped++;
        continue;
      }

      if (existing?.status === "failed") {
        await env.DB.prepare(`
          UPDATE newsletter_digest_sends
          SET status = 'sending', updated_at = ?, error_message = ''
          WHERE week_key = ? AND email = ? AND status = 'failed'
        `).bind(now.toISOString(), window.weekKey, email).run();
      } else {
        await env.DB.prepare(`
          INSERT OR IGNORE INTO newsletter_digest_sends
            (week_key, email, status, updated_at)
          VALUES (?, ?, 'sending', ?)
        `).bind(window.weekKey, email, now.toISOString()).run();
      }

      try {
        await sendDigestEmail(env, subscriber, subscriberArticles, period, siteUrl);
        await env.DB.prepare(`
          UPDATE newsletter_digest_sends
          SET status = 'sent', sent_at = ?, updated_at = ?, error_message = ''
          WHERE week_key = ? AND email = ?
        `).bind(new Date().toISOString(), new Date().toISOString(), window.weekKey, email).run();
        sent++;
      } catch (error) {
        const message = String(error?.message || "Email could not be sent.").slice(0, 500);
        await env.DB.prepare(`
          UPDATE newsletter_digest_sends
          SET status = 'failed', updated_at = ?, error_message = ?
          WHERE week_key = ? AND email = ?
        `).bind(new Date().toISOString(), message, window.weekKey, email).run();
        failures.push({ email, error: message });
      }
    }

    if (failures.length === 0) {
      await env.DB.prepare(
        "UPDATE weekly_roundup_control SET sent_at = ?, updated_at = ? WHERE week_key = ? AND approved_at IS NOT NULL"
      ).bind(new Date().toISOString(), new Date().toISOString(), window.weekKey).run();
    }

    return json({
      success: failures.length === 0,
      weekKey: window.weekKey,
      articles: articles.length,
      eligibleSubscribers: subscribers.length,
      sent,
      skipped,
      failed: failures.length,
      failures
    }, failures.length ? 207 : 200);
  } catch (error) {
    console.error("Weekly roundup send failed:", error);
    return json({ success: false, error: "The weekly roundup could not be sent." }, 500);
  }
}
