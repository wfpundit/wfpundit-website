import { currentUser, sha256, validOrigin } from "./_auth.js";
import { buildFeedbackSection } from "./_email-feedback.js";

const SUPPORT_EMAIL = "support@wfpundit.uk";
const PUBLICATION_CONSENT_TEXT = "I (or, if the contributor is under 18, I as their parent or legal guardian) give WF Pundit permission to publish this video on its website and official social media channels if selected. I understand it may be edited for length, captions or presentation without changing its meaning, and that audio may be processed using AI-assisted speech-to-text to create subtitles. Submission does not guarantee publication.";
const MAX_VIDEO_BYTES = 100_000_000; // 100 MB (decimal); the page uploads in 8 MiB R2 multipart chunks.
const UPLOAD_PART_SIZE = 8 * 1024 * 1024;
const ALLOWED_TYPES = new Map([
  ["video/mp4", "mp4"],
  ["video/quicktime", "mov"],
  ["video/webm", "webm"]
]);

function isImageUpload(mimeType, fileName) {
  const extension = String(fileName || "").toLowerCase().split(".").pop();
  return String(mimeType || "").toLowerCase().startsWith("image/") ||
    ["jpg", "jpeg", "png", "gif", "webp", "heic", "avif", "bmp", "tif", "tiff"].includes(extension);
}

function unsupportedFileMessage(mimeType, fileName) {
  return isImageUpload(mimeType, fileName)
    ? "This is an image, not a video. Photos such as JPEG and PNG cannot be submitted here. Please choose an MP4, MOV or WebM video."
    : "Please upload an MP4, MOV or WebM video.";
}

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

function cleanText(value, max = 120) {
  return String(value || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
}

function makeReferenceCode(date = new Date()) {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const suffix = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
  return "WFV-" + date.getUTCFullYear() + "-" + suffix;
}

function makeTrackingToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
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
    ["approved_email_sent_at", "ALTER TABLE fan_voice_submissions ADD COLUMN approved_email_sent_at TEXT"]
  ]) {
    if (!existingColumns.has(name)) {
      try { await env.DB.prepare(statement).run(); }
      catch (error) {
        if (!String(error?.message || error).toLowerCase().includes("duplicate column name")) throw error;
      }
    }
  }
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS fan_voice_submissions_contributor_idx ON fan_voice_submissions(contributor_account_id, created_at DESC)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS fan_voice_submissions_tracking_idx ON fan_voice_submissions(tracking_token_hash)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS fan_voice_submissions_reference_idx ON fan_voice_submissions(reference_code)").run();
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

async function getWeeklyQuestion(env) {
  const row = await env.DB.prepare("SELECT setting_value FROM fan_voice_settings WHERE setting_key = 'weekly_question' LIMIT 1").first();
  return cleanText(row?.setting_value, 240) || "If you could change one thing about women's football, what would it be and why?";
}

async function sendNotification(env, details) {
  if (!env.RESEND_API_KEY) return false;

  const from = String(env.RESEND_FROM_EMAIL || "WF Pundit <support@wfpundit.uk>").trim();
  const reviewUrl = "https://www.wfpundit.uk/fan-voices-review?submission=" + encodeURIComponent(details.id);
  const html = `
    <div style="margin:0;background:#f2f5f9;padding:28px 12px;font-family:Arial,sans-serif;color:#16263b">
      <div style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #dfe7f0;border-radius:14px;overflow:hidden">
        <div style="padding:24px 28px;background:#0b1b2d;color:#fff;border-bottom:4px solid #d9ad62">
          <div style="font-size:23px;font-weight:900;letter-spacing:1px">WF PUNDIT</div>
          <div style="margin-top:7px;color:#c2d2e5;font-size:10px;letter-spacing:1.6px">FAN VOICES · NEW VIDEO SUBMISSION</div>
        </div>
        <div style="padding:28px">
          <h1 style="margin:0 0 16px;font-size:23px;color:#14253d">A new fan video has arrived.</h1>
          <p style="margin:0 0 18px;color:#5b6b7f;line-height:1.7">A video is saved in the private Fan Voices inbox. It has not been published.</p>
          <table style="width:100%;border-collapse:collapse;font-size:14px">
            <tr><td style="padding:9px 0;color:#718198">Contributor</td><td style="padding:9px 0;font-weight:700;color:#1b2d45">${escapeHtml(details.displayName || "Not provided")}</td></tr>
            <tr><td style="padding:9px 0;color:#718198">Country</td><td style="padding:9px 0;font-weight:700;color:#1b2d45">${escapeHtml(details.country || "Not provided")}</td></tr>
            <tr><td style="padding:9px 0;color:#718198">Reply email</td><td style="padding:9px 0;font-weight:700;color:#1b2d45">${escapeHtml(details.contactEmail || "Not provided")}</td></tr>
            <tr><td style="padding:9px 0;color:#718198">WhatsApp</td><td style="padding:9px 0;font-weight:700;color:#1b2d45">${escapeHtml(details.contactWhatsapp || "Not provided")}</td></tr>
            <tr><td style="padding:9px 0;color:#718198">Reference</td><td style="padding:9px 0;font-weight:700;color:#1b2d45">${escapeHtml(details.referenceCode || "Not available")}</td></tr>
            <tr><td style="padding:9px 0;color:#718198">Video</td><td style="padding:9px 0;font-weight:700;color:#1b2d45">${escapeHtml(details.fileName)}</td></tr>
            <tr><td style="padding:9px 0;color:#718198">Question</td><td style="padding:9px 0;color:#1b2d45">${escapeHtml(details.question)}</td></tr>
          </table>
          <p style="margin:22px 0 0"><a href="${reviewUrl}" style="display:inline-block;padding:13px 18px;border-radius:7px;background:#1e65a5;color:#fff;text-decoration:none;font-size:12px;font-weight:800;letter-spacing:.7px">OPEN PRIVATE REVIEW INBOX →</a></p>
          <p style="margin:18px 0 0;color:#718198;font-size:12px;line-height:1.7">Sign in with an authorised WF Pundit administrator account before reviewing. The video is not publicly accessible.</p>
        </div>
        <div style="padding:0 28px 28px">${buildFeedbackSection()}</div>
      </div>
    </div>`;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + env.RESEND_API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from,
      to: [SUPPORT_EMAIL],
      subject: "New Fan Voices video submission | " + (details.referenceCode || "WF Pundit"),
      html,
      text: [
        "A new Fan Voices video has arrived. It has not been published.",
        "Contributor: " + (details.displayName || "Not provided"),
        "Country: " + (details.country || "Not provided"),
        "Reply email: " + (details.contactEmail || "Not provided"),
        "WhatsApp: " + (details.contactWhatsapp || "Not provided"),
        "Video: " + details.fileName,
        "Reference: " + (details.referenceCode || "Not available"),
        "Question: " + details.question,
        "Private review inbox: " + reviewUrl,
        "",
        "Help us make WF Pundit better.",
        "Have a suggestion, spotted something we could improve, or have an idea for a story you'd like us to cover? We'd love to hear from you.",
        "Share your thoughts with us at support@wfpundit.uk.",
        "Your feedback helps us deliver better women's football coverage."
      ].join("\n")
    })
  });

  if (!response.ok) {
    console.error("WF Pundit Fan Voices notification failed:", response.status, (await response.text()).slice(0, 400));
    return false;
  }
  return true;
}


async function sendContributorAcknowledgement(env, details) {
  if (!env.RESEND_API_KEY || !details.contactEmail) return false;
  const from = String(env.RESEND_NO_REPLY_FROM_EMAIL || env.RESEND_FROM_EMAIL || "WF Pundit <noreply@wfpundit.uk>").trim();
  const safeName = details.displayName ? ", " + escapeHtml(details.displayName) : "";
  const html = '<div style="margin:0;background:#f2f5f9;padding:28px 12px;font-family:Arial,sans-serif;color:#16263b">' +
    '<div style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #dfe7f0;border-radius:14px;overflow:hidden">' +
    '<div style="padding:24px 28px;background:#0b1b2d;color:#fff;border-bottom:4px solid #d9ad62"><div style="font-size:23px;font-weight:900;letter-spacing:1px">WF PUNDIT</div><div style="margin-top:7px;color:#c2d2e5;font-size:10px;letter-spacing:1.6px">FAN VOICES · SUBMISSION RECEIPT</div></div>' +
    '<div style="padding:28px"><h1 style="margin:0 0 14px;font-size:23px;color:#14253d">We\'ve received your video.</h1>' +
    '<p style="color:#5b6b7f;line-height:1.7">Thank you' + safeName + ' for sharing your perspective on women\'s football. Your video is safely in our private editorial inbox and has not been published.</p>' +
    '<div style="padding:16px;border:1px solid #dfe7f0;border-radius:10px;background:#f7f9fc"><div style="font-size:10px;color:#718198;font-weight:800;letter-spacing:1px">YOUR SUBMISSION REFERENCE</div><div style="margin-top:6px;font-size:22px;font-weight:900;letter-spacing:1px;color:#173451">' + escapeHtml(details.referenceCode) + '</div></div>' +
    '<p style="color:#5b6b7f;line-height:1.7">Our editorial team will review your submission. This receipt confirms delivery only; it does not guarantee publication. Please quote your reference if you contact us about this video.</p>' +
    '<p style="margin:20px 0"><a href="https://www.wfpundit.uk/fan-voices#track=' + encodeURIComponent(details.trackingToken || "") + '" style="display:inline-block;padding:13px 18px;border-radius:7px;background:#1e65a5;color:#fff;text-decoration:none;font-size:12px;font-weight:800">VIEW YOUR SUBMISSION STATUS</a></p>' +
    '<p style="color:#718198;font-size:12px;line-height:1.6">Keep this private link safe. It opens only your submission status and should not be shared.</p>' +
    '<p style="margin:20px 0 0"><a href="mailto:support@wfpundit.uk" style="color:#1e65a5">Contact WF Pundit Support</a></p>' + buildFeedbackSection() + '</div></div></div>';
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      replyTo: SUPPORT_EMAIL,
      to: [details.contactEmail],
      subject: "Your Fan Voices video has been received | " + details.referenceCode,
      html,
      text: [
        "We have received your Fan Voices video. Thank you for sharing your perspective on women's football.",
        "Private tracking link: " + (details.trackingToken ? "https://www.wfpundit.uk/fan-voices#track=" + encodeURIComponent(details.trackingToken) : "not available"),
        "Reference: " + details.referenceCode,
        "Your video is in our private editorial inbox and has not been published.",
        "Our editorial team will review it. This receipt confirms delivery only and does not guarantee publication.",
        "Please quote your reference if you contact support@wfpundit.uk.",
        "",
        "Help us make WF Pundit better.",
        "Have a suggestion, spotted something we could improve, or have an idea for a story you'd like us to cover? We'd love to hear from you.",
        "Share your thoughts with us at support@wfpundit.uk.",
        "Your feedback helps us deliver better women's football coverage."
      ].join("\\n")
    })
  });
  if (!response.ok) {
    console.error("WF Pundit Fan Voices contributor receipt failed:", response.status, (await response.text()).slice(0, 400));
    return false;
  }
  return true;
}

async function ensureUploadSessionsTable(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS fan_voice_upload_sessions (
      id TEXT PRIMARY KEY,
      upload_token TEXT NOT NULL,
      upload_id TEXT NOT NULL,
      object_key TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      contact_whatsapp TEXT NOT NULL DEFAULT '',
      contributor_account_id TEXT,
      question TEXT NOT NULL DEFAULT '',
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      duration_seconds REAL NOT NULL DEFAULT 0,
      part_size INTEGER NOT NULL,
      part_count INTEGER NOT NULL,
      parts_json TEXT NOT NULL DEFAULT '[]',
      publication_consent_text TEXT NOT NULL,
      publication_consent_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'uploading'
    )
  `).run();
  const schema = await env.DB.prepare("PRAGMA table_info(fan_voice_upload_sessions)").all();
  const columns = new Set((schema.results || []).map(column => column.name));
  if (!columns.has("contact_whatsapp")) {
    await env.DB.prepare("ALTER TABLE fan_voice_upload_sessions ADD COLUMN contact_whatsapp TEXT NOT NULL DEFAULT ''").run();
  }
  if (!columns.has("contributor_account_id")) {
    await env.DB.prepare("ALTER TABLE fan_voice_upload_sessions ADD COLUMN contributor_account_id TEXT").run();
  }
}

async function findActiveUpload(env, id, token) {
  if (!id || !token) return null;
  await ensureUploadSessionsTable(env);
  return env.DB.prepare(`
    SELECT *
    FROM fan_voice_upload_sessions
    WHERE id = ? AND upload_token = ? AND status = 'uploading' AND expires_at > ?
    LIMIT 1
  `).bind(id, token, new Date().toISOString()).first();
}

async function createChunkedUpload(request, env) {
  const input = await request.json();
  await ensureTable(env);
  const signedInContributor = await currentUser(request, env).catch(() => null);
  const contributorAccountId = signedInContributor?.id || null;
  if (cleanText(input.website, 200)) {
    return json({ success: false, error: "Please reload the page and try again." }, 400);
  }

  const displayName = cleanText(input.displayName, 60);
  const country = cleanText(input.country, 80);
  const contactEmail = cleanText(input.email, 254).toLowerCase();
  const contactWhatsapp = cleanText(input.whatsapp, 24);
  const question = await getWeeklyQuestion(env);
  const fileSize = Number(input.fileSize);
  const mimeType = String(input.fileType || "").toLowerCase();
  const extension = ALLOWED_TYPES.get(mimeType);
  const durationSeconds = Number(input.durationSeconds);
  const publicationConsentConfirmed = input.publicationConsentConfirmed === true;
  const permissionConfirmed = input.permissionConfirmed === true;
  const adultSubmitterConfirmed = input.adultSubmitterConfirmed === true;

  if (!publicationConsentConfirmed || !permissionConfirmed || !adultSubmitterConfirmed) {
    return json({ success: false, error: "Please complete all three permission and age confirmations before sending." }, 400);
  }
  if (!Number.isSafeInteger(fileSize) || fileSize < 1 || fileSize > MAX_VIDEO_BYTES) {
    return json({ success: false, error: "Your video must be no larger than 100 MB." }, 413);
  }
  if (!extension) return json({ success: false, error: unsupportedFileMessage(mimeType, input.fileName) }, 400);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 120) {
    return json({ success: false, error: "Please choose a video that is no longer than two minutes." }, 400);
  }
  if (contactEmail && !validEmail(contactEmail)) {
    return json({ success: false, error: "Please enter a valid email address, or leave it blank." }, 400);
  }
  if (contactWhatsapp && !/^\+?[0-9 ()-]{7,22}$/.test(contactWhatsapp)) {
    return json({ success: false, error: "Please enter a valid WhatsApp number with its country code, or leave it blank." }, 400);
  }

  await ensureTable(env);
  await ensureUploadSessionsTable(env);
  if (contactEmail) {
    const recent = await env.DB.prepare(`
      SELECT COUNT(*) AS total FROM fan_voice_submissions
      WHERE lower(contact_email) = lower(?) AND created_at >= ?
    `).bind(contactEmail, new Date(Date.now() - 60 * 60 * 1000).toISOString()).first();
    if (Number(recent?.total || 0) >= 3) {
      return json({ success: false, error: "We've received several videos from this email recently. Please try again later." }, 429);
    }
  }

  const id = crypto.randomUUID();
  const uploadToken = crypto.randomUUID() + crypto.randomUUID();
  const objectKey = "fan-voices/" + new Date().getUTCFullYear() + "/" + id + "." + extension;
  const originalName = cleanText(input.fileName || "fan-video." + extension, 100)
    .replace(/[^A-Za-z0-9._ -]/g, "_") || "fan-video." + extension;
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  const partCount = Math.ceil(fileSize / UPLOAD_PART_SIZE);
  const multipart = await env.FAN_VOICES_BUCKET.createMultipartUpload(objectKey, {
    httpMetadata: {
      contentType: mimeType,
      contentDisposition: "inline",
      cacheControl: "private, no-store"
    },
    customMetadata: {
      purpose: "WF Pundit Fan Voices submission",
      submissionId: id
    }
  });

  try {
    await env.DB.prepare(`
      INSERT INTO fan_voice_upload_sessions (
        id, upload_token, upload_id, object_key, display_name, country,
        contact_email, contact_whatsapp, contributor_account_id, question, file_name, mime_type, file_size,
        duration_seconds, part_size, part_count, parts_json,
        publication_consent_text, publication_consent_at,
        created_at, expires_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, 'uploading')
    `).bind(
      id, uploadToken, multipart.uploadId, objectKey, displayName, country,
      contactEmail, contactWhatsapp, contributorAccountId, question, originalName, mimeType, fileSize, durationSeconds,
      UPLOAD_PART_SIZE, partCount, PUBLICATION_CONSENT_TEXT, now, now, expiresAt
    ).run();
  } catch (error) {
    await multipart.abort().catch(() => {});
    throw error;
  }

  return json({ success: true, submissionId: id, uploadToken, partSize: UPLOAD_PART_SIZE, partCount });
}

async function uploadChunk(request, env, url) {
  const id = url.searchParams.get("id");
  const token = request.headers.get("X-Upload-Token") || "";
  const partNumber = Number(request.headers.get("X-Part-Number"));
  const session = await findActiveUpload(env, id, token);
  if (!session) return json({ success: false, error: "This upload session has expired. Please start again." }, 404);
  if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > session.part_count) {
    return json({ success: false, error: "The upload part number is invalid." }, 400);
  }

  const expectedSize = Math.min(session.part_size, session.file_size - (partNumber - 1) * session.part_size);
  const declaredLength = Number(request.headers.get("Content-Length") || 0);
  if (declaredLength && declaredLength !== expectedSize) {
    return json({ success: false, error: "A video part was incomplete. Please retry the upload." }, 400);
  }

  const bytes = await request.arrayBuffer();
  if (bytes.byteLength !== expectedSize) {
    return json({ success: false, error: "A video part was incomplete. Please retry the upload." }, 400);
  }

  const multipart = env.FAN_VOICES_BUCKET.resumeMultipartUpload(session.object_key, session.upload_id);
  const uploadedPart = await multipart.uploadPart(partNumber, bytes);
  let parts = [];
  try { parts = JSON.parse(session.parts_json || "[]"); } catch (error) {}
  parts = parts.filter(part => Number(part.partNumber) !== partNumber);
  parts.push({ partNumber, etag: uploadedPart.etag, size: bytes.byteLength });
  parts.sort((a, b) => a.partNumber - b.partNumber);

  await env.DB.prepare(`
    UPDATE fan_voice_upload_sessions SET parts_json = ?
    WHERE id = ? AND upload_token = ? AND status = 'uploading'
  `).bind(JSON.stringify(parts), id, token).run();

  return json({ success: true, partNumber });
}

async function completeChunkedUpload(request, env, url) {
  const id = url.searchParams.get("id");
  const token = request.headers.get("X-Upload-Token") || "";
  const session = await findActiveUpload(env, id, token);
  if (!session) return json({ success: false, error: "This upload session has expired. Please start again." }, 404);

  let parts = [];
  try { parts = JSON.parse(session.parts_json || "[]"); } catch (error) {}
  if (!Array.isArray(parts) || parts.length !== session.part_count) {
    return json({ success: false, error: "The video has not finished uploading. Please retry." }, 400);
  }
  parts.sort((a, b) => Number(a.partNumber) - Number(b.partNumber));
  for (let index = 0; index < session.part_count; index++) {
    const expectedSize = Math.min(session.part_size, session.file_size - index * session.part_size);
    if (Number(parts[index]?.partNumber) !== index + 1 ||
        Number(parts[index]?.size) !== expectedSize || !parts[index]?.etag) {
      return json({ success: false, error: "A video part is missing. Please retry the upload." }, 400);
    }
  }

  const multipart = env.FAN_VOICES_BUCKET.resumeMultipartUpload(session.object_key, session.upload_id);
  const completedObject = await multipart.complete(parts.map(part => ({
    partNumber: Number(part.partNumber), etag: part.etag
  })));
  const now = new Date().toISOString();
  const referenceCode = makeReferenceCode(new Date(now));
  const trackingToken = session.contact_email ? makeTrackingToken() : "";
  const trackingTokenHash = trackingToken ? await sha256(trackingToken) : null;

  try {
    await env.DB.prepare(`
      INSERT INTO fan_voice_submissions (
        id, display_name, country, contact_email, contact_whatsapp, contributor_account_id, question, object_key,
        file_name, mime_type, file_size, status, permission_confirmed,
        adult_submitter_confirmed, publication_consent_confirmed,
        publication_consent_text, publication_consent_at, reference_code, tracking_token_hash,
        notification_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 1, 1, 1, ?, ?, ?, ?, 'pending', ?, ?)
    `).bind(
      session.id, session.display_name, session.country, session.contact_email, session.contact_whatsapp,
      session.contributor_account_id || null, session.question, session.object_key, session.file_name, session.mime_type,
      session.file_size, session.publication_consent_text, session.publication_consent_at,
      referenceCode, trackingTokenHash, now, now
    ).run();
  } catch (error) {
    await env.FAN_VOICES_BUCKET.delete(completedObject.key).catch(() => {});
    await env.DB.prepare("DELETE FROM fan_voice_upload_sessions WHERE id = ?").bind(id).run();
    throw error;
  }

  let notificationSent = false;
  try {
    notificationSent = await sendNotification(env, {
      id: session.id, referenceCode, displayName: session.display_name, country: session.country,
      contactEmail: session.contact_email, contactWhatsapp: session.contact_whatsapp, question: session.question, fileName: session.file_name
    });
  } catch (error) {
    console.error("WF Pundit Fan Voices email exception:", error);
  }

  let contributorAcknowledgementSent = null;
  if (session.contact_email) {
    contributorAcknowledgementSent = false;
    try {
      contributorAcknowledgementSent = await sendContributorAcknowledgement(env, {
        referenceCode, displayName: session.display_name, contactEmail: session.contact_email, trackingToken
      });
    } catch (error) {
      console.error("WF Pundit Fan Voices contributor receipt exception:", error);
    }
  }

  const contributorAckStatus = !session.contact_email ? "not_requested" :
    contributorAcknowledgementSent ? "sent" : "not_sent";
  await env.DB.prepare(`
    UPDATE fan_voice_submissions SET notification_status = ?, contributor_ack_status = ?, updated_at = ? WHERE id = ?
  `).bind(notificationSent ? "sent" : "not_sent", contributorAckStatus, new Date().toISOString(), id).run();
  await env.DB.prepare("DELETE FROM fan_voice_upload_sessions WHERE id = ?").bind(id).run();

  return json({
    success: true,
    referenceCode,
    notificationSent,
    contributorAcknowledgementSent,
    message: "Your video has been securely received. Thank you for adding your voice to women's football. It is awaiting editorial review and has not been published."
  }, 201);
}

async function abortChunkedUpload(request, env, url) {
  const id = url.searchParams.get("id");
  const token = request.headers.get("X-Upload-Token") || "";
  const session = await findActiveUpload(env, id, token);
  if (!session) return json({ success: true });
  await env.FAN_VOICES_BUCKET.resumeMultipartUpload(session.object_key, session.upload_id).abort().catch(() => {});
  await env.DB.prepare("DELETE FROM fan_voice_upload_sessions WHERE id = ?").bind(id).run();
  return json({ success: true });
}

async function handleChunkedFanVoiceAction(request, env, url) {
  switch (url.searchParams.get("action")) {
    case "init": return createChunkedUpload(request, env);
    case "part": return uploadChunk(request, env, url);
    case "complete": return completeChunkedUpload(request, env, url);
    case "abort": return abortChunkedUpload(request, env, url);
    default: return json({ success: false, error: "Unknown upload action." }, 400);
  }
}


export async function onRequestPost({ request, env }) {
  const requestOrigin = request.headers.get("Origin");
  if (!requestOrigin || !validOrigin(request)) {
    return json({ success: false, error: "Please submit the form from the WF Pundit website." }, 403);
  }

  if (!env.DB || !env.FAN_VOICES_BUCKET ||
      typeof env.FAN_VOICES_BUCKET.put !== "function") {
    return json({
      success: false,
      error: "Fan Voices is not fully configured yet. Please contact support@wfpundit.uk."
    }, 503);
  }

  const requestUrl = new URL(request.url);
  if (requestUrl.searchParams.has("action")) {
    try {
      return await handleChunkedFanVoiceAction(request, env, requestUrl);
    } catch (error) {
      console.error("WF Pundit Fan Voices chunked upload failed:", error);
      return json({ success: false, error: "We couldn't complete that upload step. Please retry or start again." }, 500);
    }
  }

  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (contentLength > MAX_VIDEO_BYTES) {
    return json({ success: false, error: "Please choose a video no larger than 100 MB." }, 413);
  }

  try {
    const form = await request.formData();

    // Low-friction spam trap. Real visitors never see or complete this field.
    if (cleanText(form.get("website"), 200)) {
      return json({ success: true, message: "Thank you. Your video has been received." }, 201);
    }

    const displayName = cleanText(form.get("displayName"), 60);
    const country = cleanText(form.get("country"), 80);
    const contactEmail = cleanText(form.get("email"), 254).toLowerCase();
    const contactWhatsapp = cleanText(form.get("whatsapp"), 24);
    let question = cleanText(form.get("question"), 240) ||
      "If you could change one thing about women's football, what would it be and why?";
    const publicationConsentConfirmed = form.get("publicationConsentConfirmed") === "yes";
    const permissionConfirmed = form.get("permissionConfirmed") === "yes";
    const adultSubmitterConfirmed = form.get("adultSubmitterConfirmed") === "yes";
    const file = form.get("video");

    if (!publicationConsentConfirmed || !permissionConfirmed || !adultSubmitterConfirmed) {
      return json({
        success: false,
        error: "Please agree to publication permission, confirm everyone identifiable in the video has agreed, and complete the age/guardian confirmation before sending."
      }, 400);
    }

    if (contactEmail && !validEmail(contactEmail)) {
      return json({ success: false, error: "Please enter a valid email address, or leave it blank." }, 400);
    }
    if (contactWhatsapp && !/^\+?[0-9 ()-]{7,22}$/.test(contactWhatsapp)) {
      return json({ success: false, error: "Please enter a valid WhatsApp number with its country code, or leave it blank." }, 400);
    }

    if (!file || typeof file.arrayBuffer !== "function") {
      return json({ success: false, error: "Please choose your video first." }, 400);
    }

    const extension = ALLOWED_TYPES.get(String(file.type || "").toLowerCase());
    if (!extension) {
      return json({ success: false, error: unsupportedFileMessage(file.type, file.name) }, 400);
    }
    if (file.size < 1 || file.size > MAX_VIDEO_BYTES) {
      return json({ success: false, error: "Your video must be no larger than 100 MB." }, 413);
    }

    await ensureTable(env);
    question = await getWeeklyQuestion(env);

    if (contactEmail) {
      const recent = await env.DB.prepare(`
        SELECT COUNT(*) AS total
        FROM fan_voice_submissions
        WHERE lower(contact_email) = lower(?)
          AND created_at >= ?
      `).bind(contactEmail, new Date(Date.now() - 60 * 60 * 1000).toISOString()).first();
      if (Number(recent?.total || 0) >= 3) {
        return json({ success: false, error: "We've received several videos from this email recently. Please try again later." }, 429);
      }
    }

    const id = crypto.randomUUID();
    const year = new Date().getUTCFullYear();
    const objectKey = "fan-voices/" + year + "/" + id + "." + extension;
    const originalName = cleanText(file.name || "fan-video." + extension, 100)
      .replace(/[^A-Za-z0-9._ -]/g, "_") || "fan-video." + extension;
    const now = new Date().toISOString();

    await env.FAN_VOICES_BUCKET.put(objectKey, await file.arrayBuffer(), {
      httpMetadata: {
        contentType: file.type,
        contentDisposition: "inline",
        cacheControl: "private, no-store"
      },
      customMetadata: {
        purpose: "WF Pundit Fan Voices submission",
        submissionId: id
      }
    });

    try {
      await env.DB.prepare(`
        INSERT INTO fan_voice_submissions (
          id, display_name, country, contact_email, contact_whatsapp, question, object_key,
          file_name, mime_type, file_size, status, permission_confirmed,
          adult_submitter_confirmed, publication_consent_confirmed,
          publication_consent_text, publication_consent_at,
          notification_status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 1, 1, 1, ?, ?, 'pending', ?, ?)
      `).bind(
        id, displayName, country, contactEmail, contactWhatsapp, question, objectKey,
        originalName, file.type, file.size, PUBLICATION_CONSENT_TEXT, now, now, now
      ).run();
    } catch (error) {
      await env.FAN_VOICES_BUCKET.delete(objectKey).catch(() => {});
      throw error;
    }

    let notificationSent = false;
    try {
      notificationSent = await sendNotification(env, {
        id, displayName, country, contactEmail, contactWhatsapp, question, fileName: originalName,
        publicationConsentConfirmed: true, publicationConsentAt: now
      });
    } catch (error) {
      console.error("WF Pundit Fan Voices email exception:", error);
    }

    await env.DB.prepare(`
      UPDATE fan_voice_submissions
      SET notification_status = ?, updated_at = ?
      WHERE id = ?
    `).bind(notificationSent ? "sent" : "not_sent", new Date().toISOString(), id).run();

    return json({
      success: true,
      notificationSent,
      message: notificationSent
        ? "Your video has been securely received. Thank you for adding your voice to women's football."
        : "Your video has been securely saved, but the email alert could not be sent. The editorial team can still find it in the private review inbox."
    }, 201);
  } catch (error) {
    console.error("WF Pundit Fan Voices submission failed:", error);
    return json({ success: false, error: "We couldn't complete your upload. Please try again, or contact support@wfpundit.uk." }, 500);
  }
}
