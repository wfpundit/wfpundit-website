const DEFAULT_QUESTION = "If you could change one thing about women's football, what would it be and why?";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, max-age=0",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ success: true, question: DEFAULT_QUESTION });
  try {
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS fan_voice_settings (
        setting_key TEXT PRIMARY KEY,
        setting_value TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      )
    `).run();
    await env.DB.prepare(`
      INSERT OR IGNORE INTO fan_voice_settings (setting_key, setting_value, updated_at)
      VALUES ('weekly_question', ?, ?)
    `).bind(DEFAULT_QUESTION, new Date().toISOString()).run();
    const row = await env.DB.prepare(
      "SELECT setting_value, updated_at FROM fan_voice_settings WHERE setting_key = 'weekly_question' LIMIT 1"
    ).first();
    return json({
      success: true,
      question: String(row?.setting_value || DEFAULT_QUESTION),
      updatedAt: row?.updated_at || null
    });
  } catch (error) {
    console.error("WF Pundit weekly question could not be loaded:", error);
    return json({ success: true, question: DEFAULT_QUESTION });
  }
}
