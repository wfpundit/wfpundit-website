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

function referenceCode(id, createdAt) {
  const year = new Date(createdAt).getUTCFullYear();
  return "WFV-" + (Number.isFinite(year) ? year : new Date().getUTCFullYear()) +
    "-" + String(id).replace(/-/g, "").slice(0, 8).toUpperCase();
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
               publication_consent_at, permission_confirmed, adult_submitter_confirmed
        FROM fan_voice_submissions
        WHERE id = ? AND status = 'published'
        LIMIT 1
      `).bind(id).first();
      if (!submission || !hasPublicationPermission(submission)) {
        return json({ success: false, error: "Video not found." }, 404);
      }
      if (!submission.edited_object_key) return json({ success: false, error: "Video not found." }, 404);
      const object = await env.FAN_VOICES_BUCKET.get(submission.edited_object_key);
      if (!object) return json({ success: false, error: "Video not found." }, 404);
      const fileName = String(submission.edited_file_name || submission.file_name || "fan-voice-video").replaceAll("\\", "_").replaceAll("/", "_").replaceAll("\r", "_").replaceAll("\n", "_").replaceAll('"', "_");
      const headers = new Headers();
      headers.set("Content-Type", submission.edited_mime_type || submission.mime_type || "application/octet-stream");
      headers.set("Content-Disposition", "inline; filename=\"" + fileName + "\"");
      headers.set("Content-Length", String(object.size || submission.edited_file_size || submission.file_size || 0));
      headers.set("Cache-Control", "public, max-age=60, must-revalidate");
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Referrer-Policy", "no-referrer");
      headers.set("Accept-Ranges", "none");
      headers.set("Cross-Origin-Resource-Policy", "same-origin");
      return new Response(object.body, { status: 200, headers });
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
      createdAt: item.created_at,
      referenceCode: referenceCode(item.id, item.created_at)
    }));
    return json({ success: true, videos });
  } catch (error) {
    console.error("WF Pundit featured Fan Voices could not be loaded:", error);
    return json({ success: false, error: "Featured Fan Voices are temporarily unavailable." }, 500);
  }
}
