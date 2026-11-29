import { json, readJson, validOrigin, currentUser } from "./_auth.js";

const ALLOWED_REACTIONS = ["like", "love", "wow", "laugh", "support"];

async function ensureArticleReactionTable(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS article_reactions (
      article_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      reaction TEXT NOT NULL CHECK (reaction IN ('like', 'love', 'wow', 'laugh', 'support')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (article_id, user_id)
    )
  `).run();
  await env.DB.prepare(`
    CREATE INDEX IF NOT EXISTS idx_article_reactions_article
    ON article_reactions (article_id)
  `).run();
}

async function publishedArticle(env, articleId) {
  return env.DB.prepare(`
    SELECT id FROM articles
    WHERE id = ? AND status = 'published'
    LIMIT 1
  `).bind(articleId).first();
}

export async function onRequestGet({ request, env }) {
  try {
    const articleId = Number(new URL(request.url).searchParams.get("articleId"));
    if (!Number.isSafeInteger(articleId) || articleId < 1) {
      return json({ success: false, error: "A valid article ID is required." }, 400);
    }
    if (!await publishedArticle(env, articleId)) {
      return json({ success: false, error: "Article not found." }, 404);
    }
    await ensureArticleReactionTable(env);
    const user = await currentUser(request, env);
    const totals = await env.DB.prepare(`
      SELECT reaction, COUNT(*) AS total
      FROM article_reactions
      WHERE article_id = ?
      GROUP BY reaction
    `).bind(articleId).all();
    const mine = user
      ? await env.DB.prepare("SELECT reaction FROM article_reactions WHERE article_id = ? AND user_id = ? LIMIT 1")
          .bind(articleId, user.id).first()
      : null;
    const counts = {};
    for (const row of totals.results || []) counts[row.reaction] = Number(row.total || 0);
    return json({ success: true, counts, my_reaction: mine?.reaction || null, logged_in: Boolean(user) });
  } catch (error) {
    console.error("Article reactions GET error:", error);
    return json({ success: false, error: "Unable to load article reactions." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    if (!validOrigin(request)) return json({ success: false, error: "Invalid request origin." }, 403);
    const user = await currentUser(request, env);
    if (!user) return json({ success: false, error: "Please log in to react to this article." }, 401);
    const body = await readJson(request);
    const articleId = Number(body.articleId);
    const reaction = typeof body.reaction === "string" ? body.reaction.toLowerCase() : "";
    if (!Number.isSafeInteger(articleId) || articleId < 1) {
      return json({ success: false, error: "A valid article ID is required." }, 400);
    }
    if (reaction !== "remove" && !ALLOWED_REACTIONS.includes(reaction)) {
      return json({ success: false, error: "Choose a valid reaction." }, 400);
    }
    if (!await publishedArticle(env, articleId)) {
      return json({ success: false, error: "Article not found." }, 404);
    }
    await ensureArticleReactionTable(env);
    if (reaction === "remove") {
      await env.DB.prepare("DELETE FROM article_reactions WHERE article_id = ? AND user_id = ?")
        .bind(articleId, user.id).run();
    } else {
      await env.DB.prepare(`
        INSERT INTO article_reactions (article_id, user_id, reaction)
        VALUES (?, ?, ?)
        ON CONFLICT(article_id, user_id)
        DO UPDATE SET reaction = excluded.reaction, created_at = CURRENT_TIMESTAMP
      `).bind(articleId, user.id, reaction).run();
    }
    return json({ success: true, message: reaction === "remove" ? "Reaction removed." : "Reaction saved." });
  } catch (error) {
    console.error("Article reactions POST error:", error);
    return json({ success: false, error: "Unable to save your reaction." }, 500);
  }
}
