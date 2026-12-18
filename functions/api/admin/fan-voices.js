import { adminAuthorised, validOrigin } from "../_auth.js";
import { buildFeedbackSection } from "../_email-feedback.js";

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
      contact_whatsapp TEXT NOT NULL DEFAULT '',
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
    ["contributor_ack_status", "ALTER TABLE fan_voice_submissions ADD COLUMN contributor_ack_status TEXT NOT NULL DEFAULT 'not_requested'"],
    ["edited_object_key", "ALTER TABLE fan_voice_submissions ADD COLUMN edited_object_key TEXT"],
    ["edited_file_name", "ALTER TABLE fan_voice_submissions ADD COLUMN edited_file_name TEXT"],
    ["edited_mime_type", "ALTER TABLE fan_voice_submissions ADD COLUMN edited_mime_type TEXT"],
    ["edited_file_size", "ALTER TABLE fan_voice_submissions ADD COLUMN edited_file_size INTEGER NOT NULL DEFAULT 0"],
    ["contact_whatsapp", "ALTER TABLE fan_voice_submissions ADD COLUMN contact_whatsapp TEXT NOT NULL DEFAULT ''"],
    ["contributor_account_id", "ALTER TABLE fan_voice_submissions ADD COLUMN contributor_account_id TEXT"],
    ["reference_code", "ALTER TABLE fan_voice_submissions ADD COLUMN reference_code TEXT"],
    ["tracking_token_hash", "ALTER TABLE fan_voice_submissions ADD COLUMN tracking_token_hash TEXT"],
    ["reviewed_email_sent_at", "ALTER TABLE fan_voice_submissions ADD COLUMN reviewed_email_sent_at TEXT"],
    ["approved_email_sent_at", "ALTER TABLE fan_voice_submissions ADD COLUMN approved_email_sent_at TEXT"],
    ["published_email_sent_at", "ALTER TABLE fan_voice_submissions ADD COLUMN published_email_sent_at TEXT"],
    ["declined_email_sent_at", "ALTER TABLE fan_voice_submissions ADD COLUMN declined_email_sent_at TEXT"],
    ["source_channel", "ALTER TABLE fan_voice_submissions ADD COLUMN source_channel TEXT NOT NULL DEFAULT 'Website'"],
    ["permission_verified_by", "ALTER TABLE fan_voice_submissions ADD COLUMN permission_verified_by TEXT"],
    ["permission_verified_at", "ALTER TABLE fan_voice_submissions ADD COLUMN permission_verified_at TEXT"],
    ["stream_uid", "ALTER TABLE fan_voice_submissions ADD COLUMN stream_uid TEXT"],
    ["stream_status", "ALTER TABLE fan_voice_submissions ADD COLUMN stream_status TEXT NOT NULL DEFAULT 'not_configured'"],
    ["stream_error", "ALTER TABLE fan_voice_submissions ADD COLUMN stream_error TEXT NOT NULL DEFAULT ''"],
    ["subtitle_vtt", "ALTER TABLE fan_voice_submissions ADD COLUMN subtitle_vtt TEXT NOT NULL DEFAULT ''"],
    ["subtitle_word_timings", "ALTER TABLE fan_voice_submissions ADD COLUMN subtitle_word_timings TEXT NOT NULL DEFAULT '[]'"],
    ["subtitle_settings", "ALTER TABLE fan_voice_submissions ADD COLUMN subtitle_settings TEXT NOT NULL DEFAULT '{}'"],
    ["editor_draft_json", "ALTER TABLE fan_voice_submissions ADD COLUMN editor_draft_json TEXT NOT NULL DEFAULT '{}'"]
  ]) {
    if (!existingColumns.has(name)) {
      try { await env.DB.prepare(statement).run(); }
      catch (error) {
        if (!String(error?.message || error).toLowerCase().includes("duplicate column name")) throw error;
      }
    }
  }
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
  `).bind("If you could change one thing about women's football, what would it be and why?", new Date().toISOString()).run();
}

async function loadSubmission(env, id) {
  return env.DB.prepare("SELECT * FROM fan_voice_submissions WHERE id = ? LIMIT 1").bind(id).first();
}

function streamConfig(env) {
  const accountId = String(env.CLOUDFLARE_STREAM_ACCOUNT_ID || "").trim();
  const apiToken = String(env.CLOUDFLARE_STREAM_API_TOKEN || "").trim();
  return accountId && apiToken ? { accountId, apiToken } : null;
}

async function streamRequest(env, path, options = {}) {
  const config = streamConfig(env);
  if (!config) throw new Error("Cloudflare Stream credentials are not configured.");
  const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" +
    encodeURIComponent(config.accountId) + "/stream" + path, {
      method: options.method || "GET",
      headers: {
        "Authorization": "Bearer " + config.apiToken,
        ...(options.body ? { "Content-Type": "application/json" } : {})
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {})
    });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    const details = (payload.errors || []).map(error => error.message).filter(Boolean).join("; ");
    throw new Error(details || "Cloudflare Stream returned HTTP " + response.status + ".");
  }
  return payload.result || {};
}

async function createAdaptiveStream(env, file, id, fileName) {
  if (!streamConfig(env)) return { status: "not_configured", uid: "" };
  const config = streamConfig(env);
  const form = new FormData();
  form.append("file", file, fileName);
  form.append("meta", JSON.stringify({ name: fileName, submissionId: id, source: "WF Pundit Fan Voices" }));
  const upload = await fetch("https://api.cloudflare.com/client/v4/accounts/" +
    encodeURIComponent(config.accountId) + "/stream", {
      method: "POST",
      headers: { "Authorization": "Bearer " + config.apiToken },
      body: form
    });
  const payload = await upload.json().catch(() => ({}));
  const uid = String(payload.result?.uid || "");
  if (!upload.ok || payload.success === false || !uid) {
    const details = (payload.errors || []).map(error => error.message).filter(Boolean).join("; ");
    throw new Error(details || "Cloudflare Stream could not accept the edited video.");
  }
  try {
    await streamRequest(env, "/" + encodeURIComponent(uid), {
      method: "POST",
      body: { requireSignedURLs: true, allowedOrigins: ["www.wfpundit.uk", "wfpundit.uk"] }
    });
  } catch (error) {
    await streamRequest(env, "/" + encodeURIComponent(uid), { method: "DELETE" }).catch(() => {});
    throw new Error("The video uploaded, but private playback protection could not be enabled: " + error.message);
  }
  return { status: "processing", uid };
}

async function removeAdaptiveStream(env, uid) {
  if (!uid || !streamConfig(env)) return;
  try {
    await streamRequest(env, "/" + encodeURIComponent(uid), { method: "DELETE" });
  } catch (error) {
    console.error("WF Pundit adaptive video cleanup failed:", uid, error);
  }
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



function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function submissionReference(submission) {
  if (submission.reference_code) return String(submission.reference_code);
  const year = new Date(submission.created_at || Date.now()).getUTCFullYear();
  return "WFV-" + year + "-" + String(submission.id || "").replace(/-/g, "").slice(0, 8).toUpperCase();
}

async function sendContributorStatusEmail(env, submission, status) {
  const email = String(submission.contact_email || "").trim();
  if (!email || !env.RESEND_API_KEY) return false;
  const statusCopy = {
    reviewed: { label: "In Review", heading: "Your video is in review.", explanation: "Your video has moved into the WF Pundit editorial review stage. It remains private and has not been published." },
    approved: { label: "Approved", heading: "Your video has been approved for follow-up.", explanation: "Your video has been approved for the next stage of our editorial process. Approval is not publication: it will only appear publicly after the final checks and an editor explicitly publishes it." },
    published: { label: "Published", heading: "Your Fan Voice is now published.", explanation: "Great news — your video has passed the final editorial checks and has been published in the WF Pundit Fan Voices collection. Thank you for sharing your voice with our community." },
    declined: { label: "Not selected", heading: "An update about your Fan Voices submission.", explanation: "Thank you for sending your video to WF Pundit. After editorial review, we’re sorry to let you know that this submission will not be published. We appreciate the time you took to contribute and your interest in women’s football." }
  };
  const copy = statusCopy[status];
  if (!copy) return false;
  const statusLabel = copy.label;
  const explanation = copy.explanation;
  const from = String(env.RESEND_NO_REPLY_FROM_EMAIL || env.RESEND_FROM_EMAIL || "WF Pundit <noreply@wfpundit.uk>").trim();
  const name = escapeHtml(submission.display_name || "there");
  const reference = escapeHtml(submissionReference(submission));
  const html = '<div style="margin:0;background:#f2f5f9;padding:28px 12px;font-family:Arial,sans-serif;color:#16263b">' +
    '<div style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #dfe7f0;border-radius:14px;overflow:hidden">' +
    '<div style="padding:24px 28px;background:#0b1b2d;color:#fff;border-bottom:4px solid #d9ad62"><div style="font-size:23px;font-weight:900;letter-spacing:1px">WF PUNDIT</div><div style="margin-top:7px;color:#c2d2e5;font-size:10px;letter-spacing:1.6px">FAN VOICES · STATUS UPDATE</div></div>' +
    '<div style="padding:28px"><h1 style="margin:0 0 14px;font-size:23px;color:#14253d">' + copy.heading + '</h1>' +
    '<p style="color:#5b6b7f;line-height:1.7">Hello ' + name + ',</p>' +
    '<p style="color:#5b6b7f;line-height:1.7">' + explanation + '</p>' +
    '<div style="padding:16px;border:1px solid #dfe7f0;border-radius:10px;background:#f7f9fc"><div style="font-size:10px;color:#718198;font-weight:800;letter-spacing:1px">YOUR SUBMISSION REFERENCE</div><div style="margin-top:6px;font-size:18px;font-weight:900;color:#173451">' + reference + '</div></div>' +
    '<p style="margin:20px 0 0;color:#718198;font-size:12px;line-height:1.7">Thank you for contributing to the women’s-football conversation. For help, contact <a href="mailto:support@wfpundit.uk" style="color:#1e65a5">WF Pundit Support</a>.</p></div>' +
    '<div style="padding:0 28px 28px">' + buildFeedbackSection() + '</div></div>';
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      replyTo: "support@wfpundit.uk",
      to: [email],
      subject: "Your Fan Voices video is " + statusLabel + " | " + submissionReference(submission),
      html,
      text: [
        "Hello " + (submission.display_name || "there") + ",",
        "Your Fan Voices video is " + statusLabel + ".",
        explanation,
        "Reference: " + submissionReference(submission),
        "",
        "Help us make WF Pundit better.",
        "Have a suggestion, spotted something we could improve, or have an idea for a story you’d like us to cover? We’d love to hear from you.",
        "Share your thoughts with us at support@wfpundit.uk.",
        "Your feedback helps us deliver better women’s football coverage",
        "",
        "WF Pundit Support: support@wfpundit.uk"
      ].join("\\n")
    })
  });
  if (!response.ok) {
    console.error("WF Pundit Fan Voices status email failed:", response.status, (await response.text()).slice(0, 400));
    return false;
  }
  return true;
}

export async function onRequestGet({ request, env }) {
  if (!(await adminAuthorised(request, env))) return json({ success: false, authenticated: false, code: "UNAUTHORISED", error: "Your administrator session could not be verified. Please sign in to the WF Pundit admin dashboard." }, 401);
  if (!env.DB) return json({ success: false, authenticated: true, code: "FAN_VOICES_DATABASE_MISSING", error: "Your administrator session is verified, but the Fan Voices database binding (DB) is unavailable in this Pages environment." }, 503);

  try {
    await ensureTable(env);
    const url = new URL(request.url);
    const id = String(url.searchParams.get("id") || "").trim();

    if (id && url.searchParams.get("metadata") === "1") {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, error: "Submission not found." }, 404);
      const saved = await env.DB.prepare("SELECT id, subtitle_vtt, subtitle_word_timings, subtitle_settings, editor_draft_json FROM fan_voice_submissions WHERE id = ? LIMIT 1").bind(id).first();
      if (!saved) return json({ success: false, error: "Submission not found." }, 404);
      let wordTimings = [], settings = {}, draft = {};
      try { wordTimings = JSON.parse(saved.subtitle_word_timings || "[]"); } catch (error) {}
      try { settings = JSON.parse(saved.subtitle_settings || "{}"); } catch (error) {}
      try { draft = JSON.parse(saved.editor_draft_json || "{}"); } catch (error) {}
      return json({ success: true, subtitles: { vtt: saved.subtitle_vtt || "", wordTimings: Array.isArray(wordTimings) ? wordTimings : [], settings: settings && typeof settings === "object" ? settings : {} }, draft: draft && typeof draft === "object" ? draft : {} });
    }
    if (id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, error: "Submission not found." }, 404);
      if (!env.FAN_VOICES_BUCKET) return json({ success: false, authenticated: true, code: "FAN_VOICES_BUCKET_MISSING", error: "Your administrator session is verified and the submission record is available, but the Fan Voices video-storage bucket binding (FAN_VOICES_BUCKET) is missing. The original video cannot be opened until the R2 binding is restored." }, 503);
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
      SELECT id, display_name, country, contact_email, contact_whatsapp, question, file_name,
             mime_type, file_size, status, notification_status, created_at, reviewed_at,
             edited_object_key, edited_file_name, edited_mime_type, edited_file_size,
             permission_confirmed, adult_submitter_confirmed, contributor_ack_status, reviewed_email_sent_at, approved_email_sent_at, published_email_sent_at, declined_email_sent_at,
             publication_consent_confirmed, publication_consent_text, publication_consent_at, source_channel, permission_verified_by, permission_verified_at, stream_uid, stream_status, stream_error
      FROM fan_voice_submissions
      ORDER BY created_at DESC
      LIMIT 100
    `).all();

    let storage = null;
    let storageError = "";
    if (!env.FAN_VOICES_BUCKET) {
      storageError = "The Fan Voices R2 binding (FAN_VOICES_BUCKET) is missing. Submission records can still be reviewed, but video playback and edited-video storage require this binding.";
    } else {
      try {
        storage = await getStorageUsage(env.FAN_VOICES_BUCKET);
      } catch (error) {
        console.error("WF Pundit Fan Voices storage usage could not be calculated:", error);
        storageError = "The Fan Voices storage bucket is configured but its usage could not be read. Video review may still be available.";
      }
    }

    return json({ success: true, authenticated: true, submissions: result.results || [], storage, storageError });
  } catch (error) {
    console.error("WF Pundit Fan Voices admin loading failed:", error);
    const detail = String(error?.message || error || "Unknown D1 error").slice(0, 240);
    return json({
      success: false,
      authenticated: true,
      code: "FAN_VOICES_INBOX_LOAD_FAILED",
      error: "Your administrator session is verified, but the Fan Voices inbox query failed. Check the production D1 binding and Fan Voices table. Diagnostic: " + detail
    }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!(await adminAuthorised(request, env))) return json({ success: false, error: "Unauthorised" }, 401);
  if (!validOrigin(request)) return json({ success: false, error: "This request must come from the WF Pundit review page." }, 403);
  if (!env.DB) return json({ success: false, authenticated: true, code: "FAN_VOICES_DATABASE_MISSING", error: "The Fan Voices database binding (DB) is unavailable." }, 503);
  if (!env.FAN_VOICES_BUCKET) return json({ success: false, authenticated: true, code: "FAN_VOICES_BUCKET_MISSING", error: "The Fan Voices R2 bucket binding (FAN_VOICES_BUCKET) is missing. Your edited video has not been saved." }, 503);
  try {
    await ensureTable(env);
    const form = await request.formData();
    const id = String(form.get("id") || "").trim();
    const file = form.get("video");
    if (!id) {
      const source = String(form.get("source_channel") || "").trim();
      const displayName = String(form.get("display_name") || "").trim().slice(0, 100);
      const country = String(form.get("country") || "").trim().slice(0, 100);
      const email = String(form.get("contact_email") || "").trim().slice(0, 254);
      const whatsapp = String(form.get("contact_whatsapp") || "").trim().slice(0, 40);
      const question = String(form.get("question") || "").trim().slice(0, 240);
      const permission = form.get("permission_confirmed") === "true";
      const adult = form.get("adult_submitter_confirmed") === "true";
      const publication = form.get("publication_consent_confirmed") === "true";
      const permissionText = String(form.get("publication_consent_text") || "").trim().slice(0, 1000);
      const quickDirect = form.get("quick_direct_publish") === "true";
      const permissionVerifier = String(form.get("permission_verified_by") || "").trim().slice(0, 100);
      if (!["WhatsApp", "Gmail"].includes(source) && !(source === "Quick Upload" && quickDirect)) return json({ success: false, error: "Choose WhatsApp or Gmail, or use the verified Quick Upload path." }, 400);
      if (quickDirect && (source !== "Quick Upload" || !permission || !adult || !publication || permissionText.length < 12 || permissionVerifier.length < 2)) {
        return json({ success: false, error: "Quick publishing requires all three permission confirmations, written publication-permission evidence, and the adult editor verification name." }, 400);
      }
      if (displayName.length < 2) return json({ success: false, error: "Enter the fan name or agreed display name." }, 400);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ success: false, error: "Enter a valid email address." }, 400);
      if (!file || typeof file.arrayBuffer !== "function") return json({ success: false, error: "Choose a video file to upload." }, 400);
      const mimeType = String(file.type || "").toLowerCase().split(";")[0].trim();
      const extension = mimeType === "video/mp4" ? "mp4" : mimeType === "video/quicktime" ? "mov" : mimeType === "video/webm" ? "webm" : "";
      if (!extension) return json({ success: false, error: "Choose an MP4, MOV or WebM video." }, 400);
      if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > 100_000_000) return json({ success: false, error: "The video must be under 100 MB." }, 413);
      const manualId = crypto.randomUUID();
      const now = new Date().toISOString();
      const objectKey = "fan-voices-originals/manual/" + new Date().getUTCFullYear() + "/" + manualId + "." + extension;
      const fileName = String(file.name || ("fan-voice-" + manualId.slice(0, 8) + "." + extension)).replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 160);
      try {
        await env.FAN_VOICES_BUCKET.put(objectKey, await file.arrayBuffer(), {
          httpMetadata: { contentType: mimeType, contentDisposition: "inline", cacheControl: "private, no-store" },
          customMetadata: { purpose: quickDirect ? "WF Pundit Fan Voices quick-publish original" : "WF Pundit Fan Voices private manual intake", submissionId: manualId, sourceChannel: source }
        });
        await env.DB.prepare("INSERT INTO fan_voice_submissions (id, display_name, country, contact_email, contact_whatsapp, question, object_key, file_name, mime_type, file_size, status, permission_confirmed, adult_submitter_confirmed, notification_status, created_at, updated_at, publication_consent_confirmed, publication_consent_text, publication_consent_at, source_channel, permission_verified_by, permission_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, 'manual', ?, ?, ?, ?, ?, ?, ?, ?)").bind(manualId, displayName, country, email, whatsapp, question, objectKey, fileName, mimeType, file.size, permission ? 1 : 0, adult ? 1 : 0, now, now, publication && permission && adult && permissionText ? 1 : 0, publication && permission && adult ? permissionText : "", publication && permission && adult && permissionText ? now : null, source, quickDirect ? permissionVerifier : null, quickDirect ? now : null).run();
      } catch (error) {
        await env.FAN_VOICES_BUCKET.delete(objectKey).catch(() => {});
        throw error;
      }
      return json({ success: true, id: manualId, message: quickDirect ? "Video uploaded. It is ready for subtitles, branding and direct publication." : "Video added to the private review inbox. It has not been published." });
    }
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, error: "Choose a valid submission." }, 400);
    if (!file || typeof file.arrayBuffer !== "function") return json({ success: false, error: "Render the edited video before saving it." }, 400);
    const mimeType = String(file.type || "").toLowerCase().split(";")[0].trim();
    const extension = mimeType === "video/mp4" ? "mp4" : mimeType === "video/webm" ? "webm" : "";
    if (!extension) return json({ success: false, error: "The editor must export an MP4 or WebM video." }, 400);
    if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > 100_000_000) {
      return json({ success: false, error: "The edited video must be under 100 MB. Reduce the export quality and try again." }, 413);
    }
    const submission = await loadSubmission(env, id);
    if (!submission) return json({ success: false, error: "Submission not found." }, 404);
    const updatedQuestion = form.has("question") ? String(form.get("question") || "").trim().slice(0, 240) : null;

    const objectKey = "fan-voices-edited/" + new Date().getUTCFullYear() + "/" + id + "-" + crypto.randomUUID() + "." + extension;
    const fileName = "wfpundit-fan-voice-" + id.slice(0, 8) + "." + extension;
    await env.FAN_VOICES_BUCKET.put(objectKey, await file.arrayBuffer(), {
      httpMetadata: {
        contentType: mimeType,
        contentDisposition: "inline",
        cacheControl: "private, no-store"
      },
      customMetadata: {
        purpose: "WF Pundit Fan Voices edited publication copy",
        submissionId: id,
        source: "editorial-studio"
      }
    });
    const previousEditedKey = submission.edited_object_key;
    // Fan Voices remains on R2 progressive MP4 delivery. Do not upload to
    // the paid Cloudflare Stream service, even if Stream credentials exist.
    const streamUid = "";
    const streamStatus = "r2_only";
    const streamError = "";
    await env.DB.prepare(`
      UPDATE fan_voice_submissions
      SET edited_object_key = ?, edited_file_name = ?, edited_mime_type = ?,
          edited_file_size = ?, stream_uid = ?, stream_status = ?, stream_error = ?,
          question = CASE WHEN ? IS NULL THEN question ELSE ? END,
          status = CASE WHEN status = 'published' THEN 'approved' ELSE status END,
          updated_at = ?
      WHERE id = ?
    `).bind(objectKey, fileName, mimeType, file.size, streamUid || null, streamStatus, streamError, updatedQuestion, updatedQuestion, new Date().toISOString(), id).run();
    if (previousEditedKey && previousEditedKey !== objectKey) {
      await env.FAN_VOICES_BUCKET.delete(previousEditedKey).catch(error => {
        console.error("Previous edited Fan Voices copy could not be removed:", error);
      });
    }
    if (submission.stream_uid && submission.stream_uid !== streamUid) {
      await removeAdaptiveStream(env, submission.stream_uid);
    }
    const streamMessage = " Fan Voices playback is using the optimized R2 MP4 copy; paid Cloudflare Stream is not used.";
    return json({ success: true, message: "The branded video has been saved privately. The original submission remains unchanged." + streamMessage, fileName, editedObjectKey: objectKey, fileSize: file.size, streamStatus, streamError });
  } catch (error) {
    console.error("WF Pundit Fan Voices edited video save failed:", error);
    return json({ success: false, error: "Could not save the edited video. Please try again." }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  if (!(await adminAuthorised(request, env))) return json({ success: false, error: "Your administrator session could not be verified. Sign in again and retry." }, 401);
  try {
    await ensureTable(env);
    const data = await request.json();
    const id = String(data.id || "").trim();
    const status = String(data.status || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, error: "Choose a valid submission." }, 400);
    if (status === "save_editor_draft") {
      const draft = data.draft && typeof data.draft === "object" ? data.draft : {};
      const serialized = JSON.stringify(draft);
      if (serialized.length > 180000) return json({ success: false, error: "This editing draft is too large to save. Remove any unusually large text or logo data and retry." }, 413);
      const result = await env.DB.prepare("UPDATE fan_voice_submissions SET editor_draft_json = ?, updated_at = ? WHERE id = ?").bind(serialized, new Date().toISOString(), id).run();
      if (!result.meta?.changes) return json({ success: false, error: "Submission not found." }, 404);
      return json({ success: true, message: "Video editing draft saved." });
    }
    if (status === "delete_subtitles") {
      const saved = await env.DB.prepare("SELECT editor_draft_json FROM fan_voice_submissions WHERE id = ? LIMIT 1").bind(id).first();
      if (!saved) return json({ success: false, error: "Submission not found." }, 404);
      let draft = {};
      try { draft = JSON.parse(saved.editor_draft_json || "{}"); } catch (error) {}
      for (const key of ["subtitleVtt","subtitleWordTimings","subtitleOffsetX","subtitleOffsetY","subtitleScale","subtitleEnabled"]) delete draft[key];
      const result = await env.DB.prepare("UPDATE fan_voice_submissions SET subtitle_vtt = '', subtitle_word_timings = '[]', subtitle_settings = ?, editor_draft_json = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify({offsetX:0,offsetY:0,scale:1,enabled:false}), JSON.stringify(draft), new Date().toISOString(), id).run();
      if (!result.meta?.changes) return json({ success: false, error: "Submission not found." }, 404);
      return json({ success: true, message: "Saved subtitles deleted for this video." });
    }
    if (status === "save_subtitles") {
      const vtt = String(data.vtt || "");
      const timings = Array.isArray(data.wordTimings) ? data.wordTimings : [];
      const settings = data.settings && typeof data.settings === "object" ? data.settings : {};
      if (vtt.length > 100000 || timings.length > 12000) return json({ success: false, error: "Subtitle data is too large to save." }, 413);
      const cleanTimings = timings.slice(0,12000).map(item => ({ word: String(item.word || "").slice(0,80), start: Math.max(0, Number(item.start) || 0), end: Math.max(0, Number(item.end) || 0) })).filter(item => item.word && item.end > item.start);
      const cleanSettings = { offsetX: Math.max(-2000,Math.min(2000,Number(settings.offsetX)||0)), offsetY: Math.max(-2000,Math.min(2000,Number(settings.offsetY)||0)), scale: Math.max(.65,Math.min(2.25,Number(settings.scale)||1)), enabled: settings.enabled !== false, timeOrigin: Math.max(0,Math.min(86400,Number(settings.timeOrigin)||0)) };
      const result = await env.DB.prepare("UPDATE fan_voice_submissions SET subtitle_vtt = ?, subtitle_word_timings = ?, subtitle_settings = ?, updated_at = ? WHERE id = ?").bind(vtt, JSON.stringify(cleanTimings), JSON.stringify(cleanSettings), new Date().toISOString(), id).run();
      if (!result.meta?.changes) return json({ success: false, error: "Submission not found." }, 404);
      return json({ success: true, message: "Generated subtitles and their layout have been saved to this submission." });
    }
    if (status === "record_permissions") {
      const publication = data.publicationConsentConfirmed === true;
      const everyone = data.permissionConfirmed === true;
      const adultGuardian = data.adultGuardianConfirmed === true;
      const verifier = String(data.verifiedBy || "").trim().slice(0, 100);
      const evidence = String(data.consentEvidence || "").trim().slice(0, 1000);
      if (!publication || !everyone || !adultGuardian) return json({ success: false, error: "All three permission checks must be verified before saving this permission record." }, 400);
      if (verifier.length < 2) return json({ success: false, error: "Enter the name of the adult editor who verified the permissions." }, 400);
      const candidate = await loadSubmission(env, id);
      if (!candidate) return json({ success: false, error: "Submission not found." }, 404);
      const manualSource = ["WhatsApp", "Gmail"].includes(String(candidate.source_channel || ""));
      if (!manualSource && evidence.length < 12) return json({ success: false, error: "Add the written permission or a clear note identifying where the original written permission is held." }, 400);
      const now = new Date().toISOString();
      const result = await env.DB.prepare("UPDATE fan_voice_submissions SET publication_consent_confirmed = 1, permission_confirmed = 1, adult_submitter_confirmed = 1, publication_consent_text = CASE WHEN ? = '' THEN publication_consent_text ELSE ? END, publication_consent_at = ?, permission_verified_by = ?, permission_verified_at = ?, updated_at = ? WHERE id = ?").bind(evidence, evidence, now, verifier, now, now, id).run();
      if (!result.meta?.changes) return json({ success: false, error: "Submission not found." }, 404);
      return json({ success: true, message: "Permission record saved. The publishing checks have been refreshed.", verifiedBy: verifier, verifiedAt: now });
    }
    if (!["reviewed", "approved", "declined", "published", "hidden"].includes(status)) return json({ success: false, error: "Choose a valid submission action." }, 400);
    const candidate = await loadSubmission(env, id);
    if (!candidate) return json({ success: false, error: "Submission not found." }, 404);
    if (status === "hidden") {
      const candidate = await loadSubmission(env, id);
      if (!candidate) return json({ success: false, error: "Submission not found." }, 404);
      if (candidate.status !== "published") return json({ success: false, error: "Only a published Fan Voice can be hidden from the homepage." }, 409);
    }
    if (status === "published") {
      if (data.confirmPublicationPermission !== true) return json({ success: false, error: "Confirm that publication permission has been independently checked before publishing." }, 400);
      const candidate = await loadSubmission(env, id);
      if (!candidate) return json({ success: false, error: "Submission not found." }, 404);
      const missing = [];
      if (Number(candidate.publication_consent_confirmed) !== 1) missing.push("recorded publication consent");
      if (Number(candidate.permission_confirmed) !== 1) missing.push("permission from everyone identifiable");
      if (Number(candidate.adult_submitter_confirmed) !== 1) missing.push("adult / parent or guardian confirmation");
      if (!candidate.publication_consent_at) missing.push("recorded consent date");
      const manualSource = ["WhatsApp", "Gmail"].includes(String(candidate.source_channel || ""));
      if (!manualSource && !String(candidate.publication_consent_text || "").trim()) missing.push("stored consent wording");
      if (!candidate.edited_object_key) missing.push("saved branded edited copy");
      if (manualSource && !String(candidate.permission_verified_by || "").trim()) missing.push("adult editor permission verification");
      if (missing.length) return json({ success: false, code: "PUBLICATION_CHECKS_INCOMPLETE", error: "Not published. Still required: " + missing.join("; ") + "." }, 409);
    }
    const now = new Date().toISOString();
    const result = await env.DB.prepare("UPDATE fan_voice_submissions SET status = ?, updated_at = ?, reviewed_at = ? WHERE id = ?").bind(status, now, now, id).run();
    if (!result.meta?.changes) return json({ success: false, error: "Submission not found." }, 404);
    let contributorEmailSent = null;
    if (["reviewed", "approved", "published", "declined"].includes(status) && candidate.contact_email) {
      const emailColumn = status === "reviewed" ? "reviewed_email_sent_at" : status === "approved" ? "approved_email_sent_at" : status === "published" ? "published_email_sent_at" : "declined_email_sent_at";
      const sentAt = candidate[emailColumn];
      if (!sentAt) {
        try {
          contributorEmailSent = await sendContributorStatusEmail(env, candidate, status);
          if (contributorEmailSent) {
            await env.DB.prepare("UPDATE fan_voice_submissions SET " + emailColumn + " = ? WHERE id = ?")
              .bind(new Date().toISOString(), id).run();
          }
        } catch (emailError) {
          console.error("WF Pundit Fan Voices contributor status notification exception:", emailError);
          contributorEmailSent = false;
        }
      } else {
        contributorEmailSent = true;
      }
    }
    let message = status === "published" ? "Published successfully. This Fan Voice is now available in the public Fan Voices collection and homepage feature." : status === "hidden" ? "Hidden from the public website. The original and edited video remain safely stored in your private inbox; you can restore it later." : status === "approved" ? "Submission approved for follow-up." : status === "reviewed" ? "Submission marked as in review." : "Submission declined.";
    if (contributorEmailSent === true) message += " A status update email was sent to the contributor.";
    else if (contributorEmailSent === false) message += " The status changed, but the contributor email could not be sent.";
    return json({ success: true, message, status, contributorEmailSent });
  } catch (error) {
    console.error("WF Pundit Fan Voices status update failed:", error);
    return json({ success: false, error: "Could not update this submission. Please refresh the inbox and retry." }, 500);
  }
}
export async function onRequestDelete({ request, env }) {
  if (!(await adminAuthorised(request, env))) return json({ success: false, error: "Unauthorised" }, 401);
  if (!validOrigin(request)) return json({ success: false, error: "This request must come from the WF Pundit review page." }, 403);
  try {
    await ensureTable(env);
    const data = await request.json();
    const id = String(data.id || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, error: "Choose a valid submission." }, 400);
    const submission = await loadSubmission(env, id);
    if (!submission) return json({ success: false, error: "Submission not found." }, 404);
    if (!env.FAN_VOICES_BUCKET) return json({ success: false, authenticated: true, code: "FAN_VOICES_BUCKET_MISSING", error: "The Fan Voices R2 bucket binding is missing. The submission was not deleted, so its video record is safe." }, 503);
    await env.FAN_VOICES_BUCKET.delete(submission.object_key);
    if (submission.edited_object_key) await env.FAN_VOICES_BUCKET.delete(submission.edited_object_key);
    if (submission.stream_uid) await removeAdaptiveStream(env, submission.stream_uid);
    await env.DB.prepare("DELETE FROM fan_voice_submissions WHERE id = ?").bind(id).run();
    return json({ success: true, message: "Submission and stored video deleted." });
  } catch (error) {
    console.error("WF Pundit Fan Voices deletion failed:", error);
    return json({ success: false, error: "Could not delete this submission." }, 500);
  }
}
