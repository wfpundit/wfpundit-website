import { isSiteAdmin } from "./api/_auth.js";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeHttpsUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function renderArticleInline(value) {
  const source = String(value || "");
  const pattern = /\[([^\]]+)\]\((https:\/\/[^)\s]+)\)|(\[\[(?:color|highlight|background):#[0-9a-fA-F]{6}\]\][\s\S]*?\[\[\/(?:color|highlight|background)\]\]|\*\*[^*]+\*\*|\*[^*]+\*|\+\+[^+]+\+\+|~~[^~]+~~)/g;
  let output = "";
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(source)) !== null) {
    output += escapeHtml(source.slice(lastIndex, match.index));

    if (match[1] !== undefined) {
      const href = safeHttpsUrl(match[2]);
      output += href && match[1].trim()
        ? '<a href="' + escapeHtml(href) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(match[1]) + '</a>'
        : escapeHtml(match[0]);
    } else {
      const token = match[3];
      const colourMatch = token.match(/^\\[\\[(color|highlight|background):(#[0-9a-fA-F]{6})\\]\\]([\\s\\S]*)\\[\\[\\/\\1\\]\\]$/);
      if (colourMatch) {
        const kind = colourMatch[1];
        const colour = colourMatch[2];
        const content = escapeHtml(colourMatch[3]);
        if (kind === "color") {
          output += '<span style="color:' + colour + '">' + content + "</span>";
        } else if (kind === "background") {
          output += '<span style="background-color:' + colour + ';padding:.08em .28em;border-radius:.22em;box-decoration-break:clone;-webkit-box-decoration-break:clone">' + content + "</span>";
        } else {
          output += '<span style="background-image:linear-gradient(transparent 58%,' + colour + ' 58%);padding:0 .08em;box-decoration-break:clone;-webkit-box-decoration-break:clone">' + content + "</span>";
        }
      } else {
        const strong = token.startsWith("**");
        const underline = token.startsWith("++");
        const strike = token.startsWith("~~");
        const tag = strong ? "strong" : underline ? "u" : strike ? "s" : "em";
        const content = token.slice((strong || underline || strike) ? 2 : 1, (strong || underline || strike) ? -2 : -1);
        output += "<" + tag + ">" + escapeHtml(content) + "</" + tag + ">";
      }
    }

    lastIndex = pattern.lastIndex;
  }

  output += escapeHtml(source.slice(lastIndex));
  return output;
}

function renderArticleBody(value) {
  const lines = String(value || "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let paragraph = [];
  let listItems = [];
  let listTag = "";

  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push("<p>" + paragraph.map(renderArticleInline).join("<br>") + "</p>");
    paragraph = [];
  };

  const flushList = () => {
    if (!listItems.length) return;
    blocks.push("<" + listTag + ">" + listItems.map(item => "<li>" + renderArticleInline(item) + "</li>").join("") + "</" + listTag + ">");
    listItems = [];
    listTag = "";
  };

  for (const line of lines) {
    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }

    const h2 = line.match(/^##\s+(.+)$/);
    const h3 = line.match(/^###\s+(.+)$/);
    const quote = line.match(/^>\s?(.+)$/);
    const bullet = line.match(/^\s*[-*]\s+(.+)$/);
    const numbered = line.match(/^\s*\d+\.\s+(.+)$/);

    if (h2 || h3 || quote) {
      flushParagraph();
      flushList();
      const tag = h2 ? "h2" : h3 ? "h3" : "blockquote";
      blocks.push("<" + tag + ">" + renderArticleInline((h2 || h3 || quote)[1].trim()) + "</" + tag + ">");
      continue;
    }

    if (bullet || numbered) {
      flushParagraph();
      const nextTag = bullet ? "ul" : "ol";
      if (listItems.length && listTag !== nextTag) flushList();
      listTag = nextTag;
      listItems.push((bullet || numbered)[1]);
      continue;
    }

    flushList();
    paragraph.push(line);
  }

  flushParagraph();
  flushList();
  return blocks.join("\n");
}

function renderArticleSources(article) {
  const lines = String(article.source || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 4);
  const sources = [];

  for (const line of lines) {
    const separator = line.indexOf(" — ");
    if (separator > 0) {
      const name = line.slice(0, separator).trim();
      const href = safeHttpsUrl(line.slice(separator + 3).trim());
      if (name && href) {
        sources.push('<li><a href="' + escapeHtml(href) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(name) + '</a></li>');
      }
    } else if (lines.length === 1) {
      const href = safeHttpsUrl(article.source_url);
      sources.push("<li>" + (href
        ? '<a href="' + escapeHtml(href) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(line) + '</a>'
        : escapeHtml(line)) + "</li>");
    }
  }

  if (!sources.length) return "";
  return '<strong>' + (sources.length > 1 ? "Sources: " : "Source: ") + '</strong><ul class="article-source-list">' + sources.join("") + "</ul>";
}

function formatArticleDate(value) {
  if (!value) return "";
  const raw = String(value).trim().replace(" ", "T");
  const date = new Date(/(?:Z|[+-]\d{2}:\d{2})$/i.test(raw) ? raw : raw + "Z");
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC"
  }).format(date);
}

function renderServerArticle(document, article) {
  const title = String(article.title || "Women's Football News").trim();
  const summary = String(article.summary || "").trim();
  const kicker = String(article.kicker || "").trim();
  const author = String(article.author || "").trim();
  const image = safeHttpsUrl(article.image_url);
  const pullQuote = String(article.pull_quote || "").trim();

  document = document.replace(
    '<div id="articleStatus" class="status-message">Loading article...</div>',
    '<div id="articleStatus" class="status-message" hidden>Loading article...</div>'
  );
  document = document.replace('<div id="articleContent" hidden>', '<div id="articleContent">');
  document = document.replace(
    '<span class="article-kicker" id="articleKicker" hidden></span>',
    kicker ? '<span class="article-kicker" id="articleKicker">' + escapeHtml(kicker) + '</span>' : '<span class="article-kicker" id="articleKicker" hidden></span>'
  );
  document = document.replace('<h1 id="articleTitle"></h1>', '<h1 id="articleTitle">' + escapeHtml(title) + '</h1>');
  document = document.replace(
    '<p class="summary" id="articleSummary"></p>',
    '<p class="summary" id="articleSummary"' + (summary ? "" : " hidden") + '>' + escapeHtml(summary) + '</p>'
  );
  document = document.replace('<span id="articleAuthor"></span>', '<span id="articleAuthor">' + (author ? "By " + escapeHtml(author) : "") + '</span>');
  document = document.replace('<span id="articleDate"></span>', '<span id="articleDate">' + escapeHtml(formatArticleDate(article.created_at)) + '</span>');
  document = document.replace(
    '<div class="article-source" id="articleSource" hidden></div>',
    '<div class="article-source" id="articleSource"' + (article.source ? "" : " hidden") + '>' + renderArticleSources(article) + '</div>'
  );
  document = document.replace(
    '<img id="articleImage" class="article-image" alt="" hidden>',
    image
      ? '<img id="articleImage" class="article-image" src="' + escapeHtml(image) + '" alt="' + escapeHtml(title) + '" loading="eager" fetchpriority="high">'
      : '<img id="articleImage" class="article-image" alt="" hidden>'
  );
  document = document.replace(
    '<figure class="article-pull-quote" id="articlePullQuote" hidden><blockquote id="articlePullQuoteText"></blockquote></figure>',
    pullQuote
      ? '<figure class="article-pull-quote" id="articlePullQuote"><blockquote id="articlePullQuoteText">' + escapeHtml(pullQuote) + '</blockquote></figure>'
      : '<figure class="article-pull-quote" id="articlePullQuote" hidden><blockquote id="articlePullQuoteText"></blockquote></figure>'
  );
  document = document.replace(
    '<div class="article-content" id="articleBody"></div>',
    '<div class="article-content" id="articleBody">' + renderArticleBody(article.content) + '</div>'
  );
  return document;
}


async function addVisitorAnalyticsScript(response) {
  const contentType = response.headers.get("content-type") || "";
  if (response.status !== 200 || !contentType.includes("text/html")) return response;

  let document = await response.text();
  if (!document.includes('/visitor-analytics.js')) {
    const script = '<script src="/visitor-analytics.js" defer></script>';
    if (/<\/body>/i.test(document)) {
      document = document.replace(/<\/body>/i, script + "</body>");
    } else {
      document += script;
    }
  }

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.delete("content-md5");
  headers.delete("content-range");
  headers.delete("etag");
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "public, max-age=0, s-maxage=300");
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

  // Give article pages crawlable, article-specific metadata before the
  // browser or social crawler receives the HTML.
  if (/^\/article(?:\.html)?\/?$/i.test(url.pathname) && /^\d+$/.test(url.searchParams.get("id") || "")) {
    const articleId = Number(url.searchParams.get("id"));

    if (Number.isSafeInteger(articleId) && articleId > 0 && env.DB) {
      try {
        const article = await env.DB.prepare(`
          SELECT id, title, slug, kicker, summary, pull_quote, content, source, source_url, image_url, gallery_json, video_url, video_type, author, created_at, updated_at, category
          FROM articles
          WHERE id = ? AND status = ?
          LIMIT 1
        `).bind(articleId, "published").first();

        if (article) {
          const response = await next();
          const contentType = response.headers.get("content-type") || "";

          if (contentType.includes("text/html")) {
            let document = await response.text();
            const canonical = `https://www.wfpundit.uk/article?id=${article.id}`;
            const title = String(article.title || "Women's Football News").trim();
            const description = String(article.summary || article.title || "Read the latest women's football news, reports and analysis from WF Pundit.").trim().slice(0, 300);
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

            const escapeHtml = value => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
            const safeTitle = escapeHtml(title + " | WF Pundit");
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

            const structuredData = {
              "@context": "https://schema.org",
              "@type": "NewsArticle",
              "headline": title,
              "description": description,
              "mainEntityOfPage": canonical,
              "url": canonical,
              ...(image ? { "image": [image] } : {}),
              "publisher": { "@type": "Organization", "name": "WF Pundit", "url": "https://www.wfpundit.uk/" },
              ...(article.author ? { "author": { "@type": "Person", "name": String(article.author) } } : {}),
              ...(datePublished ? { "datePublished": datePublished } : {}),
              ...(() => {
                const rawModified = String(article.updated_at || article.created_at || "").trim().replace(" ", "T");
                const modified = rawModified
                  ? new Date(/(?:Z|[+-]\\d{2}:\\d{2})$/i.test(rawModified) ? rawModified : rawModified + "Z")
                  : null;
                return modified && !Number.isNaN(modified.getTime())
                  ? { "dateModified": modified.toISOString() }
                  : {};
              })()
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
            document = renderServerArticle(document, { ...article, image_url: image });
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
            }));
          }

          return response;
        }
      } catch (error) {
        console.error("WF Pundit article SEO middleware:", error);
      }
    }
  }

  return addVisitorAnalyticsScript(await next());
}
