import { currentUser, sha256, validOrigin } from "./_auth.js";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer"
    }
  });
}

async function ensureTrackingColumns(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS fan_voice_submissions (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      contact_whatsapp TEXT NOT NULL DEFAULT '',
      question TEXT NOT NULL DEFAULT '',
      object_key TEXT NOT NULL DEFAULT '',
      file_name TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL DEFAULT '',
      file_size INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'new',
      permission_confirmed INTEGER NOT NULL DEFAULT 0,
      adult_submitter_confirmed INTEGER NOT NULL DEFAULT 0,
      notification_status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      reviewed_at TEXT
    )
  `).run();
  const schema = await env.DB.prepare("PRAGMA table_info(fan_voice_submissions)").all();
  const columns = new Set((schema.results || []).map(column => column.name));
  for (const [name, statement] of [
    ["contributor_account_id", "ALTER TABLE fan_voice_submissions ADD COLUMN contributor_account_id TEXT"],
    ["reference_code", "ALTER TABLE fan_voice_submissions ADD COLUMN reference_code TEXT"],
    ["tracking_token_hash", "ALTER TABLE fan_voice_submissions ADD COLUMN tracking_token_hash TEXT"],
    ["reviewed_email_sent_at", "ALTER TABLE fan_voice_submissions ADD COLUMN reviewed_email_sent_at TEXT"],
    ["approved_email_sent_at", "ALTER TABLE fan_voice_submissions ADD COLUMN approved_email_sent_at TEXT"],
    ["edited_object_key", "ALTER TABLE fan_voice_submissions ADD COLUMN edited_object_key TEXT"]
  ]) {
    if (!columns.has(name)) {
      try { await env.DB.prepare(statement).run(); }
      catch (error) {
        if (!String(error?.message || error).toLowerCase().includes("duplicate column name")) throw error;
      }
    }
  }
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS fan_voice_submissions_contributor_idx ON fan_voice_submissions(contributor_account_id, created_at DESC)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS fan_voice_submissions_tracking_idx ON fan_voice_submissions(tracking_token_hash)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS fan_voice_submissions_reference_idx ON fan_voice_submissions(reference_code)").run();
}

function safeSubmission(row) {
  const statusLabels = {
    new: "Received · awaiting review",
    reviewed: "In review",
    approved: "Approved · awaiting final checks",
    declined: "Not selected",
    published: "Published",
    hidden: "Temporarily unavailable"
  };
  return {
    id: String(row.id || ""),
    displayName: String(row.display_name || "Your submission").slice(0, 80),
    question: String(row.question || "Fan Voices submission").slice(0, 240),
    fileName: String(row.file_name || "Fan video").slice(0, 160),
    status: String(row.status || "new"),
    statusLabel: statusLabels[row.status] || "Received",
    referenceCode: String(row.reference_code || ""),
    createdAt: row.created_at || "",
    reviewedAt: row.reviewed_at || null
  };
}

async function findByPrivateCredential(env, value) {
  const credential = String(value || "").trim();
  if (/^[A-Za-z0-9_-]{43}$/.test(credential)) {
    const tokenHash = await sha256(credential);
    return env.DB.prepare(`
      SELECT id, display_name, question, file_name, mime_type, object_key, edited_object_key, status, reference_code, created_at, reviewed_at
      FROM fan_voice_submissions
      WHERE tracking_token_hash = ?
      LIMIT 1
    `).bind(tokenHash).first();
  }

  const referenceCode = credential.toUpperCase();
  if (!/^WFV-[0-9]{4}-[A-F0-9]{20}$/.test(referenceCode)) return null;
  return env.DB.prepare(`
    SELECT id, display_name, question, file_name, mime_type, object_key, status, reference_code, created_at, reviewed_at
    FROM fan_voice_submissions
    WHERE reference_code = ?
    LIMIT 1
  `).bind(referenceCode).first();
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ success: false, error: "Submission tracking is temporarily unavailable." }, 503);
  try {
    await ensureTrackingColumns(env);
    const url = new URL(request.url);
    const requestedVideoId = String(url.searchParams.get("id") || "").trim();
    if (requestedVideoId) {
      if (!/^[0-9a-f-]{36}$/i.test(requestedVideoId)) return json({ success: false, error: "Video not found." }, 404);
      const user = await currentUser(request, env);
      let submission = null;
      if (user) {
        submission = await env.DB.prepare(`
          SELECT id, object_key, file_name, mime_type
          FROM fan_voice_submissions
          WHERE id = ? AND contributor_account_id = ?
          LIMIT 1
        `).bind(requestedVideoId, user.id).first();
      }
      if (!submission) {
        const credential = request.headers.get("X-Fan-Voice-Tracking-Token") ||
          request.headers.get("X-Fan-Voice-Reference") || "";
        submission = await findByPrivateCredential(env, credential);
        if (!submission || submission.id !== requestedVideoId) return json({ success: false, error: "Video not found." }, 404);
      }
      if (!env.FAN_VOICES_BUCKET) return json({ success: false, error: "Private video storage is temporarily unavailable." }, 503);
      const object = await env.FAN_VOICES_BUCKET.get(submission.object_key);
      if (!object) return json({ success: false, error: "Video not found." }, 404);
      const fileName = String(submission.file_name || "fan-voice-video")
        .replaceAll('"', "_").replaceAll("\\", "_").replaceAll("\r", "_").replaceAll("\n", "_");
      const headers = new Headers();
      headers.set("Content-Type", submission.mime_type || "application/octet-stream");
      headers.set("Content-Disposition", "inline; filename=\"" + fileName + "\"");
      headers.set("Content-Length", String(object.size || 0));
      headers.set("Cache-Control", "private, no-store");
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Referrer-Policy", "no-referrer");
      headers.set("Cross-Origin-Resource-Policy", "same-origin");
      headers.set("Accept-Ranges", "none");
      return new Response(object.body, { status: 200, headers });
    }
    const user = await currentUser(request, env);
    if (!user) return json({ success: true, authenticated: false, submissions: [] });
    const result = await env.DB.prepare(`
      SELECT id, display_name, question, file_name, status, reference_code, created_at, reviewed_at
      FROM fan_voice_submissions
      WHERE contributor_account_id = ?
      ORDER BY created_at DESC
      LIMIT 100
    `).bind(user.id).all();
    return json({
      success: true,
      authenticated: true,
      submissions: (result.results || []).map(safeSubmission)
    });
  } catch (error) {
    console.error("WF Pundit contributor Fan Voices lookup failed:", error);
    return json({ success: false, error: "Your submissions could not be loaded right now." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!validOrigin(request)) return json({ success: false, error: "This request must come from the WF Pundit website." }, 403);
  if (!env.DB) return json({ success: false, error: "Submission tracking is temporarily unavailable." }, 503);
  try {
    const body = await request.json();
    await ensureTrackingColumns(env);
    const row = await findByPrivateCredential(env, body.trackingToken || body.referenceCode || "");
    if (!row) return json({ success: false, error: "We couldn't find a submission with that private link or reference. Check it and try again." }, 404);
    return json({ success: true, submission: safeSubmission(row) });
  } catch (error) {
    console.error("WF Pundit private Fan Voices tracking failed:", error);
    return json({ success: false, error: "We couldn't check that submission right now. Please try again." }, 500);
  }
}


export async function onRequestDelete({ request, env }) {
  if (!validOrigin(request)) return json({ success: false, error: "This request must come from the WF Pundit website." }, 403);
  if (!env.DB || !env.FAN_VOICES_BUCKET) return json({ success: false, error: "Private video storage is temporarily unavailable." }, 503);
  try {
    await ensureTrackingColumns(env);
    const url = new URL(request.url);
    const id = String(url.searchParams.get("id") || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, error: "Video not found." }, 404);

    const user = await currentUser(request, env);
    let submission = null;
    let ownershipMode = "";
    if (user) {
      submission = await env.DB.prepare(`
        SELECT id, object_key, edited_object_key
        FROM fan_voice_submissions
        WHERE id = ? AND contributor_account_id = ?
        LIMIT 1
      `).bind(id, user.id).first();
      if (submission) ownershipMode = "account";
    }
    if (!submission) {
      const credential = request.headers.get("X-Fan-Voice-Tracking-Token") ||
        request.headers.get("X-Fan-Voice-Reference") || "";
      const owned = await findByPrivateCredential(env, credential);
      if (owned && owned.id === id) {
        submission = owned;
        ownershipMode = "credential";
      }
    }
    if (!submission) return json({ success: false, error: "This video could not be found in your own submissions." }, 404);

    const objectKeys = [...new Set([submission.object_key, submission.edited_object_key].filter(Boolean))];
    try {
      for (const key of objectKeys) await env.FAN_VOICES_BUCKET.delete(key);
    } catch (storageError) {
      console.error("WF Pundit contributor video deletion from private storage failed:", storageError);
      return json({ success: false, error: "The video could not be removed from private storage. Please try again." }, 503);
    }

    let result;
    if (ownershipMode === "account") {
      result = await env.DB.prepare(
        "DELETE FROM fan_voice_submissions WHERE id = ? AND contributor_account_id = ?"
      ).bind(id, user.id).run();
    } else {
      const credential = request.headers.get("X-Fan-Voice-Tracking-Token") ||
        request.headers.get("X-Fan-Voice-Reference") || "";
      if (/^[A-Za-z0-9_-]{43}$/.test(String(credential).trim())) {
        result = await env.DB.prepare(
          "DELETE FROM fan_voice_submissions WHERE id = ? AND tracking_token_hash = ?"
        ).bind(id, await sha256(String(credential).trim())).run();
      } else {
        result = await env.DB.prepare(
          "DELETE FROM fan_voice_submissions WHERE id = ? AND reference_code = ?"
        ).bind(id, String(credential).trim().toUpperCase()).run();
      }
    }
    if (!result?.meta?.changes) return json({ success: false, error: "The submission could not be removed. Refresh and try again." }, 409);
    return json({ success: true, deleted: true });
  } catch (error) {
    console.error("WF Pundit contributor Fan Voices deletion failed:", error);
    return json({ success: false, error: "Your video could not be deleted right now. Please try again." }, 500);
  }
}
