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

function timestamp(value) {
  const seconds = Math.max(0, Number(value) || 0);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const whole = Math.floor(seconds % 60);
  const millis = Math.floor((seconds - Math.floor(seconds)) * 1000);
  return String(hours).padStart(2, "0") + ":" +
    String(minutes).padStart(2, "0") + ":" +
    String(whole).padStart(2, "0") + "." +
    String(millis).padStart(3, "0");
}

function makeWordTimings(result) {
  const collected = [];
  const add = entry => {
    const word = String(entry?.word ?? entry?.text ?? "").trim();
    const start = Number(entry?.start ?? entry?.start_time);
    const end = Number(entry?.end ?? entry?.end_time);
    if (word && Number.isFinite(start) && Number.isFinite(end) && end > start) {
      collected.push({ word, start: Math.max(0, start), end });
    }
  };
  const topWords = Array.isArray(result?.words) ? result.words :
    (Array.isArray(result?.words?.items) ? result.words.items : []);
  topWords.forEach(add);
  const segments = Array.isArray(result?.segments) ? result.segments : [];
  segments.forEach(segment => {
    const words = Array.isArray(segment?.words) ? segment.words :
      (Array.isArray(segment?.words?.items) ? segment.words.items : []);
    words.forEach(add);
  });
  const seen = new Set();
  return collected.sort((x,y)=>x.start-y.start).filter(item => {
    const key=item.word.toLowerCase()+"|"+item.start.toFixed(3)+"|"+item.end.toFixed(3);
    if(seen.has(key))return false;
    seen.add(key);return true;
  });
}

function makeVtt(result, duration) {
  if (typeof result?.vtt === "string" && result.vtt.trim()) {
    return result.vtt.trim().startsWith("WEBVTT") ? result.vtt.trim() : "WEBVTT\n\n" + result.vtt.trim();
  }

  const segments = Array.isArray(result?.segments) ? result.segments : [];
  const segmentVtt = segments.map(segment => String(segment?.vtt || "").trim()).filter(Boolean).join("\n\n");
  if (segmentVtt) return segmentVtt.startsWith("WEBVTT") ? segmentVtt : "WEBVTT\n\n" + segmentVtt;
  const timed = segments.map(segment => {
    const text = String(segment?.text || segment?.transcription || "").trim();
    const start = Number(segment?.start ?? segment?.start_time);
    const end = Number(segment?.end ?? segment?.end_time);
    if (!text || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
    return { start, end, text };
  }).filter(Boolean);

  if (timed.length) {
    return "WEBVTT\n\n" + timed.map((cue, index) =>
      (index + 1) + "\n" + timestamp(cue.start) + " --> " + timestamp(cue.end) + "\n" + cue.text
    ).join("\n\n");
  }

  const fullText = String(result?.text || result?.transcription_info?.text || "").trim();
  if (!fullText) return "";
  const sentences = fullText.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [fullText];
  const parts = sentences.map(part => part.trim()).filter(Boolean);
  const totalWords = parts.reduce((sum, part) => sum + part.split(/\s+/).length, 0) || 1;
  let elapsed = 0;
  const cues = parts.map((part, index) => {
    const share = (part.split(/\s+/).length / totalWords) * duration;
    const start = elapsed;
    elapsed += share;
    return (index + 1) + "\n" + timestamp(start) + " --> " + timestamp(index === parts.length - 1 ? duration : elapsed) + "\n" + part;
  });
  return "WEBVTT\n\n" + cues.join("\n\n");
}

export async function onRequestPost({ request, env }) {
  if (!(await adminAuthorised(request, env))) return json({ success: false, error: "Administrator access is required to generate subtitles." }, 401);
  if (!validOrigin(request)) return json({ success: false, error: "This request must come from the WF Pundit review page." }, 403);
  if (!env.DB) return json({ success: false, error: "The Fan Voices database is unavailable." }, 503);
  if (!env.AI || typeof env.AI.run !== "function") {
    return json({ success: false, error: "Automatic subtitles are not enabled in this Pages environment. The Cloudflare Workers AI binding named AI must be connected to the production Pages project." }, 503);
  }

  try {
    const form = await request.formData();
    const id = String(form.get("id") || "").trim();
    const audio = form.get("audio");
    const duration = Math.max(0, Math.min(120, Number(form.get("duration")) || 0));
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, error: "Choose a valid Fan Voices submission." }, 400);
    if (!audio || typeof audio.arrayBuffer !== "function" || audio.size < 1000) {
      return json({ success: false, error: "The selected video did not provide a usable audio track." }, 400);
    }
    if (audio.size > 25_000_000) return json({ success: false, error: "The audio extract is too large. Choose a shorter clip." }, 413);
    const mime = String(audio.type || "").toLowerCase().split(";")[0].trim();
    if (!["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav", "audio/x-wav"].includes(mime)) {
      return json({ success: false, error: "The browser produced an unsupported audio format. Please try again in Chrome." }, 415);
    }

    const submission = await env.DB.prepare(
      "SELECT id, object_key, source_channel, publication_consent_confirmed, publication_consent_text, publication_consent_at, permission_confirmed, adult_submitter_confirmed FROM fan_voice_submissions WHERE id = ? LIMIT 1"
    ).bind(id).first();
    if (!submission) return json({ success: false, error: "The Fan Voices submission could not be found." }, 404);

    // The required Fan Voices checkbox already explains that audio may be
    // processed with AI-assisted speech-to-text to create subtitles. Trust
    // the recorded consent event and its audit fields rather than requiring
    // the stored wording to match one exact sentence character-for-character.
    const hasRecordedPermission =
      Number(submission.publication_consent_confirmed) === 1 &&
      Number(submission.permission_confirmed) === 1 &&
      Number(submission.adult_submitter_confirmed) === 1 &&
      Boolean(String(submission.publication_consent_at || "").trim()) &&
      Boolean(String(submission.publication_consent_text || "").trim());

    // Private manual intake is different from public website submissions:
    // the administrator has already received and checked the contributor's
    // written permission in WhatsApp or Gmail. For AI subtitle transcription
    // (private editorial processing only), accept that recorded private-review
    // permission plus the adult/guardian verification. Publishing still uses
    // its separate, stricter publication-consent checks.
    const verifiedManualIntake =
      String(submission.object_key || "").startsWith("fan-voices-originals/manual/") &&
      ["WhatsApp", "Gmail"].includes(String(submission.source_channel || "")) &&
      Number(submission.permission_confirmed) === 1 &&
      Number(submission.adult_submitter_confirmed) === 1;

    if (!hasRecordedPermission && !verifiedManualIntake) {
      return json({ success: false, error: "This submission is missing its recorded Fan Voices permission checks. Complete and save the contributor's permission record before generating subtitles." }, 403);
    }

    const bytes = new Uint8Array(await audio.arrayBuffer());
    // whisper-large-v3-turbo expects audio as a base64 string (not a
    // JavaScript number array). Encode in bounded chunks to avoid spreading
    // a large byte array into a single function call on mobile-sized clips.
    let binary = "";
    const chunkSize = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
    }
    const audioBase64 = btoa(binary);
    const result = await env.AI.run("@cf/openai/whisper-large-v3-turbo", {
      audio: audioBase64,
      task: "translate",
      vad_filter: true
    });
    const transcript = String(result?.text || result?.transcription_info?.text || "").trim();
    if (!transcript) return json({ success: false, error: "No clear speech was detected. Check that the clip has audible speech and try again." }, 422);

    const vtt = makeVtt(result, duration || 1);
    if (!vtt) return json({ success: false, error: "The transcription was returned without usable subtitle text." }, 502);
    const wordTimings = makeWordTimings(result);
    return json({ success: true, transcript, vtt, wordTimings, timedSegments: Array.isArray(result?.segments) ? result.segments.length : 0 });
  } catch (error) {
    console.error("WF Pundit Fan Voices transcription failed:", error);
    const detail = String(error?.message || error || "").slice(0, 180);
    return json({ success: false, error: "Automatic subtitles could not be generated. " + (detail || "Please try again.") }, 502);
  }
}
