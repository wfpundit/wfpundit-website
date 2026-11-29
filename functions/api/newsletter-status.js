import { currentUser, json } from "./_auth.js";
import { ensureNewsletterSubscribersTable } from "./_newsletter.js";

export async function onRequestGet({ request, env }) {
  try {
    const user = await currentUser(request, env);

    if (!user) {
      return json({
        success: true,
        loggedIn: false,
        subscribed: false
      });
    }

    if (!env.BREVO_API_KEY || !env.BREVO_LIST_ID) {
      return json({
        success: false,
        error: "Newsletter service is not configured."
      }, 500);
    }

    const listId = Number(env.BREVO_LIST_ID);

    if (!Number.isSafeInteger(listId) || listId < 1) {
      return json({
        success: false,
        error: "Newsletter list configuration is invalid."
      }, 500);
    }

    const email = String(user.email || "").trim().toLowerCase();
    const displayName = String(user.display_name || "").trim();
    const firstName = displayName.split(/\s+/)[0] || "Reader";

    await ensureNewsletterSubscribersTable(env);
    const savedPreferences = await env.DB.prepare(`
      SELECT status, paused_until, all_news, story_alerts, weekly_digest, interests_json
      FROM newsletter_subscribers
      WHERE email = ?
      LIMIT 1
    `).bind(email).first();

    if (savedPreferences) {
      let interests = [];
      try {
        const parsed = JSON.parse(savedPreferences.interests_json || "[]");
        interests = Array.isArray(parsed) ? parsed : [];
      } catch {}

      return json({
        success: true,
        loggedIn: true,
        firstName,
        email,
        subscribed: savedPreferences.status === "active",
        paused: Boolean(savedPreferences.paused_until && Date.parse(savedPreferences.paused_until) > Date.now()),
        pausedUntil: savedPreferences.paused_until || null,
        preferences: {
          allNews: Boolean(savedPreferences.all_news),
          storyAlerts: Boolean(savedPreferences.story_alerts),
          weeklyDigest: Boolean(savedPreferences.weekly_digest),
          interests
        }
      });
    }

    if (!email) {
      return json({
        success: false,
        error: "Your account email could not be verified."
      }, 400);
    }

    const lookup = await fetch(
      "https://api.brevo.com/v3/contacts/" +
      encodeURIComponent(email),
      {
        method: "GET",
        headers: {
          "api-key": env.BREVO_API_KEY,
          "accept": "application/json"
        }
      }
    );

    let subscribed = false;

    if (lookup.status !== 404) {
      if (!lookup.ok) {
        throw new Error(
          "Brevo subscription lookup failed: " +
          await lookup.text()
        );
      }

      const contact = await lookup.json();

      const lists = Array.isArray(contact.listIds)
        ? contact.listIds.map(Number)
        : [];

      subscribed = lists.includes(listId);
    }

    return json({
      success: true,
      loggedIn: true,
      firstName,
      email,
      subscribed,
      paused: false,
      pausedUntil: null,
      // Older Brevo contacts without a saved D1 preference row start with
      // the same defaults as the public signup form. No existing row is overwritten.
      preferences: {
        allNews: true,
        storyAlerts: true,
        weeklyDigest: true,
        interests: []
      }
    });

  } catch (error) {
    console.error("Newsletter status error:", error);

    return json({
      success: false,
      error: "Unable to check newsletter subscription status."
    }, 500);
  }
}
