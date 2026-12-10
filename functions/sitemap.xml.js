const SITE = "https://www.wfpundit.uk";

function xmlEscape(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function formatLastmod(value) {
  const rawDate = String(value || "").trim();
  if (!rawDate) return "";
  const normalizedDate = rawDate.replace(" ", "T");
  const date = new Date(/(?:Z|[+-]\d{2}:\d{2})$/i.test(normalizedDate)
    ? normalizedDate
    : normalizedDate + "Z");
  return Number.isNaN(date.getTime())
    ? ""
    : `<lastmod>${date.toISOString().slice(0, 10)}</lastmod>`;
}

export async function onRequestGet({ env }) {
  try {
    const { results = [] } = await env.DB.prepare(
      "SELECT id, created_at FROM articles WHERE status = ? ORDER BY created_at DESC"
    ).bind("published").all();

    const latestPublished = results[0] || null;
    const urls = [
      `<url><loc>${SITE}/</loc>${formatLastmod(latestPublished && latestPublished.created_at)}</url>`,
      `<url><loc>${SITE}/privacy-policy.html</loc></url>`,
      `<url><loc>${SITE}/terms-of-service.html</loc></url>`,
      ...results
        .filter(article => Number.isSafeInteger(Number(article.id)) && Number(article.id) > 0)
        .map(article => `<url><loc>${SITE}/article?id=${encodeURIComponent(article.id)}</loc>${formatLastmod(article.created_at)}</url>`)
    ];

    const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>`;
    return new Response(body, {
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "public, max-age=0, s-maxage=900"
      }
    });
  } catch (error) {
    console.error("WF Pundit sitemap error:", error);
    return new Response("Sitemap temporarily unavailable", { status: 500 });
  }
}
