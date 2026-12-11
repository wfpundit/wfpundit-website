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
  const matchColumns = await env.DB.prepare("PRAGMA table_info(wf_match_centre)").all();
  const matchNames = new Set((matchColumns.results || []).map(column => column.name));
  if (!matchNames.has("home_players_json")) {
    await env.DB.prepare("ALTER TABLE wf_match_centre ADD COLUMN home_players_json TEXT NOT NULL DEFAULT '[]'").run();
  }
  if (!matchNames.has("away_players_json")) {
    await env.DB.prepare("ALTER TABLE wf_match_centre ADD COLUMN away_players_json TEXT NOT NULL DEFAULT '[]'").run();
  }
  if (!matchNames.has("squads_public")) {
    await env.DB.prepare("ALTER TABLE wf_match_centre ADD COLUMN squads_public INTEGER NOT NULL DEFAULT 0").run();
  }
  const eventColumns = await env.DB.prepare("PRAGMA table_info(wf_match_events)").all();
  const eventNames = new Set((eventColumns.results || []).map(column => column.name));
  if (!eventNames.has("quick_action")) {
    await env.DB.prepare("ALTER TABLE wf_match_events ADD COLUMN quick_action INTEGER NOT NULL DEFAULT 0").run();
  }
  if (!eventNames.has("score_delta_home")) {
    await env.DB.prepare("ALTER TABLE wf_match_events ADD COLUMN score_delta_home INTEGER NOT NULL DEFAULT 0").run();
  }
  if (!eventNames.has("score_delta_away")) {
    await env.DB.prepare("ALTER TABLE wf_match_events ADD COLUMN score_delta_away INTEGER NOT NULL DEFAULT 0").run();
  }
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

export async function onRequestGet({ request, env }) {
  try {
    await ensureTables(env);
    const adminView = new URL(request.url).searchParams.get("admin") === "1";
    if (adminView && !(await adminAuthorised(request, env))) {
      return json({ success: false, error: "Administrator access is required." }, 401);
    }
    const match = await env.DB.prepare(
      "SELECT * FROM wf_match_centre WHERE id = 1 LIMIT 1"
    ).first();
    const events = await env.DB.prepare(
      "SELECT id, event_type, minute, description, created_at FROM wf_match_events ORDER BY id DESC LIMIT 40"
    ).all();
    if (!match) return json({ success: true, match: null, events: events.results || [] });
    const publicMatch = { ...match };
    const homePlayers = JSON.parse(match.home_players_json || "[]");
    const awayPlayers = JSON.parse(match.away_players_json || "[]");
    delete publicMatch.home_players_json;
    delete publicMatch.away_players_json;
    if (adminView) {
      publicMatch.home_players_json = JSON.stringify(homePlayers);
      publicMatch.away_players_json = JSON.stringify(awayPlayers);
    } else if (Number(match.squads_public) === 1) {
      publicMatch.squads = { home: homePlayers, away: awayPlayers };
    }
    return json({ success: true, match: publicMatch, events: events.results || [] });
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
      const cleanPlayers = (value, label) => {
        let players = [];
        try { players = Array.isArray(value) ? value : JSON.parse(String(value || "[]")); } catch {}
        if (!Array.isArray(players)) throw new Error(label + " must be a list.");
        return JSON.stringify([...new Set(players.map(name => cleanText(name, 80, label)).filter(Boolean))].slice(0, 40));
      };
      const homePlayers = cleanPlayers(data.home_players, "Home squad player");
      const awayPlayers = cleanPlayers(data.away_players, "Away squad player");
      const squadsPublic = data.squads_public === true || data.squads_public === 1 || data.squads_public === "1" ? 1 : 0;
      const now = new Date().toISOString();

      await env.DB.prepare(`
        INSERT INTO wf_match_centre
          (id, competition, venue, home_team, away_team, home_score, away_score, minute, status, kickoff_at, home_players_json, away_players_json, squads_public, updated_at)
        VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
          home_players_json = excluded.home_players_json,
          away_players_json = excluded.away_players_json,
          squads_public = excluded.squads_public,
          updated_at = excluded.updated_at
      `).bind(competition, venue, home, away, homeScore, awayScore, minute, status, kickoffAt, homePlayers, awayPlayers, squadsPublic, now).run();
      // A manual match save may reset the score, so older quick actions must no longer be reversible.
      await env.DB.prepare("UPDATE wf_match_events SET quick_action = 0 WHERE quick_action = 1").run();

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

    if (action === "quick_event") {
      const eventType = String(data.event_type || "");
      if (!["goal", "yellow_card", "red_card", "substitution"].includes(eventType)) {
        return json({ success: false, error: "Choose a supported quick update." }, 400);
      }
      const team = String(data.team || "");
      if (!["home", "away"].includes(team)) throw new Error("Choose a team.");
      const player = cleanText(data.player, 80, "Player", true);
      const minute = cleanText(data.minute, 20, "Update minute");
      const match = await env.DB.prepare("SELECT * FROM wf_match_centre WHERE id = 1").first();
      if (!match) return json({ success: false, error: "Save a featured match first." }, 409);
      const squad = JSON.parse(team === "home" ? (match.home_players_json || "[]") : (match.away_players_json || "[]"));
      if (!squad.includes(player)) return json({ success: false, error: "Select a player from the saved squad." }, 400);
      let description = "";
      let deltaHome = 0, deltaAway = 0;
      if (eventType === "goal") {
        description = "GOAL — " + player + " (" + (team === "home" ? match.home_team : match.away_team) + ")";
        if (team === "home") deltaHome = 1; else deltaAway = 1;
      } else if (eventType === "yellow_card") {
        description = "Yellow card — " + player + " (" + (team === "home" ? match.home_team : match.away_team) + ")";
      } else if (eventType === "red_card") {
        description = "Red card — " + player + " (" + (team === "home" ? match.home_team : match.away_team) + ")";
      } else {
        const playerOff = cleanText(data.player_off, 80, "Player coming off", true);
        if (!squad.includes(playerOff) || playerOff === player) throw new Error("Choose two different players from the selected team's squad.");
        description = "Substitution — " + player + " on for " + playerOff + " (" + (team === "home" ? match.home_team : match.away_team) + ")";
      }
      await env.DB.batch([
        env.DB.prepare("UPDATE wf_match_centre SET home_score = home_score + ?, away_score = away_score + ?, minute = ?, updated_at = ? WHERE id = 1")
          .bind(deltaHome, deltaAway, minute, new Date().toISOString()),
        env.DB.prepare("INSERT INTO wf_match_events (event_type, minute, description, created_at, quick_action, score_delta_home, score_delta_away) VALUES (?, ?, ?, ?, 1, ?, ?)")
          .bind(eventType, minute, description, new Date().toISOString(), deltaHome, deltaAway)
      ]);
      return json({ success: true, message: eventType === "goal" ? "Goal added and score updated." : "Match event published." }, 201);
    }

    if (action === "quick_status") {
      const status = String(data.status || "");
      if (!VALID_STATUSES.has(status)) throw new Error("Choose a valid match status.");
      const minute = cleanText(data.minute, 20, "Match minute");
      const match = await env.DB.prepare("SELECT id FROM wf_match_centre WHERE id = 1").first();
      if (!match) return json({ success: false, error: "Save a featured match first." }, 409);
      const labels = { live: "Match started", half_time: "Half-time", second_half: "Second half started", extra_time: "Extra time", penalties: "Penalty shoot-out", full_time: "Full-time", postponed: "Match postponed", suspended: "Match suspended" };
      await env.DB.batch([
        env.DB.prepare("UPDATE wf_match_centre SET status = ?, minute = ?, updated_at = ? WHERE id = 1").bind(status, minute, new Date().toISOString()),
        env.DB.prepare("INSERT INTO wf_match_events (event_type, minute, description, created_at) VALUES (?, ?, ?, ?)")
          .bind(status === "half_time" ? "half_time" : status === "full_time" ? "full_time" : "other", minute, labels[status] || "Match status updated", new Date().toISOString())
      ]);
      return json({ success: true, message: (labels[status] || "Match status updated") + "." }, 201);
    }

    if (action === "undo_quick") {
      const latest = await env.DB.prepare("SELECT id, score_delta_home, score_delta_away FROM wf_match_events WHERE quick_action = 1 ORDER BY id DESC LIMIT 1").first();
      if (!latest) return json({ success: false, error: "There is no quick update to undo." }, 409);
      await env.DB.batch([
        env.DB.prepare("UPDATE wf_match_centre SET home_score = MAX(0, home_score - ?), away_score = MAX(0, away_score - ?), updated_at = ? WHERE id = 1")
          .bind(Number(latest.score_delta_home || 0), Number(latest.score_delta_away || 0), new Date().toISOString()),
        env.DB.prepare("DELETE FROM wf_match_events WHERE id = ?").bind(latest.id)
      ]);
      return json({ success: true, message: "Last quick update undone." });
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
