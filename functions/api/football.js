
const ALLOWED_LEAGUES = new Set([
  "wsl",
  "ligaf",
  "uwcl",
  "nsl",
  "uslsuperleague",
  "premiereligue",
  "aleaguewomen",
  "womenseuro",
  "womensworldcup"
]);

const API_BASE = "https://api.api-ninjas.com/v1";

function normaliseTeamName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/women'?s?|wfc|fcw|afc|fc|cf|club|football club/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\\s+/g, " ");
}

async function lookupTeamCrest(name, key) {
  if (!name || !key) return "";
  const cache = caches.default;
  const cleanName = String(name)
    .replace(/\\b(women'?s?|wfc)\\b/gi, " ")
    .replace(/\\s+/g, " ")
    .trim();
  const cacheRequest = new Request(
    "https://wfpundit.uk/__wf_team_logo_cache/" +
    encodeURIComponent(normaliseTeamName(cleanName))
  );

  try {
    const cached = await cache.match(cacheRequest);
    if (cached) {
      const saved = await cached.json();
      if (saved && typeof saved.logo === "string") return saved.logo;
    }
  } catch {}

  try {
    // API Ninjas' Logo API uses the existing API_NINJAS_KEY.
    // Use its thumbnail field, which is available without the premium full-size image.
    const apiUrl = new URL("https://api.api-ninjas.com/v1/logo");
    apiUrl.searchParams.set("name", cleanName);
    const response = await fetch(apiUrl.toString(), {
      headers: { "X-Api-Key": key },
      cf: { cacheTtl: 86400, cacheEverything: true }
    });
    if (!response.ok) return "";

    const payload = await response.json();
    const results = Array.isArray(payload) ? payload : [];
    const wanted = normaliseTeamName(cleanName);
    const exact = results.find(item =>
      normaliseTeamName(item?.name) === wanted
    );
    const candidate = exact?.image_thumbnail;
    const logo = typeof candidate === "string" &&
      candidate.startsWith("https://") ? candidate : "";

    await cache.put(cacheRequest, new Response(JSON.stringify({ logo }), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=2592000"
      }
    }));
    return logo;
  } catch {
    return "";
  }
}

async function addTeamCrests(matches, key) {
  if (!key || !Array.isArray(matches) || !matches.length) return matches;
  const teamName = value =>
    String(value?.name || value || "").trim();
  const names = new Set();

  for (const match of matches) {
    const home = teamName(match?.home_team || match?.home);
    const away = teamName(match?.away_team || match?.away);
    if (home && !match.home_team_logo && !match.home_logo) names.add(home);
    if (away && !match.away_team_logo && !match.away_logo) names.add(away);
  }

  // Limit lookups per response; successful and unsuccessful results are cached.
  const selected = [...names].slice(0, 16);
  const logos = new Map(await Promise.all(
    selected.map(async name => [name, await lookupTeamCrest(name, key)])
  ));

  return matches.map(match => {
    const home = teamName(match?.home_team || match?.home);
    const away = teamName(match?.away_team || match?.away);
    return {
      ...match,
      ...(match.home_team_logo || match.home_logo || !logos.get(home)
        ? {}
        : { home_team_logo: logos.get(home) }),
      ...(match.away_team_logo || match.away_logo || !logos.get(away)
        ? {}
        : { away_team_logo: logos.get(away) })
    };
  });
}

function json(data, status = 200) {
  const isStandings = data?.type === "standings";
  const cacheControl = status >= 400
    ? "no-store"
    : isStandings
      ? "public, max-age=180"
      : "public, max-age=10, s-maxage=10";
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": cacheControl
    }
  });
}

export async function onRequestGet({ request, env }) {
  const key = env.API_NINJAS_KEY;

  if (!key) {
    return json({
      success: false,
      error: "Football data is not configured yet."
    }, 503);
  }

  const url = new URL(request.url);
  const type = url.searchParams.get("type") || "matches";
  const league = (url.searchParams.get("league") || "wsl").toLowerCase();
  const date = url.searchParams.get("date");
  const team = String(url.searchParams.get("team") || "").trim();

  if (!["matches", "standings", "squads"].includes(type)) {
    return json({ success: false, error: "Invalid data type." }, 400);
  }
  if (type === "squads" && (!team || team.length > 90)) {
    return json({ success: false, error: "Enter a valid team name to load its squad." }, 400);
  }

  if (!ALLOWED_LEAGUES.has(league)) {
    return json({ success: false, error: "Competition is not supported." }, 400);
  }

  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return json({ success: false, error: "Date must use YYYY-MM-DD." }, 400);
  }

  const endpoint = type === "standings"
    ? "soccerstandings"
    : type === "squads"
      ? "soccerplayers"
      : "soccermatches";

  const apiUrl = new URL(API_BASE + "/" + endpoint);
  apiUrl.searchParams.set("league", league);

  if (type === "matches" && date) {
    apiUrl.searchParams.set("date", date);
  }
  if (type === "squads") {
    apiUrl.searchParams.set("team", team);
  }

  try {
    const response = await fetch(apiUrl.toString(), {
      headers: { "X-Api-Key": key }
    });

    const raw = await response.text();
    let data;

    try {
      data = JSON.parse(raw);
    } catch {
      return json({
        success: false,
        error: "The football data provider returned an unreadable response."
      }, 502);
    }

    if (!response.ok) {
      return json({
        success: false,
        error: typeof data?.error === "string"
          ? data.error
          : "The football data provider could not complete the request."
      }, response.status === 429 ? 429 : 502);
    }

    if (type === "squads") {
      const rows = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.results) ? data.results : [];
      const players = rows
        .filter(player => player && player.roster_status !== "not_on_roster")
        .map(player => ({
          name: String(player.name || [player.first_name, player.last_name].filter(Boolean).join(" ")).trim(),
          position: String(player.position || ""),
          jersey_number: player.jersey_number ?? null
        }))
        .filter(player => player.name)
        .filter((player, index, all) => all.findIndex(item => item.name.toLowerCase() === player.name.toLowerCase()) === index)
        .slice(0, 40);
      return json({ success: true, type, league, team, data: players });
    }

    const rows = Array.isArray(data) ? data : [];
    const enrichedRows = type === "matches"
      ? await addTeamCrests(rows, key)
      : rows;

    return json({
      success: true,
      type,
      league,
      data: enrichedRows
    });
  } catch (error) {
    return json({
      success: false,
      error: "Unable to connect to the football data provider."
    }, 502);
  }
}
