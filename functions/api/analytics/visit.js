import { currentUser, isSiteAdmin, json, sha256, validOrigin } from "../_auth.js";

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

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ success: false, error: "Analytics storage is unavailable." }, 503);
  if (!validOrigin(request)) return json({ success: false, error: "Invalid request origin." }, 403);
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "same-site") return json({ success: false, error: "Analytics requests must be same-site." }, 403);

  try {
    if (await currentUser(request, env) || await isSiteAdmin(request, env)) return json({ success: true, ignored: true });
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

  const visitorId = String(body.visitorId || "");
  if (!/^[a-f0-9-]{36}$/i.test(visitorId)) return json({ success: false, error: "Invalid anonymous visitor identifier." }, 400);

  const visitDate = new Date().toISOString().slice(0, 10);
  const visitorHash = await sha256("wf-pundit-analytics-v1:" + visitDate + ":" + visitorId);
  const countryValue = String((request.cf || {}).country || "").trim();
  const country = /^[a-z]{2}$/i.test(countryValue) ? countryValue.toUpperCase() : "Unknown";
  const userAgent = request.headers.get("User-Agent") || "";
  const deviceType = classifyDevice(userAgent);
  const browser = classifyBrowser(userAgent);

  try {
    await env.DB.prepare("DELETE FROM visitor_analytics WHERE visit_date < date('now', '-35 days')").run();
    const schema = await env.DB.prepare("PRAGMA table_info(visitor_analytics)").all();
    const columnNames = new Set((schema?.results || []).map(column => column.name));
    if (columnNames.has("device_type") && columnNames.has("browser")) {
      await env.DB.prepare(`
        INSERT OR IGNORE INTO visitor_analytics (visit_date, visitor_hash, country, region, city, device_type, browser)
        VALUES (?, ?, ?, 'Unknown', 'Unknown', ?, ?)
      `).bind(visitDate, visitorHash, country, deviceType, browser).run();
    } else {
      await env.DB.prepare(`
        INSERT OR IGNORE INTO visitor_analytics (visit_date, visitor_hash, country, region, city)
        VALUES (?, ?, ?, 'Unknown', 'Unknown')
      `).bind(visitDate, visitorHash, country).run();
    }
    return json({ success: true });
  } catch (error) {
    console.error("WF Pundit visitor analytics write failed:", error);
    return json({ success: false, error: "Visitor analytics could not be saved." }, 503);
  }
}
