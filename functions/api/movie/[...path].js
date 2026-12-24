import { isSiteAdmin } from "../_auth.js";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow"
    }
  });
}

function getRendererBase(env) {
  const raw = String(env.MOVIE_RENDERER_URL || "").trim().replace(/\/+$/, "");
  if (!raw) return "";
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error("MOVIE_RENDERER_URL must use HTTPS. Use a secured HTTPS tunnel for a computer running the renderer.");
  return url.toString().replace(/\/$/, "");
}

async function parseRendererResponse(response) {
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); }
  catch { return { error: "The movie renderer returned an invalid response." }; }
  if (!response.ok) return { error: String(data.error || data.message || "The movie renderer rejected the request.").slice(0, 500) };
  return data;
}

export async function onRequest({ request, env, params }) {
  let authorised = false;
  try { authorised = await isSiteAdmin(request, env); }
  catch (error) { console.error("Movie API administrator check failed:", error); }
  if (!authorised) return json({ error: "Not found." }, 404);

  const parts = Array.isArray(params?.path) ? params.path.map(String) : [String(params?.path || "")];
  const route = parts.filter(Boolean);
  const method = request.method.toUpperCase();
  let base = "";
  try { base = getRendererBase(env); }
  catch (error) { return json({ error: error.message }, 500); }

  if (method === "GET" && route.length === 1 && route[0] === "status") {
    const configured = Boolean(base && String(env.MOVIE_RENDERER_TOKEN || "").trim());
    if (!configured) return json({ enabled: false, configured: false, reachable: false, engine: "not_configured" });
    try {
      const health = await fetch(base + "/health", {
        method: "GET",
        headers: { "Accept": "application/json" },
        signal: AbortSignal.timeout(5000)
      });
      const payload = health.ok ? await health.json().catch(() => ({})) : {};
      const reachable = Boolean(health.ok && payload.ok === true);
      return json({ enabled: reachable, configured: true, reachable, engine: reachable ? "online" : "offline" });
    } catch {
      return json({ enabled: false, configured: true, reachable: false, engine: "offline" });
    }
  }
  if (!base || !String(env.MOVIE_RENDERER_TOKEN || "").trim()) return json({ error: "The AI movie renderer is not connected. Configure MOVIE_RENDERER_URL and MOVIE_RENDERER_TOKEN after deploying a compatible GPU rendering service." }, 503);

  const headers = new Headers({ "Accept": "application/json", "Content-Type": "application/json" });
  if (env.MOVIE_RENDERER_TOKEN) headers.set("Authorization", "Bearer " + String(env.MOVIE_RENDERER_TOKEN));
  let upstreamUrl = "";
  let init = { method: "GET", headers };

  if (method === "POST" && route.length === 1 && route[0] === "generate") {
    let body;
    try { body = await request.json(); }
    catch { return json({ error: "Send a valid JSON movie request." }, 400); }
    const prompt = String(body.prompt || "").trim();
    const duration = Number(body.duration_seconds);
    const ratios = new Set(["16:9", "9:16", "1:1"]);
    const resolutions = new Set(["480p", "720p", "1080p"]);
    if (!prompt) return json({ error: "A movie prompt is required." }, 400);
    if (prompt.length > 12000) return json({ error: "Prompts must be 12,000 characters or fewer." }, 400);
    if (!Number.isInteger(duration) || duration < 120 || duration > 1800) return json({ error: "Movie duration must be between 120 and 1,800 seconds (2–30 minutes)." }, 400);
    if (!ratios.has(String(body.aspect_ratio || ""))) return json({ error: "Choose a supported movie aspect ratio." }, 400);
    if (!resolutions.has(String(body.resolution || ""))) return json({ error: "Choose a supported output resolution." }, 400);
    upstreamUrl = base + "/v1/movies";
    init = {
      method: "POST",
      headers,
      body: JSON.stringify({
        prompt,
        genre: String(body.genre || "").trim().slice(0, 80),
        visual_style: String(body.visual_style || "").trim().slice(0, 600),
        duration_seconds: duration,
        aspect_ratio: String(body.aspect_ratio),
        resolution: String(body.resolution),
        include_dialogue: body.include_dialogue !== false
      })
    };
  } else if (method === "GET" && route.length === 2 && route[0] === "jobs") {
    const jobId = route[1];
    if (!/^[A-Za-z0-9_-]{6,128}$/.test(jobId)) return json({ error: "Invalid movie job ID." }, 400);
    upstreamUrl = base + "/v1/movies/" + encodeURIComponent(jobId);
  } else {
    return json({ error: "Unsupported movie API route." }, 404);
  }

  try {
    const upstream = await fetch(upstreamUrl, { ...init, signal: AbortSignal.timeout(20000) });
    const data = await parseRendererResponse(upstream);
    const status = upstream.ok ? upstream.status : (upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502);
    return json(data, status);
  } catch (error) {
    console.error("Movie renderer request failed:", error);
    return json({ error: "The movie renderer could not be reached. Check that its HTTPS endpoint is online." }, 502);
  }
}