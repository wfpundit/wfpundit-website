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
  const manualSource = ["WhatsApp", "Gmail"].includes(String(submission.source_channel || ""));
  const sourcePermissionRecorded = manualSource
    ? Boolean(String(submission.permission_verified_by || "").trim())
    : Boolean(String(submission.publication_consent_text || "").trim());
  return Number(submission.publication_consent_confirmed) === 1 &&
    Number(submission.permission_confirmed) === 1 &&
    Number(submission.adult_submitter_confirmed) === 1 &&
    Boolean(submission.publication_consent_at) &&
    sourcePermissionRecorded;
}

export async function onRequestGet({ request, env }) {
  if (!env.DB || !env.FAN_VOICES_BUCKET) return json({ success: false, error: "The Fan Voices public feed is not connected to its database or video storage." }, 503);
  try {
    const url = new URL(request.url);
    const id = String(url.searchParams.get("id") || "").trim();

    if (id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, error: "Video not found." }, 404);
      const submission = await env.DB.prepare(`
        SELECT id, object_key, file_name, mime_type, file_size,
               edited_object_key, edited_file_name, edited_mime_type, edited_file_size, created_at,
               publication_consent_confirmed, publication_consent_text,
               publication_consent_at, permission_confirmed, adult_submitter_confirmed,
               source_channel, permission_verified_by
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
        AND (
          (
            source_channel IN ('WhatsApp', 'Gmail')
            AND permission_verified_by IS NOT NULL
            AND TRIM(permission_verified_by) != ''
          )
          OR (
            COALESCE(source_channel, 'Website') NOT IN ('WhatsApp', 'Gmail')
            AND publication_consent_text IS NOT NULL
            AND TRIM(publication_consent_text) != ''
          )
        )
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
