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

function hasPublicationPermission(submission) {
  return Number(submission.publication_consent_confirmed) === 1 &&
    Number(submission.permission_confirmed) === 1 &&
    Number(submission.adult_submitter_confirmed) === 1 &&
    Boolean(submission.publication_consent_at) &&
    Boolean(String(submission.publication_consent_text || "").trim());
}

async function ensureAdaptiveColumns(env) {
  const schema = await env.DB.prepare("PRAGMA table_info(fan_voice_submissions)").all();
  const columns = new Set((schema.results || []).map(column => column.name));
  for (const [name, statement] of [
    ["stream_uid", "ALTER TABLE fan_voice_submissions ADD COLUMN stream_uid TEXT"],
    ["stream_status", "ALTER TABLE fan_voice_submissions ADD COLUMN stream_status TEXT NOT NULL DEFAULT 'not_configured'"],
    ["stream_error", "ALTER TABLE fan_voice_submissions ADD COLUMN stream_error TEXT NOT NULL DEFAULT ''"]
  ]) {
    if (!columns.has(name)) {
      try { await env.DB.prepare(statement).run(); }
      catch (error) {
        if (!String(error?.message || error).toLowerCase().includes("duplicate column name")) throw error;
      }
    }
  }
}

async function streamApi(env, uid, suffix, options = {}) {
  const accountId = String(env.CLOUDFLARE_STREAM_ACCOUNT_ID || "").trim();
  const apiToken = String(env.CLOUDFLARE_STREAM_API_TOKEN || "").trim();
  if (!accountId || !apiToken) throw new Error("Adaptive streaming is not configured.");
  const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" +
    encodeURIComponent(accountId) + "/stream/" + encodeURIComponent(uid) + (suffix || ""), {
      method: options.method || "GET",
      headers: {
        "Authorization": "Bearer " + apiToken,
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

export async function onRequestGet({ request, env }) {
  if (!env.DB || !env.FAN_VOICES_BUCKET) return json({ success: false, error: "The Fan Voices public feed is not connected to its database or video storage." }, 503);
  try {
    const url = new URL(request.url);
    const id = String(url.searchParams.get("id") || "").trim();
    const action = String(url.searchParams.get("action") || "").trim();

    if (action === "playback") {
      await ensureAdaptiveColumns(env);
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, error: "Video not found." }, 404);
      const submission = await env.DB.prepare(`
        SELECT id, stream_uid, stream_status,
               publication_consent_confirmed, publication_consent_text,
               publication_consent_at, permission_confirmed, adult_submitter_confirmed
        FROM fan_voice_submissions
        WHERE id = ? AND status = 'published'
        LIMIT 1
      `).bind(id).first();
      if (!submission || !hasPublicationPermission(submission)) {
        return json({ success: false, error: "Video not found." }, 404);
      }
      if (!submission.stream_uid || !String(env.CLOUDFLARE_STREAM_ACCOUNT_ID || "").trim() ||
          !String(env.CLOUDFLARE_STREAM_API_TOKEN || "").trim()) {
        return json({ success: true, adaptive: false, ready: false, fallbackUrl: "/api/fan-voices-featured?id=" + encodeURIComponent(id) });
      }
      try {
        const details = await streamApi(env, submission.stream_uid, "");
        if (!details.readyToStream || !details.playback?.hls) {
          await env.DB.prepare("UPDATE fan_voice_submissions SET stream_status = ? WHERE id = ?")
            .bind("processing", id).run();
          return json({ success: true, adaptive: false, ready: false, fallbackUrl: "/api/fan-voices-featured?id=" + encodeURIComponent(id) });
        }
        if (details.requireSignedURLs !== true) {
          await streamApi(env, submission.stream_uid, "", {
            method: "POST",
            body: { requireSignedURLs: true, allowedOrigins: ["www.wfpundit.uk", "wfpundit.uk"] }
          });
        }
        const tokenResult = await streamApi(env, submission.stream_uid, "/token", { method: "POST" });
        const token = String(tokenResult.token || "");
        if (!token) throw new Error("Cloudflare Stream did not return a playback token.");
        const hlsUrl = String(details.playback.hls).replace(
          "/" + encodeURIComponent(submission.stream_uid) + "/manifest/",
          "/" + encodeURIComponent(token) + "/manifest/"
        );
        if (!hlsUrl.includes("/manifest/video.m3u8")) throw new Error("The adaptive HLS manifest URL could not be prepared.");
        await env.DB.prepare("UPDATE fan_voice_submissions SET stream_status = 'ready', stream_error = '' WHERE id = ?").bind(id).run();
        return json({ success: true, adaptive: true, ready: true, hlsUrl, expiresIn: 3600 });
      } catch (error) {
        console.error("WF Pundit Fan Voices adaptive playback token failed:", id, error);
        return json({ success: true, adaptive: false, ready: false, fallbackUrl: "/api/fan-voices-featured?id=" + encodeURIComponent(id) });
      }
    }

    if (id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, error: "Video not found." }, 404);
      const submission = await env.DB.prepare(`
        SELECT id, object_key, file_name, mime_type, file_size,
               edited_object_key, edited_file_name, edited_mime_type, edited_file_size, created_at,
               publication_consent_confirmed, publication_consent_text,
               publication_consent_at, permission_confirmed, adult_submitter_confirmed
        FROM fan_voice_submissions
        WHERE id = ? AND status = 'published'
        LIMIT 1
      `).bind(id).first();
      if (!submission || !hasPublicationPermission(submission)) {
        return json({ success: false, error: "Video not found." }, 404);
      }
      if (!submission.edited_object_key) return json({ success: false, error: "Video not found." }, 404);
      const objectSize = Number(submission.edited_file_size || submission.file_size || 0);
      const rangeHeader = request.headers.get("Range");
      let range = null;
      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        if (!match || (!match[1] && !match[2]) || !objectSize) {
          return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + objectSize, "Accept-Ranges": "bytes" } });
        }
        let start, end;
        if (!match[1]) {
          const suffixLength = Number(match[2]);
          if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
            return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + objectSize, "Accept-Ranges": "bytes" } });
          }
          start = Math.max(0, objectSize - suffixLength);
          end = objectSize - 1;
        } else {
          start = Number(match[1]);
          end = match[2] ? Number(match[2]) : objectSize - 1;
          if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= objectSize) {
            return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + objectSize, "Accept-Ranges": "bytes" } });
          }
          end = Math.min(end, objectSize - 1);
        }
        range = { offset: start, length: end - start + 1 };
      }
      const object = await env.FAN_VOICES_BUCKET.get(submission.edited_object_key, range ? { range } : undefined);
      if (!object) return json({ success: false, error: "Video not found." }, 404);
      const fileName = String(submission.edited_file_name || submission.file_name || "fan-voice-video").replaceAll("\\", "_").replaceAll("/", "_").replaceAll("\r", "_").replaceAll("\n", "_").replaceAll('"', "_");
      const headers = new Headers();
      headers.set("Content-Type", submission.edited_mime_type || submission.mime_type || "application/octet-stream");
      headers.set("Content-Disposition", "inline; filename=\"" + fileName + "\"");
      headers.set("Content-Length", String(range ? range.length : object.size || objectSize));
      headers.set("Cache-Control", "public, max-age=3600, s-maxage=86400");
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Referrer-Policy", "no-referrer");
      headers.set("Accept-Ranges", "bytes");
      headers.set("Cross-Origin-Resource-Policy", "same-origin");
      if (object.httpEtag) headers.set("ETag", object.httpEtag);
      if (range) headers.set("Content-Range", "bytes " + range.offset + "-" + (range.offset + range.length - 1) + "/" + objectSize);
      return new Response(object.body, { status: range ? 206 : 200, headers });
    }

    const requestedAll = url.searchParams.get("all") === "1";
    const result = await env.DB.prepare(`
      SELECT id, display_name, question, created_at
      FROM fan_voice_submissions
      WHERE status = 'published'
        AND publication_consent_confirmed = 1
        AND permission_confirmed = 1
        AND adult_submitter_confirmed = 1
        AND publication_consent_at IS NOT NULL
        AND publication_consent_text != ''
        AND edited_object_key IS NOT NULL
        AND edited_object_key != ''
      ORDER BY COALESCE(reviewed_at, updated_at) DESC
      LIMIT ${requestedAll ? 100 : 3}
    `).all();
    const videos = (result.results || []).map(item => ({
      id: item.id,
      displayName: item.display_name || "WF Pundit fan",
      question: item.question || "A fan perspective on women's football",
      createdAt: item.created_at
    }));
    return json({ success: true, videos });
  } catch (error) {
    console.error("WF Pundit featured Fan Voices could not be loaded:", error);
    return json({ success: false, error: "Featured Fan Voices are temporarily unavailable." }, 500);
  }
}
