import { currentUser, isSiteAdmin, json, sha256, validOrigin } from "../_auth.js";
import { notifyAdminDevices } from "../_webpush.js";

function classifyDevice(userAgent) {
  const ua = String(userAgent || "").toLowerCase();
  if (!ua) return "Unknown";
  if (/ipad|tablet|kindle|silk/.test(ua) || (/android/.test(ua) && !/mobile/.test(ua))) return "Tablet";
  if (/mobile|iphone|ipod|android|windows phone/.test(ua)) return "Mobile";
  return "Desktop";
}

function classifyBrowser(userAgent) {
  const ua = String(userAgent || "").toLowerCase();
  if (!ua) return "Unknown";
  if (/edg\//.test(ua)) return "Edge";
  if (/opr\//.test(ua) || /opera/.test(ua)) return "Opera";
  if (/samsungbrowser/.test(ua)) return "Samsung Internet";
  if (/firefox\//.test(ua)) return "Firefox";
  if (/chrome\//.test(ua) && !/edg\//.test(ua)) return "Chrome";
  if (/safari\//.test(ua) && !/chrome\//.test(ua)) return "Safari";
  return "Other";
}

function isLikelyBot(userAgent) {
  return /bot\b|crawler|spider|headless|preview|lighthouse|pagespeed|uptimerobot|monitoring|slurp|facebookexternalhit|meta-externalagent|meta-externalfetcher|threadsbot|bingpreview|googleother|gptbot|claudebot|bytespider|semrushbot|ahrefsbot|dotbot|mj12bot|yandexbot|baiduspider|duckduckbot|applebot|twitterbot|linkedinbot|telegrambot|whatsapp|phantomjs|selenium|playwright|puppeteer|webdriver|scrapy|httpclient|python-requests|curl\/|wget\//i.test(String(userAgent || ""));
}

function isKnownSocialPreviewNetwork(request) {
  // Meta's public network ASN. Link-preview fetches can use a browser-like
  // user-agent, so use the network identity as an additional signal.
  // Do not exclude all Oregon/Prineville traffic: location alone is not proof.
  const asn = Number(request.cf?.asn || 0);
  return asn === 32934;
}

let pageViewsColumnReady;
async function ensurePageViewsColumn(env) {
  if (!pageViewsColumnReady) {
    pageViewsColumnReady = (async () => {
      const schema = await env.DB.prepare("PRAGMA table_info(visitor_analytics)").all();
      const columns = new Set((schema?.results || []).map(column => column.name));
      if (!columns.has("page_views")) {
        try {
          await env.DB.prepare("ALTER TABLE visitor_analytics ADD COLUMN page_views INTEGER NOT NULL DEFAULT 0").run();
        } catch (error) {
          const message = String(error?.message || error).toLowerCase();
          if (!message.includes("duplicate column") && !message.includes("already exists")) throw error;
        }
      }
    })().catch(error => {
      pageViewsColumnReady = null;
      throw error;
    });
  }
  return pageViewsColumnReady;
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ success: false, error: "Analytics storage is unavailable." }, 503);
  if (!validOrigin(request)) return json({ success: false, error: "Invalid request origin." }, 403);
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "same-site") return json({ success: false, error: "Analytics requests must be same-site." }, 403);

  const userAgent = request.headers.get("User-Agent") || "";
  // Use Cloudflare's verified-bot signal when Bot Management supplies it.
  // Keep the user-agent fallback for deployments without that feature.
  const botManagement = request.cf?.botManagement;
  if (
    botManagement?.verifiedBot === true ||
    isLikelyBot(userAgent) ||
    isKnownSocialPreviewNetwork(request)
  ) {
    return json({ success: true, ignored: true });
  }

  // Do not treat browser/link-preview prefetches as reader visits.
  const purpose = [
    request.headers.get("Sec-Purpose"),
    request.headers.get("Purpose")
  ].filter(Boolean).join(" ").toLowerCase();
  if (/\bprefetch\b|\bprerender\b/.test(purpose)) {
    return json({ success: true, ignored: true });
  }

  let reader = null;
  try {
    reader = await currentUser(request, env);
    if (await isSiteAdmin(request, env)) return json({ success: true, ignored: true });
  } catch (error) {
    console.error("WF Pundit analytics session check:", error);
    return json({ success: false, error: "Unable to verify visitor session." }, 503);
  }

  let body;
  try {
    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 2000) return json({ success: false, error: "Request is too large." }, 413);
    body = await request.json();
  } catch { return json({ success: false, error: "Invalid analytics request." }, 400); }

  // Do not count browser automation even when it uses a normal-looking user agent.
  if (body.automatedBrowser === true) return json({ success: true, ignored: true });

  const visitorId = String(body.visitorId || "");
  const sessionId = String(body.sessionId || "");
  if (!/^[a-f0-9-]{36}$/i.test(visitorId)) return json({ success: false, error: "Invalid browser visitor identifier." }, 400);
  if (!/^[a-f0-9-]{36}$/i.test(sessionId)) return json({ success: false, error: "Invalid browser session identifier." }, 400);
  const allowedSources = new Set(["direct","threads","facebook","instagram","x","whatsapp","telegram","google","bing","duckduckgo","reddit","linkedin","referral","unknown"]);
  const submittedSource = String(body.source || "unknown").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
  const trafficSource = allowedSources.has(submittedSource) ? submittedSource : "referral";
  const rawPage = String(body.page || "/").split("?")[0].slice(0, 180);
  const safePage = rawPage.startsWith("/") && !rawPage.startsWith("//") ? rawPage : "/";
  const articlePage = /^\/article(?:\.html)?\/?$/i.test(safePage);
  const articleSlug = String(body.articleSlug || "").trim().slice(0, 180);
  const rawArticleId = String(body.articleId || "").trim();
  const articleId = /^\d{1,12}$/.test(rawArticleId) ? Number(rawArticleId) : 0;

  const visitDate = new Date().toISOString().slice(0, 10);
  const visitorHash = await sha256("wf-pundit-analytics-v1:" + visitDate + ":" + visitorId);
  const sessionHash = await sha256("wf-pundit-session-v1:" + visitDate + ":" + sessionId);
  const cf = request.cf || {};
  const countryValue = String(cf.country || "").trim();
  const country = /^[a-z]{2}$/i.test(countryValue) && !/^(XX|T1)$/i.test(countryValue)
    ? countryValue.toUpperCase()
    : "Unknown";
  const regionValue = String(cf.region || cf.regionCode || "").trim().slice(0, 100);
  const region = regionValue || "Unknown";
  const cityValue = String(cf.city || "").trim().slice(0, 100);
  const city = cityValue || "Unknown";
  const deviceType = classifyDevice(userAgent);
  const browser = classifyBrowser(userAgent);

  try {
    await env.DB.prepare("DELETE FROM visitor_analytics WHERE visit_date < date('now', '-35 days')").run();
    await ensurePageViewsColumn(env);
    const schema = await env.DB.prepare("PRAGMA table_info(visitor_analytics)").all();
    const columnNames = new Set((schema?.results || []).map(column => column.name));

    if (columnNames.has("device_type") && columnNames.has("browser")) {
      await env.DB.prepare(`
        INSERT OR IGNORE INTO visitor_analytics
          (visit_date, visitor_hash, country, region, city, device_type, browser, page_views)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0)
      `).bind(visitDate, visitorHash, country, region, city, deviceType, browser).run();
    } else {
      await env.DB.prepare(`
        INSERT OR IGNORE INTO visitor_analytics
          (visit_date, visitor_hash, country, region, city, page_views)
        VALUES (?, ?, ?, ?, ?, 0)
      `).bind(visitDate, visitorHash, country, region, city).run();
    }

    await env.DB.prepare(`
      UPDATE visitor_analytics
      SET page_views = COALESCE(page_views, 0) + 1,
          region = CASE WHEN (region IS NULL OR region = '' OR region = 'Unknown') AND ? != 'Unknown' THEN ? ELSE region END,
          city = CASE WHEN (city IS NULL OR city = '' OR city = 'Unknown') AND ? != 'Unknown' THEN ? ELSE city END
      WHERE visit_date = ? AND visitor_hash = ?
    `).bind(region, region, city, city, visitDate, visitorHash).run();

  const pageKey = articlePage && articleSlug
    ? safePage + "?slug=" + articleSlug
    : articlePage && articleId > 0
      ? safePage + "?id=" + articleId
      : safePage;

    // Keep a daily per-page breakdown while retaining anonymous, day-scoped visitor hashes.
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
    const pageViewSchema = await env.DB.prepare("PRAGMA table_info(visitor_page_view_analytics)").all();
    const pageViewColumns = new Set((pageViewSchema?.results || []).map(column => column.name));
    for (const [column, definition] of Object.entries({
      country: "TEXT NOT NULL DEFAULT 'Unknown'",
      region: "TEXT NOT NULL DEFAULT 'Unknown'",
      city: "TEXT NOT NULL DEFAULT 'Unknown'",
      device_type: "TEXT NOT NULL DEFAULT 'Unknown'",
      browser: "TEXT NOT NULL DEFAULT 'Unknown'",
      last_seen: "TEXT NOT NULL DEFAULT ''",
      source: "TEXT NOT NULL DEFAULT 'unknown'",
      session_hash: "TEXT NOT NULL DEFAULT ''"
    })) {
      if (pageViewColumns.has(column)) continue;
      try {
        await env.DB.prepare(`ALTER TABLE visitor_page_view_analytics ADD COLUMN ${column} ${definition}`).run();
      } catch (error) {
        const message = String(error?.message || error).toLowerCase();
        if (!message.includes("duplicate column") && !message.includes("already exists")) throw error;
      }
    }
    await env.DB.prepare("DELETE FROM visitor_page_view_analytics WHERE visit_date < date('now', '-35 days')").run();
    await env.DB.prepare(`
      INSERT INTO visitor_page_view_analytics
        (visit_date, page_key, visitor_hash, page_views, country, region, city, device_type, browser, last_seen, source, session_hash)
      VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, ?, ?)
      ON CONFLICT(visit_date, page_key, visitor_hash)
      DO UPDATE SET
        page_views = visitor_page_view_analytics.page_views + 1,
        country = excluded.country,
        region = excluded.region,
        city = excluded.city,
        device_type = excluded.device_type,
        browser = excluded.browser,
        last_seen = CURRENT_TIMESTAMP,
        source = CASE WHEN excluded.source != 'unknown' THEN excluded.source ELSE visitor_page_view_analytics.source END,
        session_hash = excluded.session_hash
    `).bind(visitDate, pageKey, visitorHash, country, region, city, deviceType, browser, trafficSource, sessionHash).run();

    // Article readership is recorded separately from general page views.
    // The daily composite key prevents repeat refreshes from inflating totals.
    if (articlePage && (articleSlug || articleId > 0)) {
      const article = articleSlug
        ? await env.DB.prepare("SELECT id FROM articles WHERE slug = ? AND status = ? LIMIT 1").bind(articleSlug, "published").first()
        : await env.DB.prepare("SELECT id FROM articles WHERE id = ? AND status = ? LIMIT 1").bind(articleId, "published").first();
      if (article?.id) {
        await env.DB.prepare(`
          CREATE TABLE IF NOT EXISTS article_view_analytics (
            visit_date TEXT NOT NULL,
            article_id INTEGER NOT NULL,
            visitor_hash TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            country TEXT NOT NULL DEFAULT 'Unknown',
            PRIMARY KEY (visit_date, article_id, visitor_hash)
          )
        `).run();
        const articleViewSchema = await env.DB.prepare("PRAGMA table_info(article_view_analytics)").all();
        const articleViewColumns = new Set((articleViewSchema?.results || []).map(column => column.name));
        if (!articleViewColumns.has("country")) {
          try {
            await env.DB.prepare("ALTER TABLE article_view_analytics ADD COLUMN country TEXT NOT NULL DEFAULT 'Unknown'").run();
          } catch (error) {
            const message = String(error?.message || error).toLowerCase();
            if (!message.includes("duplicate column") && !message.includes("already exists")) throw error;
          }
        }
        await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_article_view_analytics_article_date ON article_view_analytics (article_id, visit_date)").run();
        await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_article_view_analytics_date ON article_view_analytics (visit_date)").run();
        await env.DB.prepare(`
          INSERT OR IGNORE INTO article_view_analytics (visit_date, article_id, visitor_hash, country)
          VALUES (?, ?, ?, ?)
        `).bind(visitDate, Number(article.id), visitorHash, country).run();
      }
    }

    // Send one admin alert for each distinct page viewed by a browser each day.
    // This avoids duplicate refresh alerts while still showing navigation across the site.
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS admin_visitor_page_alerts (
        visit_date TEXT NOT NULL,
        visitor_hash TEXT NOT NULL,
        page_key TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (visit_date, visitor_hash, page_key)
      )
    `).run();
    await env.DB.prepare("DELETE FROM admin_visitor_page_alerts WHERE visit_date < date('now', '-35 days')").run();
    const alertResult = await env.DB.prepare(
      "INSERT OR IGNORE INTO admin_visitor_page_alerts (visit_date, visitor_hash, page_key) VALUES (?, ?, ?)"
    ).bind(visitDate, visitorHash, pageKey).run();
    if (Number(alertResult?.meta?.changes || 0) > 0) {
      const visitorName = reader?.display_name ? String(reader.display_name).slice(0, 70) : "Anonymous visitor";
      const visitorTitle = reader?.display_name ? "New reader on WF Pundit" : "New website visitor";
      const locationParts = [city, region, country].filter(value => value && value !== "Unknown");
      const visitorDetails = visitorName + " · " + (locationParts.length ? locationParts.join(" · ") : "Location unavailable");
      const visitContext = deviceType + " · " + browser + " · Page: " + pageKey;
      await notifyAdminDevices(env, {
        title: visitorTitle,
        body: visitorDetails + "\n" + visitContext,
        url: "https://www.wfpundit.uk" + pageKey,
        tag: "wf-pundit-visitor-" + visitDate + "-" + visitorHash.slice(0, 10) + "-" + (await sha256(pageKey)).slice(0, 8)
      });
    }

    return json({ success: true });
  } catch (error) {
    console.error("WF Pundit visitor analytics write failed:", error);
    return json({ success: false, error: "Visitor analytics could not be saved." }, 503);
  }
}
