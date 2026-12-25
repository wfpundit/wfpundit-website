import { isSiteAdmin } from "./api/_auth.js";
import { createSeoPageResponse } from "./_seo-pages.js";

function getKnownAuthorProfileUrl(authorName) {
  const profiles = {
    "laura vance": "https://www.wfpundit.uk/authors/laura-vance",
    "oscar halstead": "https://www.wfpundit.uk/authors/oscar-halstead"
  };
  return profiles[String(authorName || "").trim().toLowerCase()] || "";
}

function cleanArticleDescription(value, maxLength = 155) {
  const clean = String(value || "")
    .replace(/\r\n?/g, "\n")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/^\s{0,3}#{1,3}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*(?:[-*]|\d+\.)\s+/gm, "")
    .replace(/[*_~\x60]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= maxLength) return clean;
  let clipped = clean.slice(0, maxLength - 1);
  const lastSpace = clipped.lastIndexOf(" ");
  if (lastSpace > Math.floor(maxLength * 0.65)) clipped = clipped.slice(0, lastSpace);
  return clipped.trimEnd() + "…";
}

function buildArticleSeoTitle(value, maxLength = 60) {
  const suffix = " | WF Pundit";
  const available = maxLength - suffix.length;
  const clean = String(value || "")
    .normalize("NFKC")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[\uFE0E\uFE0F\u200D]/g, "")
    .replace(/\s*\|\s*WF Pundit$/i, "")
    .replace(/^[\s|:;—–-]+/, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!clean) return "Women's Football News" + suffix;
  if (clean.length <= available) return clean + suffix;

  let shortened = clean.slice(0, available - 1);
  const lastSpace = shortened.lastIndexOf(" ");
  if (lastSpace >= Math.floor((available - 1) * 0.55)) {
    shortened = shortened.slice(0, lastSpace);
  }
  return shortened.trimEnd() + "…" + suffix;
}

async function addVisitorAnalyticsScript(response, cacheControl = "public, max-age=0, s-maxage=300") {
  const contentType = response.headers.get("content-type") || "";
  if (response.status !== 200 || !contentType.includes("text/html")) return response;

  let document = await response.text();
  const injectedScripts = [];
  if (!document.includes('/visitor-analytics.js')) {
    injectedScripts.push('<script src="/visitor-analytics.js?v=traffic-source-sessions-1" defer></script>');
  }
  if (!document.includes('/admin-page-views.js')) {
    injectedScripts.push('<script src="/admin-page-views.js?v=3" defer></script>');
  }
  if (injectedScripts.length) {
    const scriptMarkup = injectedScripts.join("");
    if (/<\/body>/i.test(document)) {
      document = document.replace(/<\/body>/i, scriptMarkup + "</body>");
    } else {
      document += scriptMarkup;
    }
  }

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.delete("content-md5");
  headers.delete("content-range");
  headers.delete("etag");
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", cacheControl);
  return new Response(document, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}


export async function onRequest({ request, env, next }) {
  const url = new URL(request.url);

  // Send the old production Pages hostname to the official website.
  if (url.hostname === "wfpundit.pages.dev") {
    url.hostname = "www.wfpundit.uk";
    url.protocol = "https:";
    return Response.redirect(url.toString(), 301);
  }

  // Protect the admin dashboard before Cloudflare Pages serves its static HTML.
  if (/^\/admin(?:\.html)?\/?$/i.test(url.pathname)) {
    let authorised = false;
    try {
      authorised = await isSiteAdmin(request, env);
    } catch (error) {
      console.error("WF Pundit admin page access check failed:", error);
    }

    if (!authorised) {
      return new Response("Not Found", {
        status: 404,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, nofollow"
        }
      });
    }

    const adminResponse = await next();
    const adminHeaders = new Headers(adminResponse.headers);
    adminHeaders.set("X-Robots-Tag", "noindex, nofollow");
    adminHeaders.set("Cache-Control", "private, no-store");
    return new Response(adminResponse.body, {
      status: adminResponse.status,
      statusText: adminResponse.statusText,
      headers: adminHeaders
    });
  }

  // Keep the private Fan Voices moderation page behind the same verified
  // administrator session used by the editorial control room.
  if (/^\/fan-voices-review(?:\.html)?\/?$/i.test(url.pathname)) {
    let authorised = false;
    try {
      authorised = await isSiteAdmin(request, env);
    } catch (error) {
      console.error("WF Pundit Fan Voices page access check failed:", error);
    }

    if (!authorised) {
      return new Response("Not Found", {
        status: 404,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, nofollow"
        }
      });
    }

    const reviewResponse = await next();
    const reviewHeaders = new Headers(reviewResponse.headers);
    reviewHeaders.set("X-Robots-Tag", "noindex, nofollow");
    reviewHeaders.set("Cache-Control", "private, no-store");
    return new Response(reviewResponse.body, {
      status: reviewResponse.status,
      statusText: reviewResponse.statusText,
      headers: reviewHeaders
    });
  }

  // Keep the private Support Studio behind the same verified administrator
  // session as the Editorial Control Room and Fan Voices workspace.
  if (/^\/support-studio(?:\.html)?\/?$/i.test(url.pathname)) {
    let authorised = false;
    try {
      authorised = await isSiteAdmin(request, env);
    } catch (error) {
      console.error("WF Pundit Support Studio page access check failed:", error);
    }

    if (!authorised) {
      return new Response("Not Found", {
        status: 404,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, nofollow"
        }
      });
    }

    const studioResponse = await next();
    const studioHeaders = new Headers(studioResponse.headers);
    studioHeaders.set("X-Robots-Tag", "noindex, nofollow");
    studioHeaders.set("Cache-Control", "private, no-store");
    return new Response(studioResponse.body, {
      status: studioResponse.status,
      statusText: studioResponse.statusText,
      headers: studioHeaders
    });
  }


  // Keep the free local AI Video Studio behind the same verified administrator
  // session used by the Editorial Control Room and other private workspaces.
  if (/^\/ai-video-studio(?:\.html)?\/?$/i.test(url.pathname)) {
    let authorised = false;
    try {
      authorised = await isSiteAdmin(request, env);
    } catch (error) {
      console.error("WF Pundit AI Video Studio access check failed:", error);
    }

    if (!authorised) {
      return new Response("Not Found", {
        status: 404,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, nofollow"
        }
      });
    }

    const videoStudioResponse = await next();
    const videoStudioHeaders = new Headers(videoStudioResponse.headers);
    videoStudioHeaders.set("X-Robots-Tag", "noindex, nofollow");
    videoStudioHeaders.set("Cache-Control", "private, no-store");
    return new Response(videoStudioResponse.body, {
      status: videoStudioResponse.status,
      statusText: videoStudioResponse.statusText,
      headers: videoStudioHeaders
    });
  }

  // Keep reader account utilities out of search results. These routes are
  // still reachable by readers, but must not be indexed or cached publicly.
  if (/^\/(?:account|dashboard|settings|reset-password)(?:\.html)?\/?$/i.test(url.pathname)) {
    const utilityResponse = await next();
    const utilityHeaders = new Headers(utilityResponse.headers);
    utilityHeaders.set("X-Robots-Tag", "noindex, nofollow");
    utilityHeaders.set("Cache-Control", "private, no-store");
    return new Response(utilityResponse.body, {
      status: utilityResponse.status,
      statusText: utilityResponse.statusText,
      headers: utilityHeaders
    });
  }

  // Serve indexable author profiles, competition hubs and editorial standards.
  // These pages are rendered server-side so crawlers receive metadata and JSON-LD.
  const seoPageResponse = createSeoPageResponse(url.pathname);
  if (seoPageResponse) {
    return addVisitorAnalyticsScript(seoPageResponse, "public, max-age=0, s-maxage=300");
  }

  // Give scheduled/live broadcast share links rich social previews.
  // Drafts are deliberately excluded from this public lookup.
  const liveShareId = url.searchParams.get("live") || "";
  if ((url.pathname === "/" || url.pathname === "/index.html") &&
      /^\d+$/.test(liveShareId) && Number.isSafeInteger(Number(liveShareId)) &&
      Number(liveShareId) > 0 && env.DB) {
    try {
      const broadcast = await env.DB.prepare(`
        SELECT id, title, intro, image_url, status, scheduled_at
        FROM wf_live_broadcasts
        WHERE id = ? AND status IN ('scheduled','live')
        LIMIT 1
      `).bind(Number(liveShareId)).first();
      if (broadcast) {
        const response = await next();
        if ((response.headers.get("content-type") || "").includes("text/html")) {
          let document = await response.text();
          const escapeHtml = value => String(value || "").replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
          const title = String(broadcast.title || "WF Pundit Live Coverage").trim();
          const description = cleanArticleDescription(
            broadcast.intro || (broadcast.status === "scheduled"
              ? "Upcoming live coverage from WF Pundit. Follow the story as it unfolds."
              : "Follow live women's football news and matchday updates from WF Pundit."),
            200
          );
          const image = String(broadcast.image_url || "").trim();
          const canonical = "https://www.wfpundit.uk/?live=" + encodeURIComponent(broadcast.id);
          const safeTitle = escapeHtml(title + " | WF Pundit");
          const safeDescription = escapeHtml(description);
          const safeImage = escapeHtml(image);
          const tags = `
<title>${safeTitle}</title>
<meta name="description" content="${safeDescription}">
<meta name="robots" content="noindex,follow">
<link rel="canonical" href="${escapeHtml(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="WF Pundit">
<meta property="og:title" content="${safeTitle}">
<meta property="og:description" content="${safeDescription}">
<meta property="og:url" content="${escapeHtml(canonical)}">
<meta property="og:locale" content="en_GB">
${image ? `<meta property="og:image" content="${safeImage}">
<meta property="og:image:secure_url" content="${safeImage}">
<meta property="og:image:alt" content="${escapeHtml(title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${safeImage}">` : `<meta name="twitter:card" content="summary">`}
<meta name="twitter:title" content="${safeTitle}">
<meta name="twitter:description" content="${safeDescription}">
`;
          document = document.replace(/<title>[\s\S]*?<\/title>/i, "");
          document = document.replace(/<link\s+rel=["']canonical["'][^>]*>/ig, "");
          document = document.replace(/<meta\s+(?:property|name)=["'](?:description|robots|og:[^"']+|twitter:[^"']+)["'][^>]*>/ig, "");
          document = document.replace(/<\/head>/i, tags + "\n</head>");
          const headers = new Headers(response.headers);
          headers.delete("content-length");headers.delete("content-encoding");headers.delete("content-md5");headers.delete("content-range");headers.delete("etag");
          headers.set("content-type","text/html; charset=utf-8");
          headers.set("cache-control","public, max-age=0, s-maxage=60");
          return addVisitorAnalyticsScript(new Response(document,{status:response.status,statusText:response.statusText,headers}));
        }
        return response;
      }
    } catch (error) {
      console.error("WF Pundit live broadcast social metadata:", error);
    }
  }

  // Give article pages crawlable, article-specific metadata before the
  // browser or social crawler receives the HTML.
  const requestedSlug = String(url.searchParams.get("slug") || "").trim();
  const requestedId = Number(url.searchParams.get("id"));
  const hasValidSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(requestedSlug) && requestedSlug.length <= 180;
  const hasValidId = /^\d+$/.test(url.searchParams.get("id") || "") &&
    Number.isSafeInteger(requestedId) && requestedId > 0;

  if (/^\/article(?:\.html)?\/?$/i.test(url.pathname) && (hasValidSlug || hasValidId) && env.DB) {
    try {
      let lookupTimer;
      const articleLookup = hasValidSlug
        ? env.DB.prepare(`
            SELECT id, slug, title, kicker, summary, pull_quote, content, source, source_url,
              image_url, gallery_json, video_url, video_type, category, author,
              created_at, updated_at
            FROM articles
            WHERE slug = ? AND status = ?
            LIMIT 1
          `).bind(requestedSlug, "published").first()
        : env.DB.prepare(`
            SELECT id, slug, title, kicker, summary, pull_quote, content, source, source_url,
              image_url, gallery_json, video_url, video_type, category, author,
              created_at, updated_at
            FROM articles
            WHERE id = ? AND status = ?
            LIMIT 1
          `).bind(requestedId, "published").first();
      const article = await Promise.race([
        articleLookup,
        new Promise(resolve => { lookupTimer = setTimeout(() => resolve(null), 1500); })
      ]);
      if (lookupTimer) clearTimeout(lookupTimer);

        if (article) {
          // Consolidate legacy ID-based article links onto the permanent slug URL.
          // This keeps old shared links working while giving search engines one
          // consistent address for the article across links, canonicals and sitemap.
          const canonicalSlug = String(article.slug || "").trim();
          const validCanonicalSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(canonicalSlug) && canonicalSlug.length <= 180;
          if (hasValidId && !requestedSlug && validCanonicalSlug) {
            const canonicalUrl = new URL("/article", "https://www.wfpundit.uk");
            canonicalUrl.searchParams.set("slug", canonicalSlug);
            return Response.redirect(canonicalUrl.toString(), 301);
          }

          const response = await next();
          const contentType = response.headers.get("content-type") || "";

          if (contentType.includes("text/html")) {
            let document = await response.text();
            // Use the final no-extension article route as the canonical URL.
            // Fall back to the stable ID URL only for legacy articles without a valid slug.
            const canonicalSlug = String(article.slug || "").trim();
            const validCanonicalSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(canonicalSlug) && canonicalSlug.length <= 180;
            const canonical = validCanonicalSlug
              ? `https://www.wfpundit.uk/article?slug=${encodeURIComponent(canonicalSlug)}`
              : `https://www.wfpundit.uk/article?id=${encodeURIComponent(article.id)}`;
            const title = String(article.title || "Women's Football News").trim();
            let description = cleanArticleDescription(article.summary || article.content || article.title || "Read the latest women's football news, reports and analysis from WF Pundit.");
            if (description.length > 0 && description.length < 70) {
              description = cleanArticleDescription(
                description + ". Read the match report and latest women's football coverage from WF Pundit.",
                155
              );
            }
            let image = "";
            const imageValue = String(article.image_url || "").trim();
            if (imageValue) {
              try {
                const parsedImage = new URL(imageValue, "https://www.wfpundit.uk");
                if (parsedImage.protocol === "https:") {
                  // Use the site's own public Pages asset URL for uploaded photos.
                  const rawUploadsPrefix = "/wfpundit/wfpundit-website/main/uploads/";
                  if (parsedImage.hostname === "raw.githubusercontent.com" &&
                      parsedImage.pathname.startsWith(rawUploadsPrefix)) {
                    image = "https://www.wfpundit.uk/uploads/" +
                      parsedImage.pathname.slice(rawUploadsPrefix.length);
                  } else {
                    image = parsedImage.href;
                  }
                }
              } catch (error) {}
            }
            const rawPublished = String(article.created_at || "").trim().replace(" ", "T");
            const published = rawPublished
              ? new Date(/(?:Z|[+-]\d{2}:\d{2})$/i.test(rawPublished) ? rawPublished : rawPublished + "Z")
              : null;
            const datePublished = published && !Number.isNaN(published.getTime()) ? published.toISOString() : undefined;
            const rawModified = String(article.updated_at || article.created_at || "").trim().replace(" ", "T");
            const modified = rawModified
              ? new Date(/(?:Z|[+-]\\d{2}:\\d{2})$/i.test(rawModified) ? rawModified : rawModified + "Z")
              : null;
            const dateModified = modified && !Number.isNaN(modified.getTime()) ? modified.toISOString() : datePublished;

            const escapeHtml = value => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
            const safeTitle = escapeHtml(buildArticleSeoTitle(title));
            const safeDescription = escapeHtml(description);
            const safeImage = escapeHtml(image);
            const safeCanonical = escapeHtml(canonical);
            const imagePath = image ? new URL(image).pathname.toLowerCase() : "";
            const imageMimeType = /\.(?:jpe?g)$/.test(imagePath) ? "image/jpeg"
              : imagePath.endsWith(".png") ? "image/png"
              : imagePath.endsWith(".webp") ? "image/webp"
              : imagePath.endsWith(".gif") ? "image/gif"
              : "";

            document = document.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
            document = document.replace(/<meta\s+name=["']description["'][^>]*>/i, `<meta name="description" content="${safeDescription}">`);
            document = document.replace(/<link\s+rel=["']canonical["'][^>]*>/ig, "");

            // Render the article headline and summary in the initial HTML.
            // This gives crawlers a visible H1 without waiting for client JS.
            // The browser script still hydrates these same elements.
            const safeArticleTitle = escapeHtml(title);
            const safeArticleSummary = escapeHtml(description);
            document = document.replace(
              /<div id="articleStatus" class="status-message">Loading article\.\.\.<\/div>/i,
              '<div id="articleStatus" class="status-message" hidden>Loading article...</div>'
            );
            // Keep the complete article hidden until its full content has been hydrated.
            // The browser consumes this server-fetched record directly, avoiding a
            // second article request and preventing a partial headline-only flash.
            document = document.replace(/<h1 id="articleTitle"><\/h1>/i, '<h1 id="articleTitle">' + safeArticleTitle + '</h1>');
            document = document.replace(/<p class="summary" id="articleSummary"><\/p>/i, '<p class="summary" id="articleSummary">' + safeArticleSummary + '</p>');
            const initialArticleJson = JSON.stringify({ article }).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
            document = document.replace(/<\/body>/i, '<script id="wfArticleInitialData" type="application/json">' + initialArticleJson + '</script>\n</body>');

            const structuredData = {
              "@context": "https://schema.org",
              "@type": "NewsArticle",
              "headline": title,
              "description": description,
              "mainEntityOfPage": canonical,
              "url": canonical,
              ...(image ? { "image": [image] } : {}),
              "publisher": { "@type": "Organization", "name": "WF Pundit", "url": "https://www.wfpundit.uk/", "logo": { "@type": "ImageObject", "url": "https://www.wfpundit.uk/assets/wfpundit-logo-transparent.png" } },
              ...(article.author ? {
                "author": {
                  "@type": "Person",
                  "name": String(article.author),
                  ...(getKnownAuthorProfileUrl(article.author) ? { "url": getKnownAuthorProfileUrl(article.author) } : {})
                }
              } : {}),
              ...(datePublished ? { "datePublished": datePublished } : {}),
              ...(dateModified ? { "dateModified": dateModified } : {})
            };
            const jsonLd = JSON.stringify(structuredData).replace(/</g, "\\u003c");

            const seoTags = `
<link rel="canonical" href="${safeCanonical}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="article">
<meta property="og:site_name" content="WF Pundit">
<meta property="og:title" content="${safeTitle}">
<meta property="og:description" content="${safeDescription}">
<meta property="og:url" content="${safeCanonical}">\n<meta property="og:locale" content="en_GB">
${image ? `<meta property="og:image" content="${safeImage}">\n<meta property="og:image:secure_url" content="${safeImage}">\n${imageMimeType ? `<meta property="og:image:type" content="${imageMimeType}">\n` : ""}<meta property="og:image:alt" content="Article photograph: ${escapeHtml(title)}">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:image" content="${safeImage}">\n<meta name="twitter:image:alt" content="Article photograph: ${escapeHtml(title)}">` : `<meta name="twitter:card" content="summary">`}
<meta name="twitter:title" content="${safeTitle}">
<meta name="twitter:description" content="${safeDescription}">
<script type="application/ld+json">${jsonLd}</script>`;

            document = document.replace(/<\/head>/i, seoTags + "\n</head>");
            // The HTML body has changed, so discard validators and encoding/length
            // headers calculated for the original static file. Keeping them can
            // cause social crawlers or browsers to receive an invalid rewritten body.
            const headers = new Headers(response.headers);
            headers.delete("content-length");
            headers.delete("content-encoding");
            headers.delete("content-md5");
            headers.delete("content-range");
            headers.delete("etag");
            headers.set("content-type", "text/html; charset=utf-8");
            headers.set("cache-control", "public, max-age=0, s-maxage=300");
            return addVisitorAnalyticsScript(new Response(document, {
              status: response.status,
              statusText: response.statusText,
              headers
            }), "no-store");
          }

          return response;
        }
      } catch (error) {
        console.error("WF Pundit article SEO middleware:", error);
      }
  }

  // Article URLs must never fall through to the site's general five-minute HTML cache.
  // This also covers invalid slugs and temporary D1 lookup failures/timeouts, where
  // the article-specific SEO branch above cannot run. Keep the normal HTML and
  // SEO metadata intact, but always require a fresh response for article routes.
  if (/^\/article(?:\.html)?\/?$/i.test(url.pathname)) {
    return addVisitorAnalyticsScript(await next(), "no-store");
  }

  return addVisitorAnalyticsScript(await next());
}
