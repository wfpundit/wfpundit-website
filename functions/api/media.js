function notFound() {
  return new Response("Image not found", {
    status: 404,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

// Public, read-only delivery for article images stored in the private R2
// bucket. Only generated uploads/ object keys are accepted.
export async function onRequestGet({ request, env }) {
  try {
    if (!env.MEDIA_BUCKET || typeof env.MEDIA_BUCKET.get !== "function") {
      return new Response("Media storage is unavailable", {
        status: 503,
        headers: { "Cache-Control": "no-store" }
      });
    }

    const url = new URL(request.url);
    const key = String(url.searchParams.get("key") || "").trim();
    const segments = key.split("/");

    if (
      key.length > 300 ||
      !key.startsWith("uploads/") ||
      !/^uploads\/[A-Za-z0-9._/-]+$/.test(key) ||
      segments.some(segment => !segment || segment === "." || segment === "..")
    ) {
      return notFound();
    }

    const object = await env.MEDIA_BUCKET.get(key);
    if (!object) return notFound();

    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("Content-Type", object.httpMetadata?.contentType || "application/octet-stream");
    headers.set("Content-Disposition", "inline");
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    if (object.httpEtag) headers.set("ETag", object.httpEtag);

    return new Response(object.body, {
      status: 200,
      headers
    });
  } catch (error) {
    console.error("WF Pundit article image delivery failed:", error);
    return new Response("Unable to load image", {
      status: 500,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      }
    });
  }
}
