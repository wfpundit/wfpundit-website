import { adminAuthorised } from "../_auth.js";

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

async function ensureTable(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS fan_voice_submissions (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      question TEXT NOT NULL DEFAULT '',
      object_key TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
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
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS fan_voice_submissions_created_idx ON fan_voice_submissions(created_at DESC)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS fan_voice_submissions_status_idx ON fan_voice_submissions(status)").run();
  const schema = await env.DB.prepare("PRAGMA table_info(fan_voice_submissions)").all();
  const existingColumns = new Set((schema.results || []).map(column => column.name));
  for (const [name, statement] of [
    ["publication_consent_confirmed", "ALTER TABLE fan_voice_submissions ADD COLUMN publication_consent_confirmed INTEGER NOT NULL DEFAULT 0"],
    ["publication_consent_text", "ALTER TABLE fan_voice_submissions ADD COLUMN publication_consent_text TEXT NOT NULL DEFAULT ''"],
    ["publication_consent_at", "ALTER TABLE fan_voice_submissions ADD COLUMN publication_consent_at TEXT"],
    ["contributor_ack_status", "ALTER TABLE fan_voice_submissions ADD COLUMN contributor_ack_status TEXT NOT NULL DEFAULT 'not_requested'"]
  ]) {
    if (!existingColumns.has(name)) {
      try { await env.DB.prepare(statement).run(); }
      catch (error) {
        if (!String(error?.message || error).toLowerCase().includes("duplicate column name")) throw error;
      }
    }
  }
}

async function loadSubmission(env, id) {
  return env.DB.prepare("SELECT * FROM fan_voice_submissions WHERE id = ? LIMIT 1").bind(id).first();
}

async function getStorageUsage(bucket) {
  let cursor;
  let totalBytes = 0;
  let objectCount = 0;
  do {
    const page = await bucket.list({ limit: 1000, ...(cursor ? { cursor } : {}) });
    for (const object of page.objects || []) {
      totalBytes += Number(object.size || 0);
      objectCount += 1;
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return { total_bytes: totalBytes, object_count: objectCount };
}


export async function onRequestGet({ request, env }) {
  if (!(await adminAuthorised(request, env))) return json({ success: false, error: "Unauthorised" }, 401);
  if (!env.DB || !env.FAN_VOICES_BUCKET) return json({ success: false, error: "Fan Voices storage is not configured." }, 503);

  try {
    await ensureTable(env);
    const url = new URL(request.url);
    const id = String(url.searchParams.get("id") || "").trim();

    if (id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, error: "Submission not found." }, 404);
      const submission = await loadSubmission(env, id);
      if (!submission) return json({ success: false, error: "Submission not found." }, 404);
      const object = await env.FAN_VOICES_BUCKET.get(submission.object_key);
      if (!object) return json({ success: false, error: "The stored video could not be found." }, 404);

      const headers = new Headers();
      headers.set("Content-Type", submission.mime_type || "application/octet-stream");
      headers.set("Content-Disposition", "inline; filename=\"" + String(submission.file_name || "fan-video").replace(/["\\\r\n]/g, "_") + "\"");
      headers.set("Cache-Control", "private, no-store");
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Referrer-Policy", "no-referrer");
      headers.set("Accept-Ranges", "none");
      return new Response(object.body, { status: 200, headers });
    }

    const result = await env.DB.prepare(`
      SELECT id, display_name, country, contact_email, question, file_name,
             mime_type, file_size, status, notification_status, created_at, reviewed_at,
             permission_confirmed, adult_submitter_confirmed, contributor_ack_status,
             publication_consent_confirmed, publication_consent_text, publication_consent_at
      FROM fan_voice_submissions
      ORDER BY created_at DESC
      LIMIT 100
    `).all();

    let storage = null;
    try {
      storage = await getStorageUsage(env.FAN_VOICES_BUCKET);
    } catch (storageError) {
      console.error("WF Pundit Fan Voices storage usage could not be calculated:", storageError);
    }

    return json({ success: true, submissions: result.results || [], storage });
  } catch (error) {
    console.error("WF Pundit Fan Voices admin loading failed:", error);
    return json({ success: false, error: "Unable to load Fan Voices submissions." }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  if (!(await adminAuthorised(request, env))) return json({ success: false, error: "Unauthorised" }, 401);
  try {
    await ensureTable(env);
    const data = await request.json();
    const id = String(data.id || "").trim();
    const status = String(data.status || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(id) || !["reviewed", "approved", "declined", "published"].includes(status)) {
      return json({ success: false, error: "Choose a valid submission and review status." }, 400);
    }
    if (status === "published") {
      const confirmPermission = data.confirmPublicationPermission === true;
      if (!confirmPermission) {
        return json({ success: false, error: "Confirm that publication permission has been independently checked before publishing." }, 400);
      }
      const candidate = await loadSubmission(env, id);
      if (!candidate) return json({ success: false, error: "Submission not found." }, 404);
      if (Number(candidate.publication_consent_confirmed) !== 1 ||
          Number(candidate.permission_confirmed) !== 1 ||
          Number(candidate.adult_submitter_confirmed) !== 1 ||
          !candidate.publication_consent_at ||
          !String(candidate.publication_consent_text || "").trim()) {
        return json({ success: false, error: "This video does not have all required recorded permissions. It cannot be published." }, 409);
      }
    }
    const now = new Date().toISOString();
    const result = await env.DB.prepare(`
      UPDATE fan_voice_submissions
      SET status = ?, updated_at = ?, reviewed_at = ?
      WHERE id = ?
    `).bind(status, now, now, id).run();
    if (!result.meta?.changes) return json({ success: false, error: "Submission not found." }, 404);
    return json({ success: true, message: "Submission status updated." });
  } catch (error) {
    console.error("WF Pundit Fan Voices status update failed:", error);
    return json({ success: false, error: "Could not update this submission." }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  if (!(await adminAuthorised(request, env))) return json({ success: false, error: "Unauthorised" }, 401);
  try {
    await ensureTable(env);
    const data = await request.json();
    const id = String(data.id || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, error: "Choose a valid submission." }, 400);
    const submission = await loadSubmission(env, id);
    if (!submission) return json({ success: false, error: "Submission not found." }, 404);
    await env.FAN_VOICES_BUCKET.delete(submission.object_key);
    await env.DB.prepare("DELETE FROM fan_voice_submissions WHERE id = ?").bind(id).run();
    return json({ success: true, message: "Submission and stored video deleted." });
  } catch (error) {
    console.error("WF Pundit Fan Voices deletion failed:", error);
    return json({ success: false, error: "Could not delete this submission." }, 500);
  }
}
