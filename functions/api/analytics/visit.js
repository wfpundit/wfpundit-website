import { currentUser, isSiteAdmin, json, sha256, validOrigin } from "../_auth.js";

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ success: false, error: "Analytics storage is unavailable." }, 503);
  if (!validOrigin(request)) return json({ success: false, error: "Invalid request origin." }, 403);

  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "same-site") {
    return json({ success: false, error: "Analytics requests must be same-site." }, 403);
  }

  // Do not count signed-in readers or administrators as anonymous visitors.
  try {
    if (await currentUser(request, env) || await isSiteAdmin(request, env)) {
      return json({ success: true, ignored: true });
    }
  } catch (error) {
    console.error("WF Pundit analytics session check:", error);
    return json({ success: false, error: "Unable to verify visitor session." }, 503);
  }

  let body;
  try {
    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 2000) return json({ success: false, error: "Request is too large." }, 413);
    body = await request.json();
  } catch {
    return json({ success: false, error: "Invalid analytics request." }, 400);
  }

  if (body?.consent !== true) return json({ success: false, error: "Analytics consent is required." }, 400);
  const visitorId = String(body.visitorId || "");
  if (!/^[a-f0-9-]{36}$/i.test(visitorId)) {
    return json({ success: false, error: "Invalid anonymous visitor identifier." }, 400);
  }

  const visitDate = new Date().toISOString().slice(0, 10);
  const visitorHash = await sha256("wf-pundit-analytics-v1:" + visitDate + ":" + visitorId);
  const cf = request.cf || {};
  const clean = (value, max = 100) => {
    const text = String(value || "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
    return text ? text.slice(0, max) : "Unknown";
  };
  const country = clean(cf.country, 2).toUpperCase();
  const region = clean(cf.region, 100);
  const city = clean(cf.city, 100);

  try {
    await env.DB.prepare("DELETE FROM visitor_analytics WHERE visit_date < date('now', '-35 days')").run();
    await env.DB.prepare(`
      INSERT OR IGNORE INTO visitor_analytics
        (visit_date, visitor_hash, country, region, city)
      VALUES (?, ?, ?, ?, ?)
    `).bind(visitDate, visitorHash, country, region, city).run();

    return json({ success: true });
  } catch (error) {
    console.error("WF Pundit visitor analytics write failed:", error);
    return json({ success: false, error: "Visitor analytics could not be saved." }, 503);
  }
}
