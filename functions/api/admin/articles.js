import { notifyPublishedArticle } from "../_notifications.js";
import { adminAuthorised } from "../_auth.js";

const INDEXNOW_KEY = "71cd2b2d065449dc981247d39110c800";

async function ensureIndexNowState(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS wf_indexnow_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      cooldown_until INTEGER NOT NULL DEFAULT 0
    )
  `).run();
  await env.DB.prepare(`
    INSERT OR IGNORE INTO wf_indexnow_state (id, cooldown_until)
    VALUES (1, 0)
  `).run();
}

function indexNowRetryDelayMs(retryAfter, now = Date.now()) {
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.ceil(seconds * 1000);
    }
    const retryDate = Date.parse(retryAfter);
    if (Number.isFinite(retryDate) && retryDate > now) {
      return retryDate - now;
    }
  }
  // IndexNow's 429 guidance recommends a 15-minute pause without Retry-After.
  return 15 * 60 * 1000;
}

async function submitIndexNow(articleSlug, env) {
  const articleUrl =
    "https://www.wfpundit.uk/article?slug=" +
    encodeURIComponent(articleSlug);

  try {
    await ensureIndexNowState(env);
    const now = Date.now();
    const state = await env.DB.prepare(
      "SELECT cooldown_until FROM wf_indexnow_state WHERE id = 1"
    ).first();
    const cooldownUntil = Number(state?.cooldown_until || 0);

    if (cooldownUntil > now) {
      return {
        success: false,
        skipped: true,
        httpStatus: 429,
        outcome: "rate_limit_cooldown",
        retryAfterSeconds: Math.ceil((cooldownUntil - now) / 1000)
      };
    }

    const response = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8"
      },
      body: JSON.stringify({
        host: "www.wfpundit.uk",
        key: INDEXNOW_KEY,
        keyLocation:
          "https://www.wfpundit.uk/" + INDEXNOW_KEY + ".txt",
        urlList: [articleUrl]
      })
    });

    if (response.status === 429) {
      const delayMs = indexNowRetryDelayMs(
        response.headers.get("Retry-After"),
        now
      );
      const nextAllowedAt = now + delayMs;
      await env.DB.prepare(
        "UPDATE wf_indexnow_state SET cooldown_until = MAX(cooldown_until, ?) WHERE id = 1"
      ).bind(nextAllowedAt).run();

      console.warn(
        "WF Pundit IndexNow rate limited; submissions paused for",
        Math.ceil(delayMs / 1000),
        "seconds."
      );
      return {
        success: false,
        httpStatus: 429,
        outcome: "rate_limited",
        retryAfterSeconds: Math.ceil(delayMs / 1000)
      };
    }

    const diagnostic = {
      success: response.ok,
      httpStatus: response.status,
      outcome: response.ok ? "accepted" : "rejected"
    };

    if (!response.ok) {
      console.error("WF Pundit IndexNow submission failed:", response.status);
    } else {
      console.log("WF Pundit IndexNow notification accepted:", response.status, articleUrl);
    }

    return diagnostic;
  } catch (error) {
    // Search-engine notification must never prevent an article from publishing.
    console.error("WF Pundit IndexNow request failed:", error);
    return {
      success: false,
      httpStatus: null,
      outcome: "request_error"
    };
  }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}


function makeSlug(title) {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/*
 * VALIDATE NEWS SOURCES
 *
 * New format:
 * Source name — https://example.com
 * Source name — https://example.org
 *
 * Maximum: four sources.
 *
 * Older articles using source + source_url are still supported.
 */
function validateSourceInformation(sourceValue, sourceUrlValue) {
  const source = String(sourceValue || "").trim();
  const sourceUrl = String(sourceUrlValue || "").trim();

  if (source.length > 12000 || sourceUrl.length > 2048) {
    throw new Error("Article source information is too long.");
  }

  if (sourceUrl) {
    let parsedSourceUrl;

    try {
      parsedSourceUrl = new URL(sourceUrl);
    } catch {
      throw new Error("The source URL is invalid.");
    }

    if (parsedSourceUrl.protocol !== "https:") {
      throw new Error("The source URL must use HTTPS.");
    }
  }

  const lines = source
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);

  if (lines.length > 4) {
    throw new Error("You can add a maximum of four news sources.");
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const separator = line.lastIndexOf(" — ");

    // Support older single-source records that have no separate URL.
    if (separator < 1) {
      if (lines.length === 1 && !sourceUrl && line.length <= 180) {
        continue;
      }

      throw new Error(
        "Source " + (i + 1) +
        " must use this format: Source name — https://link"
      );
    }

    const name = line.slice(0, separator).trim();
    const rawUrl = line.slice(separator + 3).trim();

    if (!name || name.length > 180) {
      throw new Error(
        "Source " + (i + 1) +
        " needs a name of 180 characters or fewer."
      );
    }

    if (rawUrl.length > 2048) {
      throw new Error(
        "Source " + (i + 1) + " link is too long."
      );
    }

    let parsedUrl;

    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      throw new Error(
        "Source " + (i + 1) + " has an invalid link."
      );
    }

    if (parsedUrl.protocol !== "https:") {
      throw new Error(
        "Source " + (i + 1) +
        " link must use HTTPS."
      );
    }
  }

  return {
    source,
    sourceUrl
  };
}


function validatePhotoSource(value,label) {
  const raw=String(value||"").trim();
  if(!raw)return "";
  if(raw.length>2048)throw new Error(label+" URL is too long.");
  let url;try{url=new URL(raw);}catch{throw new Error(label+" URL is invalid.");}
  if(url.protocol!=="https:")throw new Error(label+" URL must use HTTPS.");
  return url.href;
}
function validateGallery(value) {
  let media=value;
  if(typeof value==="string"){try{media=JSON.parse(value||"[]");}catch{throw new Error("The article photo gallery is invalid.");}}
  const legacyArray=Array.isArray(media);
  const featured=legacyArray?{}:(media&&typeof media==="object"?(media.featured||{}):{});
  const items=legacyArray?media:(media&&Array.isArray(media.items)?media.items:[]);
  if(!Array.isArray(items)||items.length>12)throw new Error("An article can contain up to 12 additional photographs.");
  const rightsAllowed=["","owned","licensed","open","pending"];
  const cleanFeatured={
    credit:String(featured.credit||"").trim().slice(0,180),
    source:validatePhotoSource(featured.source,"Featured photo source"),
    rightsStatus:rightsAllowed.includes(String(featured.rightsStatus||""))?String(featured.rightsStatus||""):""
  };
  const cleanItems=items.map((item,index)=>{
    if(!item||typeof item.url!=="string")throw new Error("Gallery photo "+(index+1)+" is invalid.");
    let url;try{url=new URL(item.url);}catch{throw new Error("Gallery photo "+(index+1)+" has an invalid URL.");}
    if(url.protocol!=="https:")throw new Error("Gallery photo URLs must use HTTPS.");
    const rightsStatus=String(item.rightsStatus||"");
    if(!rightsAllowed.includes(rightsStatus))throw new Error("Gallery photo "+(index+1)+" has an invalid rights status.");
    return {
      url:url.href,
      caption:String(item.caption||"").trim().slice(0,160),
      credit:String(item.credit||"").trim().slice(0,180),
      source:validatePhotoSource(item.source,"Gallery photo "+(index+1)+" source"),
      rightsStatus,
      placement:["inline","end","collage"].includes(item.placement)?item.placement:"collage",
      afterParagraph:Math.min(8,Math.max(1,Number(item.afterParagraph)||1))
    };
  });
  return {featured:cleanFeatured,items:cleanItems};
}
function validateVideoUrl(value,requestedType) {
 const raw=String(value||"").trim();if(!raw)return {url:"",type:""};let url;try{url=new URL(raw);}catch{throw new Error("The video URL is invalid.");}
 if(url.protocol!=="https:")throw new Error("Video URLs must use HTTPS.");
 if(requestedType==="upload"&&url.hostname.toLowerCase()==="res.cloudinary.com"&&url.pathname.includes("/video/upload/"))return {url:url.href,type:"upload"};
 const host=url.hostname.toLowerCase().replace(/^www\./,"");
 if(["youtu.be","youtube.com","m.youtube.com","vimeo.com","player.vimeo.com"].includes(host))return {url:url.href,type:"embed"};
 throw new Error("Use a YouTube or Vimeo link, or upload a video through WF Pundit's secure media storage.");
}

// LOAD ALL ARTICLES, INCLUDING DRAFTS
export async function onRequestGet({ request, env }) {
  if (!(await adminAuthorised(request, env))) {
    return json({ error: "Unauthorised" }, 401);
  }

  try {
    const result = await env.DB.prepare(`
      SELECT * FROM articles
      ORDER BY created_at DESC
    `).all();

    return json({
      success: true,
      articles: result.results || []
    });

  } catch (error) {
    console.error("Admin article loading failed:", error);

    return json({
      error: "Unable to load articles"
    }, 500);
  }
}

// CREATE ARTICLE
export async function onRequestPost({ request, env }) {
  if (!(await adminAuthorised(request, env))) {
    return json({ error: "Unauthorised" }, 401);
  }

  try {
    const data = await request.json();
    const title = String(data.title || "").trim();

    if (!title) {
      return json({
        error: "Article title is required"
      }, 400);
    }

    let sourceInformation;

    try {
      sourceInformation = validateSourceInformation(
        data.source,
        data.source_url
      );
    } catch (error) {
      return json({
        error: error.message
      }, 400);
    }

    const slug = makeSlug(data.slug || title);

    if (!slug) {
      return json({
        error: "A valid article slug is required"
      }, 400);
    }

    const status = data.status === "published"
      ? "published"
      : "draft";

    const now = new Date().toISOString();

    const result = await env.DB.prepare(`
      INSERT INTO articles
      (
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
        status,
        author,
        created_at,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      title,
      slug,
      String(data.kicker || "").trim().slice(0, 60),
      data.summary || "",
      String(data.pull_quote || "").trim().slice(0, 420),
      data.content || "",
      sourceInformation.source,
      sourceInformation.sourceUrl,
      data.image_url || "",
      JSON.stringify(validateGallery(data.gallery_json)),
      validateVideoUrl(data.video_url, data.video_type).url,
      validateVideoUrl(data.video_url, data.video_type).type,
      data.category || "Women's Football",
      status,
      data.author || "WF Pundit",
      now,
      now
    ).run();

    const articleId = result.meta.last_row_id;

    // Notify readers and search engines only after publication.
    let indexNow = null;
    if (status === "published") {
      await notifyPublishedArticle(env, {
        id: articleId,
        slug,
        title,
        summary: data.summary || "",
        content: data.content || "",
        category: data.category || "Women's Football",
        image_url: data.image_url || ""
      });
      indexNow = await submitIndexNow(slug, env);
    }

    return json({
      success: true,
      message: "Article created",
      id: articleId,
      indexNow
    }, 201);

  } catch (error) {
    console.error("Article creation failed:", error);

    return json({
      error: "Unable to create article. Check that its slug is unique."
    }, 500);
  }
}

// UPDATE ARTICLE
export async function onRequestPut({ request, env }) {
  if (!(await adminAuthorised(request, env))) {
    return json({ error: "Unauthorised" }, 401);
  }

  try {
    const data = await request.json();
    const id = Number(data.id);
    const title = String(data.title || "").trim();

    if (!Number.isInteger(id) || id < 1 || !title) {
      return json({
        error: "Valid article ID and title are required"
      }, 400);
    }

    let sourceInformation;

    try {
      sourceInformation = validateSourceInformation(
        data.source,
        data.source_url
      );
    } catch (error) {
      return json({
        error: error.message
      }, 400);
    }

    const existing = await env.DB.prepare(`
      SELECT id, status, slug
      FROM articles
      WHERE id = ?
      LIMIT 1
    `).bind(id).first();

    if (!existing) {
      return json({
        error: "Article not found"
      }, 404);
    }

    const slug = makeSlug(data.slug || title);

    if (!slug) {
      return json({
        error: "A valid article slug is required"
      }, 400);
    }

    const status = data.status === "published"
      ? "published"
      : "draft";

    const result = await env.DB.prepare(`
      UPDATE articles SET
        title = ?,
        slug = ?,
        kicker = ?,
        summary = ?,
        pull_quote = ?,
        content = ?,
        source = ?,
        source_url = ?,
        image_url = ?,
        gallery_json = ?,
        video_url = ?,
        video_type = ?,
        category = ?,
        status = ?,
        author = ?,
        updated_at = ?
      WHERE id = ?
    `).bind(
      title,
      slug,
      String(data.kicker || "").trim().slice(0, 60),
      data.summary || "",
      String(data.pull_quote || "").trim().slice(0, 420),
      data.content || "",
      sourceInformation.source,
      sourceInformation.sourceUrl,
      data.image_url || "",
      JSON.stringify(validateGallery(data.gallery_json)),
      validateVideoUrl(data.video_url, data.video_type).url,
      validateVideoUrl(data.video_url, data.video_type).type,
      data.category || "Women's Football",
      status,
      data.author || "WF Pundit",
      new Date().toISOString(),
      id
    ).run();

    if (!result.meta.changes) {
      return json({
        error: "Article not found"
      }, 404);
    }

    let indexNow = null;
    if (status === "published") {
      // Notify readers only when an existing draft becomes published.
      if (existing.status !== "published") {
        await notifyPublishedArticle(env, {
          id,
          slug,
          title,
          summary: data.summary || "",
          content: data.content || "",
          category: data.category || "Women's Football",
          image_url: data.image_url || ""
        });
      }

      // IndexNow is a URL-change notification. Do not submit the same
      // already-published URL on every routine article edit; repeated posts
      // can trigger HTTP 429 rate limits. Submit when first published or
      // when its public slug (and therefore URL) changes.
      const isNewlyPublished = existing.status !== "published";
      const publicUrlChanged = String(existing.slug || "") !== slug;

      if (isNewlyPublished || publicUrlChanged) {
        indexNow = await submitIndexNow(slug, env);
      } else {
        indexNow = {
          success: true,
          skipped: true,
          outcome: "unchanged_url"
        };
      }
    }

    return json({
      success: true,
      message: "Article updated",
      indexNow
    });

  } catch (error) {
    console.error("Article update failed:", error);

    return json({
      error: "Unable to update article. Check that its slug is unique."
    }, 500);
  }
}

// DELETE ARTICLE
export async function onRequestDelete({ request, env }) {
  if (!(await adminAuthorised(request, env))) {
    return json({ error: "Unauthorised" }, 401);
  }

  try {
    const data = await request.json();
    const id = Number(data.id);

    if (!Number.isInteger(id) || id < 1) {
      return json({
        error: "Valid article ID is required"
      }, 400);
    }

    const result = await env.DB.prepare(
      "DELETE FROM articles WHERE id = ?"
    ).bind(id).run();

    if (!result.meta.changes) {
      return json({
        error: "Article not found"
      }, 404);
    }

    return json({
      success: true,
      message: "Article deleted"
    });

  } catch (error) {
    console.error("Article deletion failed:", error);

    return json({
      error: "Unable to delete article"
    }, 500);
  }
}
