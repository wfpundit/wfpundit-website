export async function onRequestGet({ request }) {
  const cf = request && request.cf ? request.cf : {};
  const rawCountry = typeof cf.country === "string"
    ? cf.country
    : request.headers.get("CF-IPCountry");
  const rawContinent = typeof cf.continent === "string" ? cf.continent : "";

  const countryCode = String(rawCountry || "").trim().toUpperCase();
  const continentCode = String(rawContinent || "").trim().toUpperCase();

  const country = /^[A-Z]{2}$/.test(countryCode) && countryCode !== "XX" && countryCode !== "T1"
    ? countryCode
    : null;
  const continent = /^(AF|AN|AS|EU|NA|OC|SA)$/.test(continentCode)
    ? continentCode
    : null;

  return Response.json(
    { country, continent },
    {
      headers: {
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff"
      }
    }
  );
}
