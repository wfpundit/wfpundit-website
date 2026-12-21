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
      "SELECT id, slug, created_at, updated_at FROM articles WHERE status = ? ORDER BY created_at DESC"
    ).bind("published").all();

    const latestPublished = results[0] || null;
    const urls = [
      `<url><loc>${SITE}/</loc>${formatLastmod(latestPublished && (latestPublished.updated_at || latestPublished.created_at))}</url>`,
      `<url><loc>${SITE}/about</loc></url>`,
      `<url><loc>${SITE}/latest</loc></url>`,
      `<url><loc>${SITE}/editorial-policy</loc></url>`,
      `<url><loc>${SITE}/competitions</loc></url>`,
      `<url><loc>${SITE}/authors/laura-vance</loc></url>`,
      `<url><loc>${SITE}/authors/oscar-halstead</loc></url>`,
      `<url><loc>${SITE}/competitions/wsl</loc></url>`,
      `<url><loc>${SITE}/competitions/liga-f</loc></url>`,
      `<url><loc>${SITE}/competitions/uwcl</loc></url>`,
      `<url><loc>${SITE}/competitions/nwsl</loc></url>`,
      `<url><loc>${SITE}/competitions/usl-super-league</loc></url>`,
      `<url><loc>${SITE}/competitions/premiere-ligue</loc></url>`,
      `<url><loc>${SITE}/competitions/a-league-women</loc></url>`,
      `<url><loc>${SITE}/competitions/womens-euro</loc></url>`,
      `<url><loc>${SITE}/competitions/womens-world-cup</loc></url>`,
      `<url><loc>${SITE}/privacy-policy</loc></url>`,
      `<url><loc>${SITE}/terms-of-service</loc></url>`,
      ...results
        .filter(article => Number.isSafeInteger(Number(article.id)) && Number(article.id) > 0)
        .map(article => {
          const slug = String(article.slug || "").trim();
          const validSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug) && slug.length <= 180;
          const loc = validSlug
            ? `${SITE}/article?slug=${encodeURIComponent(slug)}`
            : `${SITE}/article?id=${encodeURIComponent(article.id)}`;
          return `<url><loc>${xmlEscape(loc)}</loc>${formatLastmod(article.updated_at || article.created_at)}</url>`;
        })
    ];

    const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>`;
    return new Response(body, {
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "public, max-age=0, s-maxage=60"
      }
    });
  } catch (error) {
    console.error("WF Pundit sitemap error:", error);
    return new Response("Sitemap temporarily unavailable", { status: 500 });
  }
}
