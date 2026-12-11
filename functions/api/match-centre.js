import { adminAuthorised, json } from "./_auth.js";

const VALID_STATUSES = new Set([
  "scheduled", "live", "in_progress", "half_time", "second_half",
  "extra_time", "penalties", "full_time", "postponed", "suspended"
]);
const VALID_EVENT_TYPES = new Set([
  "commentary", "goal", "yellow_card", "red_card", "substitution",
  "var", "half_time", "full_time", "other"
]);

async function ensureTables(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS wf_match_centre (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      competition TEXT NOT NULL DEFAULT '',
      venue TEXT NOT NULL DEFAULT '',
      home_team TEXT NOT NULL,
      away_team TEXT NOT NULL,
      home_score INTEGER NOT NULL DEFAULT 0,
      away_score INTEGER NOT NULL DEFAULT 0,
      minute TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'scheduled',
      kickoff_at TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    )
  `).run();
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS wf_match_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL DEFAULT 'commentary',
      minute TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `).run();
}

function cleanText(value, max, label, required = false) {
  const text = String(value ?? "").trim();
  if (required && !text) throw new Error(label + " is required.");
  if (text.length > max) throw new Error(label + " is too long.");
  return text;
}

function cleanScore(value, label) {
  const score = Number(value);
  if (!Number.isInteger(score) || score < 0 || score > 99) {
    throw new Error(label + " must be a whole number between 0 and 99.");
  }
  return score;
}

export async function onRequestGet({ env }) {
  try {
    await ensureTables(env);
    const match = await env.DB.prepare(
      "SELECT * FROM wf_match_centre WHERE id = 1 LIMIT 1"
    ).first();
    const events = await env.DB.prepare(
      "SELECT id, event_type, minute, description, created_at FROM wf_match_events ORDER BY id DESC LIMIT 40"
    ).all();
    return json({ success: true, match: match || null, events: events.results || [] });
  } catch (error) {
    console.error("Match Centre read failed:", error);
    return json({ success: false, error: "Match Centre data is temporarily unavailable." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Administrator access is required." }, 401);
  }

  try {
    await ensureTables(env);
    const data = await request.json();
    const action = String(data.action || "");

    if (action === "save") {
      const competition = cleanText(data.competition, 100, "Competition");
      const venue = cleanText(data.venue, 120, "Venue");
      const home = cleanText(data.home_team, 90, "Home team", true);
      const away = cleanText(data.away_team, 90, "Away team", true);
      if (home.toLowerCase() === away.toLowerCase()) {
        return json({ success: false, error: "Home and away teams must be different." }, 400);
      }
      const homeScore = cleanScore(data.home_score, "Home score");
      const awayScore = cleanScore(data.away_score, "Away score");
      const minute = cleanText(data.minute, 20, "Match minute");
      const status = String(data.status || "scheduled");
      if (!VALID_STATUSES.has(status)) {
        return json({ success: false, error: "Choose a valid match status." }, 400);
      }
      const kickoff = cleanText(data.kickoff_at, 40, "Kick-off date");
      const kickoffAt = kickoff ? new Date(kickoff).toISOString() : "";
      const now = new Date().toISOString();

      await env.DB.prepare(`
        INSERT INTO wf_match_centre
          (id, competition, venue, home_team, away_team, home_score, away_score, minute, status, kickoff_at, updated_at)
        VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          competition = excluded.competition,
          venue = excluded.venue,
          home_team = excluded.home_team,
          away_team = excluded.away_team,
          home_score = excluded.home_score,
          away_score = excluded.away_score,
          minute = excluded.minute,
          status = excluded.status,
          kickoff_at = excluded.kickoff_at,
          updated_at = excluded.updated_at
      `).bind(competition, venue, home, away, homeScore, awayScore, minute, status, kickoffAt, now).run();

      return json({ success: true, message: "Featured match saved." });
    }

    if (action === "event") {
      const description = cleanText(data.description, 600, "Match update", true);
      const eventType = String(data.event_type || "commentary");
      if (!VALID_EVENT_TYPES.has(eventType)) {
        return json({ success: false, error: "Choose a valid update type." }, 400);
      }
      const match = await env.DB.prepare("SELECT id FROM wf_match_centre WHERE id = 1").first();
      if (!match) {
        return json({ success: false, error: "Save a featured match before posting commentary." }, 409);
      }
      const minute = cleanText(data.minute, 20, "Update minute");
      await env.DB.prepare(
        "INSERT INTO wf_match_events (event_type, minute, description, created_at) VALUES (?, ?, ?, ?)"
      ).bind(eventType, minute, description, new Date().toISOString()).run();
      return json({ success: true, message: "Match update published." }, 201);
    }

    return json({ success: false, error: "Invalid Match Centre action." }, 400);
  } catch (error) {
    console.error("Match Centre update failed:", error);
    const message = error instanceof Error ? error.message : "";
    return json({ success: false, error: message || "Unable to save Match Centre update." }, 400);
  }
}

export async function onRequestDelete({ request, env }) {
  if (!(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Administrator access is required." }, 401);
  }
  try {
    await ensureTables(env);
    const data = await request.json().catch(() => ({}));
    if (data.action !== "clear") {
      return json({ success: false, error: "Invalid Match Centre action." }, 400);
    }
    await env.DB.batch([
      env.DB.prepare("DELETE FROM wf_match_events"),
      env.DB.prepare("DELETE FROM wf_match_centre WHERE id = 1")
    ]);
    return json({ success: true, message: "Featured match removed." });
  } catch (error) {
    console.error("Match Centre clear failed:", error);
    return json({ success: false, error: "Unable to remove the featured match." }, 500);
  }
}
