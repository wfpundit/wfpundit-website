import { currentUser, json } from "./_auth.js";
import { matchesReadingPreferences } from "./_newsletter.js";

function parseList(value) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function onRequestGet({ request, env }) {
  try {
    const user = await currentUser(request, env);
    if (!user) {
      return json({ success: false, error: "Please sign in to view your story recommendations." }, 401);
    }

    const preferences = await env.DB.prepare(`
      SELECT favourite_competitions, favourite_clubs, favourite_topics
      FROM reading_preferences
      WHERE user_id = ?
      LIMIT 1
    `).bind(user.id).first();

    const reading = {
      competitions: parseList(preferences?.favourite_competitions),
      clubs: parseList(preferences?.favourite_clubs),
      topics: parseList(preferences?.favourite_topics)
    };

    const hasPreferences = Boolean(
      reading.competitions.length || reading.clubs.length || reading.topics.length
    );

    if (!hasPreferences) {
      return json({
        success: true,
        hasPreferences: false,
        articles: []
      });
    }

    const result = await env.DB.prepare(`
      SELECT id, title, summary, category, content, image_url, created_at
      FROM articles
      WHERE status = 'published'
      ORDER BY created_at DESC
      LIMIT 200
    `).all();

    const articles = (result.results || [])
      .filter(article => matchesReadingPreferences(reading, article))
      .slice(0, 4);

    return json({
      success: true,
      hasPreferences: true,
      articles
    });
  } catch (error) {
    console.error("Personalised story recommendations failed:", error);
    return json({
      success: false,
      error: "Unable to load your story recommendations."
    }, 500);
  }
}
