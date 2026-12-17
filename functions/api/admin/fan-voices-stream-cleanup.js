import { adminAuthorised, validOrigin } from "../_auth.js";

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

function streamConfig(env) {
  const accountId = String(env.CLOUDFLARE_STREAM_ACCOUNT_ID || "").trim();
  const apiToken = String(env.CLOUDFLARE_STREAM_API_TOKEN || "").trim();
  return accountId && apiToken ? { accountId, apiToken } : null;
}

async function deleteStreamAsset(env, uid) {
  const config = streamConfig(env);
  if (!config) throw new Error("Cloudflare Stream credentials are not configured.");
  const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" +
    encodeURIComponent(config.accountId) + "/stream/" + encodeURIComponent(uid), {
      method: "DELETE",
      headers: { "Authorization": "Bearer " + config.apiToken }
    });
  const payload = await response.json().catch(() => ({}));
  if (response.status === 404) return; // The exact Stream asset is already absent; clear its stale database reference.
  if (!response.ok || payload.success === false) {
    const details = (payload.errors || []).map(error => error.message).filter(Boolean).join("; ");
    throw new Error(details || "Cloudflare Stream returned HTTP " + response.status + ".");
  }
}

async function findStreamRecords(env) {
  const schema = await env.DB.prepare("PRAGMA table_info(fan_voice_submissions)").all();
  const columns = new Set((schema.results || []).map(column => column.name));
  if (!columns.has("stream_uid")) return [];
  const result = await env.DB.prepare(
    "SELECT id, stream_uid FROM fan_voice_submissions WHERE stream_uid IS NOT NULL AND TRIM(stream_uid) != '' ORDER BY created_at ASC LIMIT 501"
  ).all();
  return result.results || [];
}

export async function onRequestGet({ request, env }) {
  if (!(await adminAuthorised(request, env))) return json({ success: false, error: "Administrator access is required." }, 401);
  if (!env.DB) return json({ success: false, error: "The Fan Voices database binding is unavailable." }, 503);
  try {
    const records = await findStreamRecords(env);
    return json({
      success: true,
      configured: Boolean(streamConfig(env)),
      pending: records.length,
      morePending: records.length > 500,
      message: streamConfig(env)
        ? "Old Stream copies can be removed without touching R2 files."
        : "No Stream cleanup can run until the Cloudflare Stream account ID and API token are configured as server-side secrets."
    });
  } catch (error) {
    console.error("WF Pundit Stream cleanup preview failed:", error);
    return json({ success: false, error: "Could not check for old Stream copies." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!(await adminAuthorised(request, env))) return json({ success: false, error: "Administrator access is required." }, 401);
  if (!validOrigin(request)) return json({ success: false, error: "This request must come from the WF Pundit review page." }, 403);
  if (!env.DB) return json({ success: false, error: "The Fan Voices database binding is unavailable." }, 503);
  if (!streamConfig(env)) return json({ success: false, code: "STREAM_CREDENTIALS_MISSING", error: "Cloudflare Stream cleanup is not configured. No records or videos were changed." }, 503);

  try {
    const data = await request.json().catch(() => ({}));
    if (data.confirm !== true) return json({ success: false, error: "Explicit confirmation is required. Nothing was deleted." }, 400);
    const records = await findStreamRecords(env);
    const batch = records.slice(0, 500);
    let deleted = 0;
    const failures = [];
    for (const record of batch) {
      const uid = String(record.stream_uid || "").trim();
      if (!uid) continue;
      try {
        await deleteStreamAsset(env, uid);
        await env.DB.prepare(
          "UPDATE fan_voice_submissions SET stream_uid = NULL, stream_status = 'r2_only', stream_error = '', updated_at = ? WHERE id = ? AND stream_uid = ?"
        ).bind(new Date().toISOString(), record.id, uid).run();
        deleted++;
      } catch (error) {
        failures.push({ id: record.id, error: String(error?.message || error).slice(0, 180) });
      }
    }
    return json({
      success: failures.length === 0,
      deleted,
      failed: failures.length,
      remaining: Math.max(0, batch.length - deleted) + (records.length > 500 ? 1 : 0),
      morePending: records.length > 500,
      failures,
      message: deleted + " old Stream asset(s) deleted. R2 originals and published copies were not touched." +
        (failures.length ? " Some assets could not be deleted; their records were retained for a safe retry." : "")
    }, failures.length ? 207 : 200);
  } catch (error) {
    console.error("WF Pundit Stream cleanup failed:", error);
    return json({ success: false, error: "The cleanup could not be completed. R2 videos were not changed." }, 500);
  }
}
