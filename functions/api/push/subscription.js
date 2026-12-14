import { json, readJson, validOrigin } from "../_auth.js";
import {
  ensureVisitorPushSubscriptions,
  saveVisitorPushSubscription,
  removeVisitorPushSubscription
} from "../_visitor-push.js";

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ success: false, error: "Push storage is unavailable." }, 503);
  try {
    await ensureVisitorPushSubscriptions(env);
    return json({
      success: true,
      configured: Boolean(env.WEB_PUSH_PUBLIC_KEY && env.WEB_PUSH_PRIVATE_KEY),
      publicKey: env.WEB_PUSH_PUBLIC_KEY || ""
    });
  } catch (error) {
    console.error("WF Pundit visitor push settings failed:", error);
    return json({ success: false, error: "Visitor notifications are temporarily unavailable." }, 503);
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.DB || !validOrigin(request)) {
    return json({ success: false, error: "Invalid notification request." }, 403);
  }
  let body;
  try { body = await readJson(request); }
  catch { return json({ success: false, error: "Invalid notification request." }, 400); }

  try {
    const action = String(body.action || "");
    if (action === "unsubscribe") {
      const endpoint = String(body.endpoint || "");
      if (!endpoint || endpoint.length > 2048) {
        return json({ success: false, error: "A valid browser subscription is required." }, 400);
      }
      await removeVisitorPushSubscription(env, endpoint);
      return json({ success: true, message: "WF Pundit notifications have been disabled." });
    }

    if (action !== "subscribe") {
      return json({ success: false, error: "Unknown notification action." }, 400);
    }

    const endpoint = String(body.endpoint || "");
    const p256dh = String(body.keys?.p256dh || "");
    const auth = String(body.keys?.auth || "");
    let parsed;
    try { parsed = new URL(endpoint); } catch {
      return json({ success: false, error: "Invalid browser push endpoint." }, 400);
    }
    const allowedPushHost =
      parsed.hostname === "fcm.googleapis.com" ||
      parsed.hostname === "web.push.apple.com" ||
      parsed.hostname === "notify.windows.com" ||
      parsed.hostname === "updates.push.services.mozilla.com" ||
      parsed.hostname.endsWith(".push.services.mozilla.com") ||
      parsed.hostname.endsWith(".notify.windows.com");
    if (parsed.protocol !== "https:" || !allowedPushHost ||
        parsed.username || parsed.password || (parsed.port && parsed.port !== "443") ||
        endpoint.length > 2048 ||
        !/^[A-Za-z0-9_-]{80,200}$/.test(p256dh) ||
        !/^[A-Za-z0-9_-]{16,100}$/.test(auth)) {
      return json({ success: false, error: "Invalid browser push subscription." }, 400);
    }
    if (!env.WEB_PUSH_PUBLIC_KEY || !env.WEB_PUSH_PRIVATE_KEY) {
      return json({ success: false, error: "Website notifications are not configured yet." }, 503);
    }

    const cf = request.cf || {};
    const rawCountry = String(cf.country || request.headers.get("CF-IPCountry") || "").toUpperCase();
    const countryCode = /^[A-Z]{2}$/.test(rawCountry) && rawCountry !== "XX" ? rawCountry : "";
    let countryName = "";
    if (countryCode) {
      try {
        countryName = new Intl.DisplayNames(["en"], { type: "region" }).of(countryCode) || countryCode;
      } catch {
        countryName = countryCode;
      }
    }

    const regionName = String(cf.region || "").trim().slice(0, 120);
    const cityName = String(cf.city || "").trim().slice(0, 120);
    const saved = await saveVisitorPushSubscription(env, { endpoint, keys: { p256dh, auth }, countryCode, countryName, regionName, cityName });
    if (!saved) return json({ success: true, message: "This device is registered for administrator alerts, not reader alerts." });
    return json({ success: true, message: "You're now receiving WF Pundit browser alerts." });
  } catch (error) {
    console.error("WF Pundit visitor subscription failed:", error);
    return json({ success: false, error: "Unable to save your notification preference." }, 503);
  }
}
