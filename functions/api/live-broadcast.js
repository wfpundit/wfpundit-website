import { adminAuthorised, countryCodeFromRequest, json, validOrigin } from "./_auth.js";

async function ensureTables(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS wf_live_broadcasts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      intro TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'scheduled',
      scheduled_at TEXT NOT NULL,
      started_at TEXT,
      ended_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `).run();

  // Add the optional photo field to broadcasts created before this update.
  const tableInfo = await env.DB.prepare("PRAGMA table_info(wf_live_broadcasts)").all();
  const columns = new Set((tableInfo.results || []).map(column => column.name));
  if (!columns.has("image_url")) {
    await env.DB.prepare("ALTER TABLE wf_live_broadcasts ADD COLUMN image_url TEXT NOT NULL DEFAULT ''").run();
  }
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS wf_live_broadcast_updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      broadcast_id INTEGER NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (broadcast_id) REFERENCES wf_live_broadcasts(id) ON DELETE CASCADE
    )
  `).run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_wf_live_broadcast_status_schedule ON wf_live_broadcasts(status, scheduled_at)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_wf_live_updates_broadcast_id ON wf_live_broadcast_updates(broadcast_id, id)").run();
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS wf_live_broadcast_views (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      broadcast_id INTEGER NOT NULL,
      visitor_hash TEXT NOT NULL,
      country_code TEXT NOT NULL DEFAULT 'UN',
      created_at TEXT NOT NULL,
      UNIQUE (broadcast_id, visitor_hash),
      FOREIGN KEY (broadcast_id) REFERENCES wf_live_broadcasts(id) ON DELETE CASCADE
    )
  `).run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_wf_live_views_broadcast_country ON wf_live_broadcast_views(broadcast_id, country_code)").run();
}

function cleanText(value, max, label, required = false) {
  const text = String(value ?? "").trim();
  if (required && !text) throw new Error(label + " is required.");
  if (text.length > max) throw new Error(label + " is too long.");
  return text;
}

function cleanImageUrl(value) {
  const text = cleanText(value, 2048, "Broadcast photo");
  if (!text) return "";
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new Error("Upload the broadcast photo using the newsroom photo picker.");
  }
  const key = url.searchParams.get("key") || "";
  if (
    url.protocol !== "https:" ||
    url.hostname !== "www.wfpundit.uk" ||
    url.pathname !== "/api/media" ||
    !key.startsWith("uploads/wf-pundit-")
  ) {
    throw new Error("Use a photo uploaded to WF Pundit's secure media storage.");
  }
  return url.toString();
}

async function activateScheduled(env, now) {
  // Only one broadcast is presented as live at a time. Additional scheduled
  // broadcasts wait until the current broadcast is ended.
  const active = await env.DB.prepare(
    "SELECT id FROM wf_live_broadcasts WHERE status = 'live' LIMIT 1"
  ).first();
  if (active) return;

  const due = await env.DB.prepare(`
    SELECT id, scheduled_at
    FROM wf_live_broadcasts
    WHERE status = 'scheduled' AND scheduled_at <= ?
    ORDER BY scheduled_at ASC, id ASC
    LIMIT 1
  `).bind(now).first();
  if (!due) return;

  await env.DB.prepare(`
    UPDATE wf_live_broadcasts
    SET status = 'live',
        started_at = COALESCE(started_at, scheduled_at),
        updated_at = ?
    WHERE id = ? AND status = 'scheduled'
  `).bind(now, due.id).run();
}

export async function onRequestGet({ request, env }) {
  try {
    await ensureTables(env);
    const now = new Date().toISOString();
    await activateScheduled(env, now);

    const adminView = new URL(request.url).searchParams.get("admin") === "1";
    if (adminView) {
      if (!(await adminAuthorised(request, env))) {
        return json({ success: false, error: "Administrator access is required." }, 401);
      }
      const broadcasts = await env.DB.prepare(`
        SELECT b.id, b.title, b.intro, b.image_url, b.status, b.scheduled_at,
               b.started_at, b.ended_at, b.created_at, b.updated_at,
               (SELECT COUNT(*) FROM wf_live_broadcast_updates u WHERE u.broadcast_id = b.id) AS update_count
        FROM wf_live_broadcasts b
        ORDER BY CASE b.status WHEN 'live' THEN 0 WHEN 'scheduled' THEN 1 WHEN 'draft' THEN 2 ELSE 3 END,
                 COALESCE(b.started_at, b.scheduled_at) DESC, b.id DESC
        LIMIT 30
      `).all();
      const live = (broadcasts.results || []).find(item => item.status === "live") || null;
      if (live) {
        const viewCount = await env.DB.prepare(
          "SELECT COUNT(*) AS total FROM wf_live_broadcast_views WHERE broadcast_id = ?"
        ).bind(live.id).first();
        const countryCounts = await env.DB.prepare(`
          SELECT country_code, COUNT(*) AS views
          FROM wf_live_broadcast_views
          WHERE broadcast_id = ?
          GROUP BY country_code
          ORDER BY views DESC, country_code ASC
        `).bind(live.id).all();
        live.view_count = Number(viewCount?.total || 0);
        live.country_views = (countryCounts.results || []).map(row => ({
          country_code: row.country_code,
          views: Number(row.views || 0)
        }));
      }
      let updates = [];
      if (live) {
        const result = await env.DB.prepare(`
          SELECT id, body, created_at
          FROM wf_live_broadcast_updates
          WHERE broadcast_id = ?
          ORDER BY id DESC
          LIMIT 30
        `).bind(live.id).all();
        updates = (result.results || []).reverse();
      }
      return json({ success: true, broadcasts: broadcasts.results || [], live, updates, server_time: now });
    }

    const publicUrl = new URL(request.url);
    const requestedId = Number(publicUrl.searchParams.get("id") || 0);
    const live = requestedId > 0
      ? await env.DB.prepare(`
          SELECT id, title, intro, image_url, status, scheduled_at, started_at, updated_at
          FROM wf_live_broadcasts WHERE id = ? AND status IN ('live','scheduled') LIMIT 1
        `).bind(requestedId).first()
      : await env.DB.prepare(`
          SELECT id, title, intro, image_url, status, scheduled_at, started_at, updated_at
          FROM wf_live_broadcasts
          WHERE status = 'live'
          ORDER BY started_at DESC, id DESC
          LIMIT 1
        `).first();
    const upcoming = await env.DB.prepare(`
      SELECT id, title, intro, image_url, scheduled_at
      FROM wf_live_broadcasts
      WHERE status = 'scheduled' AND scheduled_at > ?
      ORDER BY scheduled_at ASC, id ASC
      LIMIT 8
    `).bind(now).all();
    if (!live) return json({ success: true, broadcast: null, updates: [], upcoming: upcoming.results || [], server_time: now });
    if (live.status === "scheduled") {
      return json({ success: true, broadcast: live, updates: [], upcoming: upcoming.results || [], server_time: now });
    }

    const result = await env.DB.prepare(`
      SELECT id, body, created_at
      FROM wf_live_broadcast_updates
      WHERE broadcast_id = ?
      ORDER BY id DESC
      LIMIT 40
    `).bind(live.id).all();

    return json({
      success: true,
      broadcast: live,
      updates: (result.results || []).reverse(),
      upcoming: upcoming.results || [],
      server_time: now
    });
  } catch (error) {
    console.error("Live broadcast read failed:", error);
    return json({ success: false, error: "Live broadcast is temporarily unavailable." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (request.method === "POST") {
    try {
      const data = await request.clone().json();
      if (data.action === "track_view") {
        if (!validOrigin(request)) return json({ success: false, error: "This request could not be verified." }, 403);
        await ensureTables(env);
        const id = Number(data.broadcast_id);
        const visitorToken = String(data.visitor_token || "");
        if (!Number.isSafeInteger(id) || id <= 0 || !/^[a-f0-9-]{32,80}$/i.test(visitorToken)) {
          return json({ success: false, error: "Invalid live view record." }, 400);
        }
        const live = await env.DB.prepare(
          "SELECT id FROM wf_live_broadcasts WHERE id = ? AND status = 'live' LIMIT 1"
        ).bind(id).first();
        if (!live) return json({ success: false, error: "This broadcast is no longer live." }, 409);
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(visitorToken));
        const visitorHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
        const countryCode = countryCodeFromRequest(request) || "UN";
        await env.DB.prepare(`
          INSERT OR IGNORE INTO wf_live_broadcast_views (broadcast_id, visitor_hash, country_code, created_at)
          VALUES (?, ?, ?, ?)
        `).bind(id, visitorHash, countryCode, new Date().toISOString()).run();
        return json({ success: true });
      }
    } catch (error) {
      console.error("Live view tracking failed:", error);
      return json({ success: false, error: "Live view could not be recorded." }, 400);
    }
  }
  if (!(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Administrator access is required." }, 401);
  }
  if (!validOrigin(request)) {
    return json({ success: false, error: "This request could not be verified." }, 403);
  }

  try {
    await ensureTables(env);
    const data = await request.json();
    const action = String(data.action || "");
    const now = new Date().toISOString();

    if (action === "save_draft") {
      const title = cleanText(data.title, 140, "Headline", true);
      const intro = cleanText(data.intro, 600, "Introduction");
      const imageUrl = cleanImageUrl(data.image_url);
      const scheduledValue = cleanText(data.scheduled_at || now, 50, "Scheduled time");
      const scheduledMs = Date.parse(scheduledValue);
      if (!Number.isFinite(scheduledMs)) throw new Error("Choose a valid broadcast date and time.");
      const scheduledAt = new Date(scheduledMs).toISOString();
      const created = await env.DB.prepare(`
        INSERT INTO wf_live_broadcasts
          (title, intro, image_url, status, scheduled_at, created_at, updated_at)
        VALUES (?, ?, ?, 'draft', ?, ?, ?)
      `).bind(title, intro, imageUrl, scheduledAt, now, now).run();
      const broadcastId = Number(created.meta?.last_row_id || 0);
      return json({ success: true, broadcast_id: broadcastId, message: "Draft saved privately.", status: "draft" }, 201);
    }

    if (action === "update_draft") {
      const id = Number(data.broadcast_id);
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Choose a valid draft.");
      const title = cleanText(data.title, 140, "Headline", true);
      const intro = cleanText(data.intro, 600, "Introduction");
      const imageUrl = cleanImageUrl(data.image_url);
      const scheduledValue = cleanText(data.scheduled_at || now, 50, "Scheduled time");
      const scheduledMs = Date.parse(scheduledValue);
      if (!Number.isFinite(scheduledMs)) throw new Error("Choose a valid broadcast date and time.");
      const result = await env.DB.prepare(`
        UPDATE wf_live_broadcasts
        SET title = ?, intro = ?, image_url = ?, scheduled_at = ?, updated_at = ?
        WHERE id = ? AND status = 'draft'
      `).bind(title, intro, imageUrl, new Date(scheduledMs).toISOString(), now, id).run();
      if (!result.meta?.changes) return json({ success: false, error: "This draft is no longer available." }, 404);
      return json({ success: true, message: "Draft updated.", broadcast_id: id, status: "draft" });
    }

    if (action === "publish_draft") {
      const id = Number(data.broadcast_id);
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Choose a valid draft.");
      const title = cleanText(data.title, 140, "Headline", true);
      const intro = cleanText(data.intro, 600, "Introduction");
      const imageUrl = cleanImageUrl(data.image_url);
      const result = await env.DB.prepare(`
        UPDATE wf_live_broadcasts
        SET title = ?, intro = ?, image_url = ?, status = 'live',
            started_at = ?, updated_at = ?
        WHERE id = ? AND status = 'draft'
      `).bind(title, intro, imageUrl, now, now, id).run();
      if (!result.meta?.changes) return json({ success: false, error: "This draft is no longer available." }, 404);
      return json({ success: true, message: "Your draft is now live.", broadcast_id: id, status: "live", share_url: "https://www.wfpundit.uk/?live=" + id });
    }

    if (action === "schedule_draft") {
      const id = Number(data.broadcast_id);
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Choose a valid draft.");
      const scheduledValue = cleanText(data.scheduled_at, 50, "Scheduled time", true);
      const scheduledMs = Date.parse(scheduledValue);
      if (!Number.isFinite(scheduledMs) || scheduledMs <= Date.now()) throw new Error("Choose a future UK date and time.");
      const result = await env.DB.prepare(`
        UPDATE wf_live_broadcasts
        SET status = 'scheduled', scheduled_at = ?, updated_at = ?
        WHERE id = ? AND status = 'draft'
      `).bind(new Date(scheduledMs).toISOString(), now, id).run();
      if (!result.meta?.changes) return json({ success: false, error: "This draft is no longer available." }, 404);
      return json({ success: true, message: "Draft scheduled. Its public preview link is ready.", broadcast_id: id, status: "scheduled", share_url: "https://www.wfpundit.uk/?live=" + id });
    }

    if (action === "delete_draft") {
      const id = Number(data.broadcast_id);
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Choose a valid draft.");
      const result = await env.DB.prepare("DELETE FROM wf_live_broadcasts WHERE id = ? AND status = 'draft'").bind(id).run();
      if (!result.meta?.changes) return json({ success: false, error: "This draft is no longer available." }, 404);
      return json({ success: true, message: "Draft deleted." });
    }

    if (action === "create") {
      const title = cleanText(data.title, 140, "Headline", true);
      const intro = cleanText(data.intro, 600, "Introduction");
      const imageUrl = cleanImageUrl(data.image_url);
      const scheduledValue = cleanText(data.scheduled_at, 50, "Scheduled time", true);
      const scheduledMs = Date.parse(scheduledValue);
      if (!Number.isFinite(scheduledMs)) throw new Error("Choose a valid broadcast date and time.");
      const scheduledAt = new Date(scheduledMs).toISOString();
      const startsNow = scheduledMs <= Date.now();
      const status = startsNow ? "live" : "scheduled";
      const created = await env.DB.prepare(`
        INSERT INTO wf_live_broadcasts
          (title, intro, image_url, status, scheduled_at, started_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(title, intro, imageUrl, status, scheduledAt, startsNow ? now : null, now, now).run();
      const broadcastId = Number(created.meta?.last_row_id || 0);
      return json({
        success: true,
        broadcast_id: broadcastId,
        share_url: broadcastId ? "https://www.wfpundit.uk/?live=" + broadcastId : "",
        message: startsNow ? "Your broadcast is now live." : "Your broadcast has been scheduled.",
        status
      }, 201);
    }

    const id = Number(data.broadcast_id);
    if (!Number.isSafeInteger(id) || id <= 0) {
      return json({ success: false, error: "Choose a valid broadcast." }, 400);
    }

    if (action === "publish_update") {
      const body = cleanText(data.body, 1800, "Live update", true);
      const live = await env.DB.prepare("SELECT id FROM wf_live_broadcasts WHERE id = ? AND status = 'live'").bind(id).first();
      if (!live) return json({ success: false, error: "This broadcast is no longer live." }, 409);
      await env.DB.prepare("INSERT INTO wf_live_broadcast_updates (broadcast_id, body, created_at) VALUES (?, ?, ?)").bind(id, body, now).run();
      await env.DB.prepare("UPDATE wf_live_broadcasts SET updated_at = ? WHERE id = ?").bind(now, id).run();
      return json({ success: true, message: "Live update published." }, 201);
    }

    if (action === "end") {
      const result = await env.DB.prepare(`
        UPDATE wf_live_broadcasts
        SET status = 'ended', ended_at = ?, updated_at = ?
        WHERE id = ? AND status = 'live'
      `).bind(now, now, id).run();
      if (!result.meta?.changes) return json({ success: false, error: "This broadcast is no longer live." }, 409);
      return json({ success: true, message: "Broadcast ended. The LIVE indicator has been removed." });
    }

    if (action === "cancel") {
      const result = await env.DB.prepare(`
        UPDATE wf_live_broadcasts
        SET status = 'cancelled', updated_at = ?
        WHERE id = ? AND status = 'scheduled'
      `).bind(now, id).run();
      if (!result.meta?.changes) return json({ success: false, error: "Only a scheduled broadcast can be cancelled." }, 409);
      return json({ success: true, message: "Scheduled broadcast cancelled." });
    }

    return json({ success: false, error: "Choose a valid live broadcast action." }, 400);
  } catch (error) {
    console.error("Live broadcast update failed:", error);
    return json({ success: false, error: error.message || "Could not update the live broadcast." }, 400);
  }
}
