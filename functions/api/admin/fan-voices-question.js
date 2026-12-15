import { adminAuthorised, validOrigin } from "../_auth.js";

const DEFAULT_QUESTION = "If you could change one thing about women's football, what would it be and why?";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

async function ensureSettings(env) {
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
}

async function currentQuestion(env) {
  const row = await env.DB.prepare(
    "SELECT setting_value, updated_at FROM fan_voice_settings WHERE setting_key = 'weekly_question' LIMIT 1"
  ).first();
  return {
    question: String(row?.setting_value || DEFAULT_QUESTION),
    updatedAt: row?.updated_at || null
  };
}

export async function onRequestGet({ request, env }) {
  if (!(await adminAuthorised(request, env))) return json({ success: false, error: "Unauthorised" }, 401);
  if (!env.DB) return json({ success: false, error: "The editorial database is unavailable." }, 503);
  try {
    await ensureSettings(env);
    return json({ success: true, ...(await currentQuestion(env)) });
  } catch (error) {
    console.error("WF Pundit Fan Voices question load failed:", error);
    return json({ success: false, error: "Could not load the weekly question." }, 500);
  }
}

export async function onRequestPut({ request, env }) {
  if (!(await adminAuthorised(request, env))) return json({ success: false, error: "Unauthorised" }, 401);
  if (!validOrigin(request)) return json({ success: false, error: "This request must come from the WF Pundit review page." }, 403);
  if (!env.DB) return json({ success: false, error: "The editorial database is unavailable." }, 503);
  try {
    await ensureSettings(env);
    const data = await request.json();
    const question = String(data.question || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
    if (question.length < 8 || question.length > 240) {
      return json({ success: false, error: "Your weekly question must be between 8 and 240 characters." }, 400);
    }
    const updatedAt = new Date().toISOString();
    await env.DB.prepare(`
      INSERT INTO fan_voice_settings (setting_key, setting_value, updated_at)
      VALUES ('weekly_question', ?, ?)
      ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at
    `).bind(question, updatedAt).run();
    return json({ success: true, question, updatedAt, message: "The weekly question is now live on the Fan Voices page." });
  } catch (error) {
    console.error("WF Pundit Fan Voices question save failed:", error);
    return json({ success: false, error: "Could not save the weekly question." }, 500);
  }
}
