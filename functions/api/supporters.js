import { json } from "./_auth.js";

async function ensurePublicSupporterTable(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS support_contributions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supporter_name TEXT NOT NULL,
      public_name TEXT NOT NULL,
      country_name TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      message TEXT NOT NULL DEFAULT '',
      is_anonymous INTEGER NOT NULL DEFAULT 0,
      is_public INTEGER NOT NULL DEFAULT 1,
      is_confirmed INTEGER NOT NULL DEFAULT 0,
      notification_amount_style TEXT NOT NULL DEFAULT 'masked',
      created_at TEXT NOT NULL,
      confirmed_at TEXT NOT NULL
    )
  `).run();
}

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ success: false, supporters: [] }, 503);
  try {
    await ensurePublicSupporterTable(env);
    const result = await env.DB.prepare(`
      SELECT public_name, country_name, message, created_at
      FROM support_contributions
      WHERE is_confirmed = 1 AND is_public = 1
      ORDER BY confirmed_at DESC, id DESC
      LIMIT 20
    `).all();

    return json({
      success: true,
      supporters: result.results || []
    }, 200, {
      "Cache-Control": "public, max-age=30, s-maxage=60"
    });
  } catch (error) {
    console.error("Public supporter list could not be loaded:", error);
    return json({ success: false, supporters: [] }, 503);
  }
}
