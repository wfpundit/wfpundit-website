const SOURCE = "https://media.wfpundit.uk/uploads/wf-pundit-1796053751987-93eeaa0e2b80.jpg";

export async function onRequest() {
  try {
    const upstream = await fetch(SOURCE, {
      cf: {
        cacheEverything: true,
        cacheTtl: 86400
      }
    });

    if (!upstream.ok || !upstream.body) {
      return new Response("WF Pundit portrait image is unavailable.", {
        status: 502,
        headers: { "Cache-Control": "no-store" }
      });
    }

    const headers = new Headers();
    headers.set("Content-Type", upstream.headers.get("Content-Type") || "image/jpeg");
    headers.set("Cache-Control", "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800");
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Cross-Origin-Resource-Policy", "same-origin");
    headers.set("X-Content-Type-Options", "nosniff");

    return new Response(upstream.body, {
      status: 200,
      headers
    });
  } catch (error) {
    console.error("Support Studio portrait proxy failed:", error);
    return new Response("WF Pundit portrait image is unavailable.", {
      status: 502,
      headers: { "Cache-Control": "no-store" }
    });
  }
}
