
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json"
    }
  });
}

export async function onRequestGet({ request, env }) {
  try {
    const url = new URL(request.url);
    const requestedSlug = String(url.searchParams.get("slug") || "").trim();
    const id = Number(url.searchParams.get("id"));

    if (!requestedSlug && (!Number.isSafeInteger(id) || id < 1)) {
      return json({
        success: false,
        error: "A valid article slug or ID is required."
      }, 400);
    }

    const lookupColumn = requestedSlug ? "slug" : "id";
    const lookupValue = requestedSlug || id;
    const article = await env.DB.prepare(`
      SELECT
        id,
        title,
        slug,
        kicker,
        summary,
        pull_quote,
        content,
        source,
        source_url,
        image_url,
        gallery_json,
        video_url,
        video_type,
        category,
        author,
        created_at
      FROM articles
      WHERE ${lookupColumn} = ? AND status = ?
      LIMIT 1
    `).bind(lookupValue, "published").first();

    if (!article) {
      return json({
        success: false,
        error: "Article not found."
      }, 404);
    }

    return json({
      success: true,
      article
    });

  } catch (error) {
    console.error("Article API error:", error);

    return json({
      success: false,
      error: "Unable to load this article."
    }, 500);
  }
}
