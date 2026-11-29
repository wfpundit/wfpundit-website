import { currentUser, json, readJson, validOrigin } from "./_auth.js";
import { ensureNewsletterSubscribersTable } from "./_newsletter.js";

export async function onRequestPost({ request, env }) {
  if (!validOrigin(request)) {
    return json({ success: false, error: "Request could not be verified." }, 403);
  }

  try {
    const user = await currentUser(request, env);
    if (!user) {
      return json({ success: false, error: "Please log in to manage your email preferences." }, 401);
    }

    const data = await readJson(request);
    const action = String(data.action || "").toLowerCase();
    if (!["pause", "resume"].includes(action)) {
      return json({ success: false, error: "Choose whether to pause or resume email updates." }, 400);
    }

    const email = String(user.email || "").trim().toLowerCase();
    if (!email) {
      return json({ success: false, error: "Your account email could not be verified." }, 400);
    }

    await ensureNewsletterSubscribersTable(env);
    let subscriber = await env.DB.prepare(`
      SELECT status, paused_until
      FROM newsletter_subscribers
      WHERE email = ?
      LIMIT 1
    `).bind(email).first();

    if (!subscriber) {
      if (!env.BREVO_API_KEY || !env.BREVO_LIST_ID) {
        return json({ success: false, error: "Your newsletter subscription could not be verified." }, 503);
      }

      const lookup = await fetch(
        "https://api.brevo.com/v3/contacts/" + encodeURIComponent(email),
        { headers: { "api-key": env.BREVO_API_KEY, "accept": "application/json" } }
      );

      if (lookup.status === 404) {
        return json({ success: false, error: "You need an active newsletter subscription before you can pause email updates." }, 409);
      }
      if (!lookup.ok) throw new Error("Newsletter subscription lookup failed: " + await lookup.text());

      const contact = await lookup.json();
      const lists = Array.isArray(contact.listIds) ? contact.listIds.map(Number) : [];
      if (!lists.includes(Number(env.BREVO_LIST_ID))) {
        return json({ success: false, error: "You need an active newsletter subscription before you can pause email updates." }, 409);
      }

      const now = new Date().toISOString();
      const name = String(user.display_name || "").trim();
      await env.DB.prepare(`
        INSERT INTO newsletter_subscribers
          (email, account_id, first_name, account_type, status, consent_at, created_at, updated_at)
        VALUES (?, ?, ?, 'registered', 'active', ?, ?, ?)
        ON CONFLICT(email) DO NOTHING
      `).bind(email, Number(user.id) || null, name.split(/\\s+/)[0] || "Reader", now, now, now).run();

      subscriber = await env.DB.prepare(`
        SELECT status, paused_until
        FROM newsletter_subscribers
        WHERE email = ?
        LIMIT 1
      `).bind(email).first();
    }

    if (subscriber?.status !== "active") {
      return json({ success: false, error: "Your newsletter subscription is not currently active." }, 409);
    }

    const now = new Date().toISOString();
    let pausedUntil = null;

    if (action === "pause") {
      const days = Number(data.days);
      if (![7, 30].includes(days)) {
        return json({ success: false, error: "Choose a pause period of 7 or 30 days." }, 400);
      }
      pausedUntil = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    }

    await env.DB.prepare(`
      UPDATE newsletter_subscribers
      SET paused_until = ?, updated_at = ?
      WHERE email = ? AND status = 'active'
    `).bind(pausedUntil, now, email).run();

    return json({
      success: true,
      paused: action === "pause",
      pausedUntil,
      message: action === "pause"
        ? "Email news updates are paused until " + pausedUntil + "."
        : "Email news updates have been resumed."
    });
  } catch (error) {
    console.error("Newsletter pause preference error:", error);
    return json({ success: false, error: "We couldn't update your email pause setting. Please try again." }, 500);
  }
}
