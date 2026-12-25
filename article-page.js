const params = new URLSearchParams(window.location.search);
let articleId = Number(params.get("id")) || 0;
let articleSlug = String(params.get("slug") || "").trim();

const themeToggle = document.getElementById("themeToggle");
const articleStatus = document.getElementById("articleStatus");
const articleContent = document.getElementById("articleContent");
const commentsSection = document.getElementById("commentsSection");
const articleTitle = document.getElementById("articleTitle");
const articleSummary = document.getElementById("articleSummary");
const articleKicker = document.getElementById("articleKicker");
const articlePullQuote = document.getElementById("articlePullQuote");
const articlePullQuoteText = document.getElementById("articlePullQuoteText");
const articleAuthor = document.getElementById("articleAuthor");
const articleDate = document.getElementById("articleDate");
const articleSource = document.getElementById("articleSource");
const articleImage = document.getElementById("articleImage");
const articleBody = document.getElementById("articleBody");
const articleGallery = document.getElementById("articleGallery");
const articleVideo = document.getElementById("articleVideo");
const saveButton = document.getElementById("saveButton");
const shareFacebook = document.getElementById("shareFacebook");
const shareX = document.getElementById("shareX");
const shareWhatsApp = document.getElementById("shareWhatsApp");
const shareTelegram = document.getElementById("shareTelegram");
const shareLinkedIn = document.getElementById("shareLinkedIn");
const shareReddit = document.getElementById("shareReddit");
const sharePinterest = document.getElementById("sharePinterest");
const shareThreads = document.getElementById("shareThreads");
const shareBluesky = document.getElementById("shareBluesky");
const shareTumblr = document.getElementById("shareTumblr");
const shareSnapchat = document.getElementById("shareSnapchat");
const shareEmail = document.getElementById("shareEmail");
const shareMoreApps = document.getElementById("shareMoreApps");
const shareInstagram = document.getElementById("shareInstagram");
const copyArticleLink = document.getElementById("copyArticleLink");
const shareStatus = document.getElementById("shareStatus");
const shareToggle = document.getElementById("shareToggle");
const shareMenu = document.getElementById("shareMenu");
const reactionButtons = document.getElementById("articleReactionButtons");
const reactionStatus = document.getElementById("reactionStatus");
let articleReaction = null;

const commentLoginPrompt = document.getElementById("commentLoginPrompt");
const openCommentLogin = document.getElementById("openCommentLogin");
const commentForm = document.getElementById("commentForm");
const commentInput = document.getElementById("commentInput");
const commentSubmit = document.getElementById("commentSubmit");
const commentList = document.getElementById("commentList");
const loginModal = document.getElementById("loginModal");
const modalLoginLink = document.getElementById("modalLoginLink");
const modalRegisterLink = document.getElementById("modalRegisterLink");
const closeLoginModalButton = document.getElementById("closeLoginModal");

let currentUser = null;

function applyTheme(theme) {
  const light = theme === "light";
  document.body.classList.toggle("light-mode", light);

  if (themeToggle) {
    const icon = document.getElementById("articleThemeIcon");
    const label = document.getElementById("articleThemeLabel");
    if (icon) icon.textContent = light ? "☾" : "☀";
    if (label) label.textContent = light ? "Dark mode" : "Light mode";
    themeToggle.setAttribute("aria-pressed", String(light));
    themeToggle.setAttribute("aria-label", light ? "Switch to dark mode" : "Switch to light mode");
  }

  try {
    localStorage.setItem("wf-theme", theme);
  } catch (error) {}
}

try {
  applyTheme(
    localStorage.getItem("wf-theme") === "light" ? "light" : "dark"
  );
} catch (error) {
  applyTheme("dark");
}

if (themeToggle) {
  themeToggle.addEventListener("click", () => {
    applyTheme(
      document.body.classList.contains("light-mode") ? "dark" : "light"
    );
  });
}

function getReturnUrl() {
  return window.location.pathname +
    window.location.search +
    window.location.hash;
}

function openLoginModal() {
  const returnTo = encodeURIComponent(getReturnUrl());

  modalLoginLink.href =
    "/account.html?mode=login&returnTo=" + returnTo;

  modalRegisterLink.href =
    "/account.html?mode=register&returnTo=" + returnTo;

  loginModal.classList.add("open");
}

function closeLoginModal() {
  loginModal.classList.remove("open");
}

if (openCommentLogin) {
  openCommentLogin.addEventListener("click", async () => {
    await requireCurrentUser();
  });
}

if (closeLoginModalButton) {
  closeLoginModalButton.addEventListener("click", closeLoginModal);
}

if (loginModal) {
  loginModal.addEventListener("click", event => {
    if (event.target === loginModal) {
      closeLoginModal();
    }
  });
}

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeLoginModal();
  }
});

// Display dates and times using each reader's local time zone.
// SQLite timestamps without a timezone are treated as UTC.
function formatDateTime(value) {
  if (!value) return "";

  let normalized = String(value).trim();

  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(normalized)) {
    normalized = normalized.replace(" ", "T") + "Z";
  }

  const date = new Date(normalized);

  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).format(date);
}

async function readJsonResponse(response) {
  let result;

  try {
    result = await response.json();
  } catch (error) {
    throw new Error("The server returned an invalid response.");
  }

  if (!response.ok || !result.success) {
    throw new Error(
      result.error || "Something went wrong. Please try again."
    );
  }

  return result;
}

// Bound API waits so a slow optional service cannot leave the article screen spinning.
async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    return await readJsonResponse(response);
  } finally {
    window.clearTimeout(timeoutId);
  }
}

// Accept only valid HTTPS URLs for article links.
function getSafeHttpsUrl(value) {
  try {
    const parsed = new URL(String(value || "").trim());

    if (parsed.protocol !== "https:") return null;
    if (!parsed.hostname) return null;

    return parsed.href;
  } catch (error) {
    return null;
  }
}

// Normalize copied article text before displaying it.
// This removes unwanted indentation and tabs while preserving paragraph breaks.
function normalizeArticleText(value) {
  return String(value || "")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    .replace(/^[ \u00a0]+/gm, "")
    .replace(/[ \u00a0]+$/gm, "");
}

// Render Markdown-style links safely.
// All ordinary text is inserted as text nodes, never as raw HTML.
function appendSafeArticleInline(target, value) {
  const text = String(value || "");
  const pattern = /\[([^\]]+)\]\((https:\/\/[^)\s]+)\)|(\[\[(?:color|highlight|background):#[0-9a-fA-F]{6}\]\][\s\S]*?\[\[\/(?:color|highlight|background)\]\]|\*\*[^*]+\*\*|\*[^*]+\*|\+\+[^+]+\+\+|~~[^~]+~~)/g;
  let lastIndex = 0, match;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) target.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    if (match[1] !== undefined) {
      const safeUrl = getSafeHttpsUrl(match[2]);
      if (safeUrl && match[1].trim()) {
        const link = document.createElement("a");
        link.href = safeUrl; link.textContent = match[1]; link.target = "_blank"; link.rel = "noopener noreferrer";
        target.appendChild(link);
      } else target.appendChild(document.createTextNode(match[0]));
    } else {
      const token = match[3];
      const colourMatch = token.match(/^\[\[(color|highlight|background):(#[0-9a-fA-F]{6})\]\]([\s\S]*)\[\[\/\1\]\]$/);
      if (colourMatch) {
        const span = document.createElement("span");
        if (colourMatch[1] === "color") { span.style.color = colourMatch[2]; }
        else if (colourMatch[1] === "background") {
          span.style.backgroundColor = colourMatch[2];
          const hex = colourMatch[2].slice(1);
          const r=parseInt(hex.slice(0,2),16),g=parseInt(hex.slice(2,4),16),b=parseInt(hex.slice(4,6),16);
          const luminance=(0.2126*r+0.7152*g+0.0722*b)/255;
          span.style.color=luminance>0.58?"#172033":"#ffffff";
          span.style.padding=".08em .28em";span.style.borderRadius=".22em";
          span.style.boxDecorationBreak="clone";span.style.webkitBoxDecorationBreak="clone";
        } else {
          span.style.backgroundImage = "linear-gradient(transparent 58%," + colourMatch[2] + " 58%)";
          span.style.padding="0 .08em";
          span.style.boxDecorationBreak="clone";span.style.webkitBoxDecorationBreak="clone";
        }
        span.textContent=colourMatch[3];target.appendChild(span);
      } else {
        const strong = token.startsWith("**");
        const italic = !strong && token.startsWith("*");
        const underline = token.startsWith("++");
        const strike = token.startsWith("~~");
        const tag = strong ? "strong" : italic ? "em" : underline ? "u" : strike ? "s" : "span";
        const element = document.createElement(tag);
        element.textContent = token.slice((strong || underline || strike) ? 2 : 1, (strong || underline || strike) ? -2 : -1);
        target.appendChild(element);
      }
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) target.appendChild(document.createTextNode(text.slice(lastIndex)));
}
function prepareZoomablePhoto(img, label) {
  img.tabIndex = 0;
  img.setAttribute("role", "button");
  img.setAttribute("aria-label", "View larger photo: " + String(label || "article photo"));
  img.dataset.photoZoom = "true";
}
// Render author-supplied HTML cards through a strict element/attribute allowlist.
// Scripts, embeds, event handlers and unsafe URLs are discarded.
function appendSafeArticleHtml(target, html) {
  const parsed = new DOMParser().parseFromString("<body>" + String(html || "") + "</body>", "text/html");
  const allowedTags = new Set(["div","section","article","header","footer","h2","h3","h4","h5","p","span","blockquote","strong","b","em","i","u","small","br","hr","ul","ol","li","table","thead","tbody","tfoot","tr","th","td","figure","figcaption","img","a","time","dl","dt","dd"]);
  const allowedAttrs = new Set(["class","title","role","aria-label","aria-hidden","colspan","rowspan","scope","alt","src","href","target","rel","width","height"]);
  const allowedStyles = new Set(["display","position","top","right","bottom","left","inset","z-index","transform","flex-direction","flex-wrap","flex","align-items","align-content","justify-content","gap","row-gap","column-gap","grid-template-columns","grid-template-rows","grid-column","grid-row","width","max-width","min-width","height","max-height","min-height","margin","margin-top","margin-right","margin-bottom","margin-left","padding","padding-top","padding-right","padding-bottom","padding-left","border","border-top","border-right","border-bottom","border-left","border-radius","background","background-color","color","font-size","font-weight","font-style","line-height","text-align","text-transform","letter-spacing","box-shadow","overflow","overflow-x","overflow-y","white-space","vertical-align","object-fit","aspect-ratio"]);
  function copyNode(source, parent) {
    if (source.nodeType === Node.TEXT_NODE) {
      parent.appendChild(document.createTextNode(source.nodeValue || ""));
      return;
    }
    if (source.nodeType !== Node.ELEMENT_NODE) return;
    const tag = source.tagName.toLowerCase();
    if (["script","style","iframe","object","embed","form","input","button","svg","math","link","meta"].includes(tag)) return;
    if (!allowedTags.has(tag)) {
      Array.from(source.childNodes).forEach(child => copyNode(child, parent));
      return;
    }
    const el = document.createElement(tag);
    Array.from(source.attributes).forEach(attr => {
      const name = attr.name.toLowerCase(), value = String(attr.value || "").trim();
      if (name === "style") {
        value.split(";").forEach(rule => {
          const split = rule.indexOf(":");
          if (split < 1) return;
          const property = rule.slice(0, split).trim().toLowerCase();
          const cssValue = rule.slice(split + 1).trim();
          if (!allowedStyles.has(property) || !cssValue || /url\s*\(|expression\s*\(|javascript:|@import|[<>]/i.test(cssValue)) return;
          if (property === "position" && !/^(relative|absolute)$/i.test(cssValue)) return;
          if (["top","right","bottom","left","inset"].includes(property) && !/^(auto|-?\d+(?:\.\d+)?(?:px|%|rem|em|vh|vw)?)(\s+(auto|-?\d+(?:\.\d+)?(?:px|%|rem|em|vh|vw)?)){0,3}$/i.test(cssValue)) return;
          if (property === "z-index" && !/^-?\d{1,3}$/.test(cssValue)) return;
          if (property === "transform" && !/^(none|(?:translate(?:X|Y)?\(\s*-?\d+(?:\.\d+)?(?:px|%|rem|em)?(?:\s*,\s*-?\d+(?:\.\d+)?(?:px|%|rem|em)?)?\s*\)|scale(?:X|Y)?\(\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?)?\s*\)|rotate\(\s*-?\d+(?:\.\d+)?(?:deg|turn)\s*\))+)$/i.test(cssValue)) return;
          if (property === "position" && cssValue.toLowerCase() === "absolute" && !(parent.nodeType === Node.ELEMENT_NODE && parent.style.position === "relative")) return;
          el.style.setProperty(property, cssValue);
        });
      } else if (name === "class") {
        const classes = value.split(/\s+/).filter(token => /^[a-zA-Z0-9_-]{1,64}$/.test(token)).slice(0,12);
        if (classes.length) el.className = classes.join(" ");
      } else if (name.startsWith("aria-") || name.startsWith("data-")) {
        if (/^[a-z][a-z0-9_-]{0,40}$/.test(name) && value.length <= 200) el.setAttribute(name, value);
      } else if (allowedAttrs.has(name) && !/^on/i.test(name)) {
        if (name === "src" || name === "href") {
          const safe = getSafeHttpsUrl(value);
          if (safe) el.setAttribute(name, safe);
        } else if (name === "target") {
          if (value === "_blank") el.setAttribute(name, "_blank");
        } else if (name === "rel") {
          el.setAttribute(name, "noopener noreferrer");
        } else if (["width","height","colspan","rowspan"].includes(name)) {
          if (/^\d{1,4}$/.test(value)) el.setAttribute(name, value);
        } else {
          el.setAttribute(name, value.slice(0,300));
        }
      }
    });
    if (tag === "a" && el.getAttribute("href")) {
      el.setAttribute("target","_blank");
      el.setAttribute("rel","noopener noreferrer");
    }
    if (tag === "img") {
      if (!el.getAttribute("src")) return;
      el.loading = "lazy";
      el.alt = el.getAttribute("alt") || "Article image";
    }
    Array.from(source.childNodes).forEach(child => copyNode(child, el));
    parent.appendChild(el);
  }
  Array.from(parsed.body.childNodes).forEach(node => copyNode(node, target));
}
function renderArticleText(target, value, article) {
  target.replaceChildren();
  const lines = normalizeArticleText(value).split("\n");
  let paragraphLines = [];
  let listElement = null;
  let listType = "";
  let paragraphCount = 0;
  let mediaData = [];
  try { mediaData = Array.isArray(article.gallery_json) ? article.gallery_json : JSON.parse(article.gallery_json || "[]"); } catch { mediaData = []; }
  const galleryItems = (Array.isArray(mediaData) ? mediaData : (Array.isArray(mediaData.items) ? mediaData.items : [])).filter(item => item && typeof item.url === "string" && getSafeHttpsUrl(item.url)).slice(0,12);
  function makeInlinePhoto(item) {
    const figure=document.createElement("figure");figure.className="article-inline-photo";
    const img=document.createElement("img");img.src=getSafeHttpsUrl(item.url);img.alt=String(item.caption||article.title||"Women's football article photo");img.loading="lazy";prepareZoomablePhoto(img,item.caption||article.title);figure.appendChild(img);
    const captionText=String(item.caption||"").trim(),credit=String(item.credit||"").trim(),source=String(item.source||"").trim();
    if(captionText||credit||source){const caption=document.createElement("figcaption");if(captionText){const span=document.createElement("span");span.textContent=captionText;caption.appendChild(span);}if(credit){const span=document.createElement("span");span.className="gallery-photo-credit";span.textContent="Photo: "+credit;caption.appendChild(span);}if(source){const safeSource=getSafeHttpsUrl(source);if(safeSource){const link=document.createElement("a");link.href=safeSource;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Photo source";link.className="gallery-photo-source";caption.appendChild(link);}}figure.appendChild(caption);}
    return figure;
  }
  function appendInlinePhotos(position) {
    galleryItems.filter(item => item.placement==="inline" && Number(item.afterParagraph||1)===position).forEach(item=>target.appendChild(makeInlinePhoto(item)));
  }
  function flushParagraph() {
    if (!paragraphLines.length) return;
    const paragraph = document.createElement("p");
    paragraphLines.forEach((line,index) => {
      if (index) paragraph.appendChild(document.createElement("br"));
      appendSafeArticleInline(paragraph,line);
    });
    target.appendChild(paragraph); paragraphCount++; appendInlinePhotos(paragraphCount); paragraphLines=[];
  }
  function flushList() {
    if (listElement) { target.appendChild(listElement); listElement=null; listType=""; }
  }
  for (let i=0;i<lines.length;i++) {
    const line=lines[i];
    if (!line.trim()) { flushParagraph(); flushList(); continue; }
    const htmlStart=line.match(/^\s*<(div|section|article|header|footer|h2|h3|h4|h5|p|span|blockquote|strong|b|em|i|u|small|ul|ol|li|table|thead|tbody|tfoot|tr|th|td|figure|figcaption|a|time|dl|dt|dd|script|style|iframe|object|embed|form|input|button|svg|math|link|meta)\b/i);
    if (htmlStart) {
      flushParagraph(); flushList();
      const rootTag=htmlStart[1].toLowerCase();
      const tagPattern=new RegExp("<\\/?"+rootTag+"(?=[\\s/>])","gi");
      let depth=0, htmlLines=[];
      for (;i<lines.length;i++) {
        const part=lines[i];htmlLines.push(part);
        const matches=part.match(tagPattern)||[];
        matches.forEach(token=>{if(token.startsWith("</"))depth--;else if(!/\/>$/.test(token))depth++;});
        if(depth<=0)break;
      }
      appendSafeArticleHtml(target,htmlLines.join("\n"));
      continue;
    }
    const h2=line.match(/^##\s+(.+)$/), h3=line.match(/^###\s+(.+)$/), quote=line.match(/^>\s?(.+)$/);
    const bullet=line.match(/^\s*[-*]\s+(.+)$/), numbered=line.match(/^\s*\d+\.\s+(.+)$/);
    if (h2||h3||quote) {
      flushParagraph(); flushList();
      const element=document.createElement(h2?"h2":h3?"h3":"blockquote");
      appendSafeArticleInline(element,(h2||h3||quote)[1].trim());
      target.appendChild(element); continue;
    }
    if (bullet||numbered) {
      flushParagraph();
      const nextType=bullet?"ul":"ol";
      if (listElement && listType!==nextType) flushList();
      if (!listElement) { listElement=document.createElement(nextType); listType=nextType; }
      const item=document.createElement("li");
      appendSafeArticleInline(item,(bullet||numbered)[1]);
      listElement.appendChild(item); continue;
    }
    flushList();
    paragraphLines.push(line);
  }
  flushParagraph(); flushList();
  galleryItems.filter(item=>item.placement==="end" || (item.placement==="inline" && Number(item.afterParagraph||1)>paragraphCount)).forEach(item=>target.appendChild(makeInlinePhoto(item)));
}
function countArticleBodyWords(root) {
  if (!root) return 0;
  const blockTags = new Set([
    "ADDRESS","ARTICLE","BLOCKQUOTE","DD","DIV","DL","DT","FIGCAPTION","FIGURE",
    "H1","H2","H3","H4","H5","LI","OL","P","SECTION","TABLE","TBODY","TD",
    "TFOOT","TH","THEAD","TR","UL"
  ]);
  function collectText(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    if (node.tagName === "BR" || node.tagName === "HR") return " ";
    const children = Array.from(node.childNodes).map(collectText).join("");
    return blockTags.has(node.tagName) ? " " + children + " " : children;
  }
  const text = collectText(root).trim();
  return text ? text.split(/\s+/).filter(Boolean).length : 0;
}

document.addEventListener("click", (event) => {
  const trigger = event.target instanceof Element
    ? event.target.closest("[data-wfp-open-support]")
    : null;
  if (!trigger) return;

  event.preventDefault();
  const floatingSupportButton = document.getElementById("wfpMyHapprFloatingButton");
  if (floatingSupportButton) {
    floatingSupportButton.click();
  } else {
    window.location.href = "/support#support-checkout";
  }
});

function createArticleSupportCallout() {
  const aside = document.createElement("aside");
  aside.className = "article-support-callout article-support-callout--mid";
  aside.setAttribute("aria-label", "Support WF Pundit");

  const kicker = document.createElement("p");
  kicker.className = "article-support-callout-kicker";
  kicker.textContent = "Back the beautiful game";

  const title = document.createElement("p");
  title.className = "article-support-callout-title";
  const strong = document.createElement("strong");
  strong.textContent = "Enjoying our coverage?";
  title.appendChild(strong);

  const copy = document.createElement("p");
  copy.className = "article-support-callout-copy";
  copy.textContent = "Your $5 tip or more helps us keep women’s-football news, match reports and live updates free, grow our coverage, and give players and clubs greater visibility worldwide.";

  const link = document.createElement("button");
  link.type = "button";
  link.className = "article-support-callout-link";
  link.setAttribute("data-wfp-open-support", "");

  const money = document.createElement("span");
  money.className = "article-support-money";
  money.setAttribute("aria-hidden", "true");
  money.textContent = "$";

  const label = document.createElement("span");
  label.textContent = "Support WF Pundit";
  link.append(money, label);

  aside.append(kicker, title, copy, link);
  return aside;
}

function addMidArticleSupportCallout(body) {
  if (!body || body.querySelector(".article-support-callout--mid")) return;

  const wordCount = countArticleBodyWords(body);
  if (wordCount < 600) return;

  const paragraphs = Array.from(body.querySelectorAll("p")).filter(paragraph => paragraph.textContent.trim());
  const firstH2 = body.querySelector("h2");
  const paragraphsBeforeHeading = firstH2
    ? paragraphs.filter(paragraph =>
        Boolean(paragraph.compareDocumentPosition(firstH2) & Node.DOCUMENT_POSITION_FOLLOWING)
      )
    : paragraphs;

  let anchor = null;
  if (paragraphsBeforeHeading.length >= 4) {
    anchor = paragraphsBeforeHeading[3];
  } else if (firstH2 && paragraphsBeforeHeading.length > 0) {
    firstH2.before(createArticleSupportCallout());
    return;
  } else if (paragraphs.length >= 3) {
    anchor = paragraphs[Math.min(4, paragraphs.length) - 1];
  } else {
    return;
  }

  let insertAfter = anchor;
  while (
    insertAfter.nextElementSibling &&
    insertAfter.nextElementSibling.matches(".article-inline-photo")
  ) {
    insertAfter = insertAfter.nextElementSibling;
  }
  insertAfter.after(createArticleSupportCallout());
}

// Parse the single source field into a maximum of four source entries.
// Expected format per line: Source name — HTTPS URL
// Older articles using source + source_url remain supported.
function getArticleSources(article) {
  const rawSource = String(article.source || "").trim();
  const legacyUrl = String(article.source_url || "").trim();

  if (!rawSource) return [];

  const lines = rawSource
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .slice(0, 4);

  const sources = [];

  lines.forEach(line => {
    const separatorIndex = line.indexOf(" — ");

    if (separatorIndex !== -1) {
      const name = line.slice(0, separatorIndex).trim();
      const urlText = line.slice(separatorIndex + 3).trim();

      if (!name || !urlText) return;

      const safeUrl = getSafeHttpsUrl(urlText);

      if (!safeUrl) return;

      sources.push({ name, url: safeUrl });
      return;
    }

    if (lines.length === 1 && legacyUrl) {
      const safeUrl = getSafeHttpsUrl(legacyUrl);

      sources.push({
        name: line,
        url: safeUrl
      });
      return;
    }

    sources.push({
      name: line,
      url: null
    });
  });

  return sources.slice(0, 4);
}

// Display one to four sources safely as clickable links.
function renderArticleSource(article) {
  articleSource.replaceChildren();
  articleSource.hidden = true;

  const sources = getArticleSources(article);

  if (!sources.length) return;

  const label = document.createElement("strong");
  label.textContent = sources.length > 1 ? "Sources: " : "Source: ";
  articleSource.appendChild(label);

  const list = document.createElement("ul");
  list.className = "article-source-list";

  sources.forEach(source => {
    const item = document.createElement("li");

    if (source.url) {
      const link = document.createElement("a");
      link.href = source.url;
      link.textContent = source.name;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      item.appendChild(link);
    } else {
      item.textContent = source.name;
    }

    list.appendChild(item);
  });

  articleSource.appendChild(list);
  articleSource.hidden = false;
}

function updateArticleAuthNavigation(){
  const loginLink=document.getElementById("articleAuthLink");
  const logoutButton=document.getElementById("articleAuthLogout");
  const signedInMark=document.getElementById("articleSignedIn");
  const authStack=document.getElementById("articleAuthStack");
  const authGreeting=document.getElementById("articleAuthGreeting");
  const signInUrl="/account.html?mode=login&returnTo="+encodeURIComponent(getReturnUrl());
  if(loginLink){
    loginLink.href=signInUrl;
    loginLink.hidden=Boolean(currentUser);
    loginLink.style.visibility="visible";
  }
  if(logoutButton)logoutButton.hidden=!currentUser;
  if(authStack){authStack.hidden=false;authStack.style.visibility="visible";}
  if(signedInMark){
    if(currentUser){
      signedInMark.removeAttribute("href");
      signedInMark.setAttribute("aria-label","Signed in");
      signedInMark.replaceChildren();
      const check=document.createElement("span");
      check.setAttribute("aria-hidden","true");
      check.textContent="✓";
      signedInMark.append(check,document.createTextNode(" SIGNED IN"));
    }else{
      signedInMark.href=signInUrl;
      signedInMark.setAttribute("aria-label","Sign in");
      signedInMark.replaceChildren();
      const signInMark=document.createElement("span");
      signInMark.className="article-sign-in-alert";
      signInMark.setAttribute("aria-hidden","true");
      signInMark.textContent="!";
      signedInMark.append(signInMark,document.createTextNode(" SIGN IN"));
    }
  }
  if(authGreeting)authGreeting.hidden=!currentUser;
  if(authGreeting&&currentUser){
    const fullName=String(currentUser.displayName||currentUser.display_name||currentUser.firstName||currentUser.first_name||currentUser.name||currentUser.fullName||currentUser.full_name||"").trim();
    const emailName=String(currentUser.email||"").split("@")[0].trim();
    const firstName=(fullName||emailName||"there").split(/[\s._-]+/)[0];
    const displayName=firstName.length>5?firstName.slice(0,5)+"..":firstName;
    authGreeting.replaceChildren();
    authGreeting.append("Hello "+displayName);
    const wave=document.createElement("span");
    wave.className="article-wave";
    wave.setAttribute("aria-hidden","true");
    wave.textContent=" 👋";
    authGreeting.appendChild(wave);
  }
}

const articleAuthLogout=document.getElementById("articleAuthLogout");
if(articleAuthLogout){
  articleAuthLogout.addEventListener("click",async()=>{
    articleAuthLogout.disabled=true;
    articleAuthLogout.textContent="Logging out…";
    try{
      const response=await fetch("/api/logout",{method:"POST",credentials:"same-origin"});
      const result=await response.json();
      if(!response.ok||!result.success)throw new Error(result.error||"Unable to log out.");
      currentUser=null;
      updateArticleAuthNavigation();
      if(commentLoginPrompt)commentLoginPrompt.hidden=false;
      if(commentForm)commentForm.hidden=true;
      if(saveButton)saveButton.hidden=true;
      isArticleSaved=false;
      if(saveButton){saveButton.textContent="☆ SAVE ARTICLE";saveButton.setAttribute("aria-pressed","false");}
      const links=document.getElementById("articleSiteLinks");
      const menu=document.getElementById("articleMenuButton");
      if(links)links.classList.remove("open");
      if(menu){menu.setAttribute("aria-expanded","false");menu.setAttribute("aria-label","Open navigation menu");menu.textContent="☰";}
    }catch(error){
      alert(error.message||"Unable to log out. Please try again.");
    }finally{
      articleAuthLogout.disabled=false;
      articleAuthLogout.textContent="Log out";
    }
  });
}

async function checkLogin() {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 5000);
      let response;
      try {
        response = await fetch("/api/me", {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal
        });
      } finally {
        window.clearTimeout(timeoutId);
      }

      // An explicit unauthenticated response is a confirmed signed-out state.
      let result = {};
      try {
        result = await response.json();
      } catch (error) {
        if (response.status !== 401 && response.status !== 403) throw error;
      }
      const signedOut = response.status === 401 || response.status === 403 ||
        result.loggedIn === false || result.authenticated === false;

      if (signedOut) {
        currentUser = null;
      } else if (response.ok && result.success !== false &&
                 (result.loggedIn === true || result.authenticated === true) && result.user) {
        currentUser = result.user;
      } else {
        throw new Error("Unable to confirm the account session.");
      }

      updateArticleAuthNavigation();
      if (currentUser) {
        if (commentLoginPrompt) commentLoginPrompt.hidden = true;
        if (commentForm) commentForm.hidden = false;
        if (saveButton) saveButton.hidden = false;
      } else {
        if (commentLoginPrompt) commentLoginPrompt.hidden = false;
        if (commentForm) commentForm.hidden = true;
        if (saveButton) saveButton.hidden = true;
      }
      return;
    } catch (error) {
      lastError = error;
      if (attempt === 0) await new Promise(resolve => window.setTimeout(resolve, 350));
    }
  }

  // If the session endpoint is unavailable, show a neutral account link
  // instead of leaving an unexplained blank space or claiming a false state.
  currentUser = null;
  const authLink = document.getElementById("articleAuthLink");
  const authStack = document.getElementById("articleAuthStack");
  const signedInMark = document.getElementById("articleSignedIn");
  const authLogout = document.getElementById("articleAuthLogout");
  if (authLink) {
    authLink.href = "/account.html?returnTo=" + encodeURIComponent(getReturnUrl());
    authLink.textContent = "Account";
    authLink.style.visibility = "visible";
  }
  if (authStack) {
    authStack.hidden = false;
    authStack.style.visibility = "visible";
  }
  if (signedInMark) {
    signedInMark.href = "/account.html?returnTo=" + encodeURIComponent(getReturnUrl());
    signedInMark.setAttribute("aria-label", "Account status unavailable. Open account");
    signedInMark.replaceChildren(document.createTextNode("ACCOUNT"));
  }
  if (authLogout) authLogout.hidden = true;
  if (commentLoginPrompt) commentLoginPrompt.hidden = true;
  if (commentForm) commentForm.hidden = true;
  if (saveButton) saveButton.hidden = true;
}

// Resolve the session only when a reader uses an account-only feature.
// Reuse one lookup if several controls are tapped close together.
let accountLookupPromise = null;
async function requireCurrentUser() {
  if (currentUser) return true;
  if (!accountLookupPromise) {
    accountLookupPromise = checkLogin().finally(() => { accountLookupPromise = null; });
  }
  await accountLookupPromise;
  if (currentUser) {
    if (!articleContent.hidden) await loadSavedArticleState();
    return true;
  }
  openLoginModal();
  return false;
}

async function loadComments() {
  commentList.replaceChildren();

  try {
    const response = await fetch(
      "/api/comments?articleId=" + encodeURIComponent(articleId),
      { credentials: "same-origin" }
    );
    const result = await readJsonResponse(response);
    const comments = result.comments || [];

    if (!comments.length) {
      const empty = document.createElement("div");
      empty.className = "status-message";
      empty.textContent = "No comments yet. Be the first to comment.";
      commentList.appendChild(empty);
      return;
    }

    const byId = new Map();
    const roots = [];

    comments.forEach(item => {
      item.replies = [];
      byId.set(String(item.id), item);
    });

    comments.forEach(item => {
      const parent = item.parent_comment_id
        ? byId.get(String(item.parent_comment_id))
        : null;
      if (parent) parent.replies.push(item);
      else roots.push(item);
    });

    function makeButton(label, className, onClick) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = className;
      button.textContent = label;
      button.addEventListener("click", onClick);
      return button;
    }

    function renderComment(item, isReply) {
      const card = document.createElement("article");
      card.className = isReply ? "reply-item" : "comment-item";

      const meta = document.createElement("div");
      meta.className = "comment-meta";

      const name = document.createElement("strong");
      name.className = "comment-name";
      name.textContent = item.display_name || "Reader";

      const date = document.createElement("span");
      date.className = "comment-date";
      date.textContent = formatDateTime(item.created_at);
      if (item.edited_at) {
        date.textContent += " · Edited " + formatDateTime(item.edited_at);
      }

      const content = document.createElement("p");
      content.className = "comment-text";
      content.textContent = normalizeArticleText(item.comment || "");
      meta.append(name, date);
      card.append(meta, content);

      if (item.is_own) {
        const editButton = makeButton("EDIT COMMENT", "comment-edit-button", () => {
          editButton.hidden = true;
          content.hidden = true;

          const form = document.createElement("form");
          form.className = "comment-edit-form";

          const textarea = document.createElement("textarea");
          textarea.className = "comment-edit-textarea";
          textarea.maxLength = 2000;
          textarea.required = true;
          textarea.value = item.comment || "";

          const actions = document.createElement("div");
          actions.className = "comment-edit-actions";

          const save = document.createElement("button");
          save.type = "submit";
          save.className = "action-button primary";
          save.textContent = "SAVE CHANGES";

          const cancel = makeButton("CANCEL", "action-button", () => {
            form.remove();
            content.hidden = false;
            editButton.hidden = false;
          });

          const status = document.createElement("div");
          status.className = "comment-edit-status";
          actions.append(save, cancel);
          form.append(textarea, actions, status);
          card.appendChild(form);

          form.addEventListener("submit", async event => {
            event.preventDefault();
            const updated = textarea.value.trim();

            if (!updated) {
              status.textContent = "Please write a comment.";
              textarea.focus();
              return;
            }

            save.disabled = true;
            cancel.disabled = true;
            save.textContent = "SAVING...";

            try {
              const res = await fetch("/api/comments", {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "edit",
                  commentId: item.id,
                  comment: updated
                })
              });
              await readJsonResponse(res);
              await loadComments();
    await loadArticleReactions();
            } catch (error) {
              status.textContent = error.message || "Unable to update your comment.";
              save.disabled = false;
              cancel.disabled = false;
              save.textContent = "SAVE CHANGES";
            }
          });
        });

        const deleteButton = makeButton("DELETE COMMENT", "comment-edit-button", async () => {
          if (!window.confirm("Are you sure you want to delete this comment?")) return;

          deleteButton.disabled = true;
          deleteButton.textContent = "DELETING...";

          try {
            const res = await fetch("/api/comments", {
              method: "POST",
              credentials: "same-origin",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "delete", commentId: item.id })
            });
            await readJsonResponse(res);
            await loadComments();
          } catch (error) {
            deleteButton.disabled = false;
            deleteButton.textContent = "DELETE COMMENT";
            alert(error.message || "Unable to delete your comment.");
          }
        });

        deleteButton.style.color = "#e05252";
        deleteButton.style.borderColor = "#a44";
        card.append(editButton, deleteButton);
      }

      const tools = document.createElement("div");
      tools.className = "comment-tools";

      const counts = item.reaction_counts || {};
      const reactions = [
        ["like", "👍 Like"],
        ["love", "❤️ Love"],
        ["laugh", "😂 Laugh"],
        ["support", "🙌 Support"]
      ];

      reactions.forEach(([key, label]) => {
        const active = item.my_reaction === key;
        const button = makeButton(
          label + " " + Number(counts[key] || 0),
          "reaction-button" + (active ? " active" : ""),
          async () => {
            if (!(await requireCurrentUser())) return;

            button.disabled = true;
            try {
              const res = await fetch("/api/comments", {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "react",
                  commentId: item.id,
                  reaction: active ? "remove" : key
                })
              });
              await readJsonResponse(res);
              await loadComments();
            } catch (error) {
              alert(error.message || "Unable to save your reaction.");
              button.disabled = false;
            }
          }
        );

        if (active) button.setAttribute("aria-pressed", "true");
        tools.appendChild(button);
      });

      if (!isReply) {
        const replyButton = makeButton("↩ REPLY", "reply-toggle", async () => {
          if (!(await requireCurrentUser())) return;

          const existing = card.querySelector(".reply-form");
          if (existing) {
            existing.remove();
            return;
          }

          const form = document.createElement("form");
          form.className = "reply-form";

          const textarea = document.createElement("textarea");
          textarea.maxLength = 2000;
          textarea.required = true;
          textarea.placeholder = "Write a reply...";

          const actions = document.createElement("div");
          actions.className = "reply-form-actions";

          const send = document.createElement("button");
          send.type = "submit";
          send.className = "action-button primary";
          send.textContent = "POST REPLY";

          const cancel = makeButton("CANCEL", "action-button", () => form.remove());
          const status = document.createElement("div");
          status.className = "reply-status";

          actions.append(send, cancel);
          form.append(textarea, actions, status);
          card.appendChild(form);

          form.addEventListener("submit", async event => {
            event.preventDefault();
            const reply = textarea.value.trim();

            if (!reply) {
              textarea.focus();
              return;
            }

            send.disabled = true;
            cancel.disabled = true;
            send.textContent = "POSTING...";

            try {
              const res = await fetch("/api/comments", {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "reply",
                  articleId,
                  parentCommentId: item.id,
                  comment: reply
                })
              });
              await readJsonResponse(res);
              await loadComments();
            } catch (error) {
              status.textContent = error.message || "Unable to post your reply.";
              send.disabled = false;
              cancel.disabled = false;
              send.textContent = "POST REPLY";
            }
          });
        });

        tools.appendChild(replyButton);
      }

      card.appendChild(tools);

      if (item.replies && item.replies.length) {
        const replies = document.createElement("div");
        replies.className = "comment-replies";
        item.replies.forEach(reply => {
          replies.appendChild(renderComment(reply, true));
        });
        card.appendChild(replies);
      }

      return card;
    }

    roots.forEach(item => {
      commentList.appendChild(renderComment(item, false));
    });

  } catch (error) {
    const message = document.createElement("div");
    message.className = "status-message error-message";
    message.textContent = error.message || "Comments could not be loaded.";
    commentList.appendChild(message);
  }
}

function getArticleShareUrl() {
  return articleSlug
    ? "https://www.wfpundit.uk/article?slug=" + encodeURIComponent(articleSlug)
    : "https://www.wfpundit.uk/article?id=" + encodeURIComponent(articleId);
}

function cleanArticleExcerptText(value) {
  return String(value || "")
    .replace(/\r\n?/g, "\n")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/^\s{0,3}#{1,3}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*(?:[-*]|\d+\.)\s+/gm, "")
    .replace(/[*_~`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function truncateArticleExcerpt(value, maxLength = 155) {
  const clean = cleanArticleExcerptText(value);
  if (clean.length <= maxLength) return clean;
  let clipped = clean.slice(0, maxLength - 1);
  const lastSpace = clipped.lastIndexOf(" ");
  if (lastSpace > Math.floor(maxLength * 0.65)) clipped = clipped.slice(0, lastSpace);
  return clipped.trimEnd() + "…";
}
function getArticleExcerpt(article) {
  const supplied = String(article && article.summary || "").trim();
  return supplied || truncateArticleExcerpt(article && (article.content || article.body) || "");
}
function getArticleSeoDescription(article) {
  const supplied = String(article && article.summary || "").trim();
  const source = supplied || article && (article.content || article.body) || "Read this women's football story on WF Pundit.";
  return truncateArticleExcerpt(source, 155);
}

function getKnownAuthorProfileUrl(authorName) {
  const profiles = {
    "laura vance": "https://www.wfpundit.uk/authors/laura-vance",
    "oscar halstead": "https://www.wfpundit.uk/authors/oscar-halstead"
  };
  return profiles[String(authorName || "").trim().toLowerCase()] || "";
}

function setArticleStructuredData(article, description) {
  const canonicalUrl = getArticleShareUrl();
  const title = String(article.title || "Women's football news").trim();
  const authorName = String(article.author || "").trim();
  const publishedDate = article.created_at ? new Date(article.created_at) : null;
  const validPublishedDate = publishedDate && !Number.isNaN(publishedDate.getTime())
    ? publishedDate.toISOString()
    : "";

  let galleryData = [];
  try {
    galleryData = Array.isArray(article.gallery_json)
      ? article.gallery_json
      : JSON.parse(article.gallery_json || "[]");
  } catch {
    galleryData = [];
  }
  const galleryItems = Array.isArray(galleryData)
    ? galleryData
    : Array.isArray(galleryData.items) ? galleryData.items : [];
  const imageUrls = [article.image_url, ...galleryItems.map(item => item && item.url)]
    .map(value => {
      try {
        const rawValue = String(value || "").trim();
        if (!rawValue) return "";
        const url = new URL(rawValue, window.location.origin);
        return url.protocol === "https:" ? url.href : "";
      } catch {
        return "";
      }
    })
    .filter((url, index, all) => url && all.indexOf(url) === index)
    .slice(0, 13);

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    "mainEntityOfPage": {
      "@type": "WebPage",
      "@id": canonicalUrl
    },
    "headline": title,
    "description": description,
    "publisher": {
      "@type": "Organization",
      "name": "WF Pundit",
      "url": "https://www.wfpundit.uk/"
    },
    "author": authorName
      ? {
          "@type": "Person",
          "name": authorName,
          ...(getKnownAuthorProfileUrl(authorName) ? { "url": getKnownAuthorProfileUrl(authorName) } : {})
        }
      : { "@type": "Organization", "name": "WF Pundit" },
    "inLanguage": "en-GB",
    "isAccessibleForFree": true
  };

  if (validPublishedDate) structuredData.datePublished = validPublishedDate;
  if (imageUrls.length) structuredData.image = imageUrls;
  const section = String(article.category || article.kicker || "").trim();
  if (section) structuredData.articleSection = section;

  let script = document.getElementById("wfPunditArticleStructuredData");
  if (!script) {
    // The Pages middleware already injects server-rendered NewsArticle JSON-LD
    // for crawlers. Reuse that node instead of creating duplicate schema.
    script = document.querySelector('script[type="application/ld+json"]');
    if (script) {
      script.id = "wfPunditArticleStructuredData";
    } else {
      script = document.createElement("script");
      script.id = "wfPunditArticleStructuredData";
      script.type = "application/ld+json";
      document.head.appendChild(script);
    }
  }
  script.textContent = JSON.stringify(structuredData).replace(/</g, "\\u003c");

  function setMeta(attribute, key, value) {
    let tag = document.querySelector('meta[' + attribute + '="' + key + '"]');
    if (!tag) {
      tag = document.createElement("meta");
      tag.setAttribute(attribute, key);
      document.head.appendChild(tag);
    }
    tag.content = value;
  }

  setMeta("property", "og:type", "article");
  setMeta("property", "og:site_name", "WF Pundit");
  setMeta("property", "og:title", title);
  setMeta("property", "og:description", description);
  setMeta("property", "og:url", canonicalUrl);
  setMeta("name", "twitter:card", imageUrls.length ? "summary_large_image" : "summary");
  setMeta("name", "twitter:title", title);
  setMeta("name", "twitter:description", description);
  if (imageUrls.length) {
    setMeta("property", "og:image", imageUrls[0]);
    setMeta("name", "twitter:image", imageUrls[0]);
  }
}

function setArticleShareLinks(article) {
  const url = getArticleShareUrl();
  const title = String(article.title || "Women's football news").trim();
  const summary = getArticleExcerpt(article) || "Read this story on WF Pundit.";
  const shareText = title + " — " + summary;
  const encodedUrl = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(title);
  const encodedText = encodeURIComponent(shareText);
  const imageValue = String(article.image_url || "").trim();
  let imageUrl = "";
  try {
    if (imageValue) {
      const parsedImage = new URL(imageValue, window.location.origin);
      const rawPrefix = "/wfpundit/wfpundit-website/main/uploads/";
      imageUrl = parsedImage.hostname === "raw.githubusercontent.com" &&
        parsedImage.pathname.startsWith(rawPrefix)
        ? "https://www.wfpundit.uk/uploads/" + parsedImage.pathname.slice(rawPrefix.length)
        : parsedImage.href;
    }
  } catch (error) {}

  shareFacebook.href = "https://www.facebook.com/sharer/sharer.php?u=" + encodedUrl;
  shareX.href = "https://twitter.com/intent/tweet?text=" + encodedTitle + "&url=" + encodedUrl;
  shareWhatsApp.href = "https://api.whatsapp.com/send?text=" + encodedText + "%20" + encodedUrl;
  shareTelegram.href = "https://t.me/share/url?url=" + encodedUrl + "&text=" + encodedText;
  shareLinkedIn.href = "https://www.linkedin.com/sharing/share-offsite/?url=" + encodedUrl;
  shareReddit.href = "https://www.reddit.com/submit?url=" + encodedUrl + "&title=" + encodedTitle;
  sharePinterest.href = "https://www.pinterest.com/pin/create/button/?url=" + encodedUrl +
    (imageUrl ? "&media=" + encodeURIComponent(imageUrl) : "") +
    "&description=" + encodedText;
  shareThreads.href = "https://www.threads.net/intent/post?text=" + encodedText + "%20" + encodedUrl;
  shareBluesky.href = "https://bsky.app/intent/compose?text=" + encodedText + "%20" + encodedUrl;
  shareTumblr.href = "https://www.tumblr.com/widgets/share/tool?canonicalUrl=" + encodedUrl + "&title=" + encodedTitle + "&caption=" + encodedText;
  shareSnapchat.href = "https://www.snapchat.com/scan?attachmentUrl=" + encodedUrl;
  shareEmail.href = "mailto:?subject=" + encodedTitle + "&body=" + encodedText + "%0A%0A" + encodedUrl;
}

function setShareMenu(open) {
  if (!shareToggle || !shareMenu) return;
  shareToggle.setAttribute("aria-expanded", open ? "true" : "false");
  shareMenu.hidden = !open;
}
if (shareToggle) {
  shareToggle.addEventListener("click", () => {
    setShareMenu(shareToggle.getAttribute("aria-expanded") !== "true");
  });
  document.addEventListener("click", event => {
    if (!event.target.closest(".share-area")) setShareMenu(false);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") setShareMenu(false);
  });
}

async function loadArticleReactions() {
  if (!reactionButtons) return;
  try {
    const response = await fetch("/api/reactions?articleId=" + encodeURIComponent(articleId), {
      credentials: "same-origin"
    });
    const result = await readJsonResponse(response);
    articleReaction = result.my_reaction || null;
    ["like","love","wow","laugh","support"].forEach(key => {
      const count = document.getElementById("reactionCount" + key.charAt(0).toUpperCase() + key.slice(1));
      const button = reactionButtons.querySelector('[data-reaction="' + key + '"]');
      if (count) count.textContent = Number((result.counts || {})[key] || 0);
      if (button) button.setAttribute("aria-pressed", articleReaction === key ? "true" : "false");
    });
  } catch (error) {
    if (reactionStatus) reactionStatus.textContent = "Reactions are temporarily unavailable.";
  }
}

if (reactionButtons) {
  reactionButtons.addEventListener("click", async event => {
    const button = event.target.closest("[data-reaction]");
    if (!button) return;
    if (!(await requireCurrentUser())) return;
    const selected = button.dataset.reaction;
    const nextReaction = articleReaction === selected ? "remove" : selected;
    button.disabled = true;
    if (reactionStatus) reactionStatus.textContent = "Saving your reaction…";
    try {
      const response = await fetch("/api/reactions", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ articleId, reaction: nextReaction })
      });
      await readJsonResponse(response);
      await loadArticleReactions();
      if (reactionStatus) reactionStatus.textContent = nextReaction === "remove" ? "Your reaction was removed." : "Thanks for reacting to this story.";
    } catch (error) {
      if (reactionStatus) reactionStatus.textContent = error.message || "Unable to save your reaction.";
    } finally {
      button.disabled = false;
    }
  });
}

async function copyArticleShareLink() {
  const url = getArticleShareUrl();
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(url);
    } else {
      const field = document.createElement("textarea");
      field.value = url;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      const copied = document.execCommand("copy");
      field.remove();
      if (!copied) throw new Error("Copy unavailable");
    }
    shareStatus.textContent = "Article link copied. You can paste it anywhere.";
  } catch (error) {
    shareStatus.textContent = "Copy wasn't available. Please copy the article address from your browser.";
  }
}

if (copyArticleLink) {
  copyArticleLink.addEventListener("click", copyArticleShareLink);
}

async function openDeviceShareSheet() {
  const url = getArticleShareUrl();
  const title = document.getElementById("articleTitle").textContent || "WF Pundit";
  const text = title + " — Read on WF Pundit";
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      shareStatus.textContent = "Your device share sheet has opened. Choose any compatible app available on your device.";
    } catch (error) {
      if (error && error.name !== "AbortError") {
        shareStatus.textContent = "The share sheet could not be opened. Use one of the platform buttons or copy the link.";
      }
    }
  } else {
    await copyArticleShareLink();
    shareStatus.textContent = "Your browser does not support the share sheet. The article link has been copied.";
  }
}

if (shareMoreApps) shareMoreApps.addEventListener("click", openDeviceShareSheet);


function renderArticleMedia(article){
 articleGallery.replaceChildren();articleGallery.hidden=true;let mediaData=[];
 try{mediaData=Array.isArray(article.gallery_json)?article.gallery_json:JSON.parse(article.gallery_json||"[]");}catch{mediaData=[];}
 const gallery=Array.isArray(mediaData)?mediaData:(Array.isArray(mediaData.items)?mediaData.items:[]);
 const featured=Array.isArray(mediaData)?{}:(mediaData.featured||{});
 const creditLine=document.getElementById("articleImageCredit");
 if(creditLine){
  creditLine.replaceChildren();
  const credit=String(featured.credit||"").trim(),source=String(featured.source||"").trim();
  if(credit)creditLine.appendChild(document.createTextNode("Photo: "+credit));
  if(source){
   if(credit)creditLine.appendChild(document.createTextNode(" · "));
   const safeSource=getSafeHttpsUrl(source);
   if(safeSource){const link=document.createElement("a");link.href=safeSource;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Photo source";creditLine.appendChild(link);}
  }
  creditLine.hidden=!creditLine.textContent.trim();
 }
 gallery.filter(item=>item&&typeof item.url==="string"&&getSafeHttpsUrl(item.url)&&!["inline","end"].includes(item.placement)).slice(0,12).forEach(item=>{
  const figure=document.createElement("figure"),img=document.createElement("img");
  img.src=getSafeHttpsUrl(item.url);img.alt=String(item.caption||article.title||"Women's football gallery photo");img.loading="lazy";prepareZoomablePhoto(img,item.caption||article.title);
  figure.appendChild(img);
  const captionText=String(item.caption||"").trim(),credit=String(item.credit||"").trim(),source=String(item.source||"").trim();
  if(captionText||credit||source){
   const caption=document.createElement("figcaption");
   if(captionText){const span=document.createElement("span");span.textContent=captionText;caption.appendChild(span);}
   if(credit){const span=document.createElement("span");span.className="gallery-photo-credit";span.textContent="Photo: "+credit;caption.appendChild(span);}
   if(source){const safeSource=getSafeHttpsUrl(source);if(safeSource){const link=document.createElement("a");link.href=safeSource;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Photo source";link.className="gallery-photo-source";caption.appendChild(link);}}
   figure.appendChild(caption);
  }
  articleGallery.appendChild(figure);
 });
 articleGallery.hidden=!articleGallery.childElementCount;
 const raw=String(article.video_url||"").trim();if(!raw)return;let url;try{url=new URL(raw);}catch{return;}if(url.protocol!=="https:")return;
 if(article.video_type==="upload"&&url.hostname.toLowerCase()==="res.cloudinary.com"&&url.pathname.includes("/video/upload/")){
  const video=document.createElement("video");video.controls=true;video.playsInline=true;video.preload="metadata";video.src=url.href;video.setAttribute("aria-label","WF Pundit article video");articleVideo.appendChild(video);articleVideo.hidden=false;return;
 }
 if(article.video_type==="upload"&&url.hostname.toLowerCase()==="www.wfpundit.uk"&&url.pathname.startsWith("/api/media/")){
  const video=document.createElement("video");video.controls=true;video.playsInline=true;video.preload="metadata";video.src=url.href;video.setAttribute("aria-label","WF Pundit article video");articleVideo.appendChild(video);articleVideo.hidden=false;return;
 }
 const host=url.hostname.toLowerCase().replace(/^www\./,"");let embed="";
 if(host==="youtu.be"){const id=url.pathname.split("/").filter(Boolean)[0];if(id&&/^[A-Za-z0-9_-]{6,20}$/.test(id))embed="https://www.youtube-nocookie.com/embed/"+id;}
 else if(host==="youtube.com"||host==="m.youtube.com"){const id=url.searchParams.get("v");if(id&&/^[A-Za-z0-9_-]{6,20}$/.test(id))embed="https://www.youtube-nocookie.com/embed/"+id;else{const match=url.pathname.match(/^\/(?:embed|shorts)\/([A-Za-z0-9_-]{6,20})/);if(match)embed="https://www.youtube-nocookie.com/embed/"+match[1];}}
 else if(host==="vimeo.com"||host==="player.vimeo.com"){const match=url.pathname.match(/\/(?:video\/)?(\d{6,12})/);if(match)embed="https://player.vimeo.com/video/"+match[1];}
 if(!embed)return;const iframe=document.createElement("iframe");iframe.src=embed;iframe.title="WF Pundit video";iframe.loading="lazy";iframe.allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";iframe.allowFullscreen=true;iframe.referrerPolicy="strict-origin-when-cross-origin";articleVideo.appendChild(iframe);articleVideo.hidden=false;
}


let articleSummaryHidden=false;
let articleQuestionsHidden=true;
function applyArticleInsightsVisibility(){
  const summaryPanel=document.getElementById("articleAiSummary");
  const questionsPanel=document.getElementById("articleSuggestedQuestions");
  const summaryToggle=document.getElementById("articleAiVisibilityToggle");
  const questionsToggle=document.getElementById("articleQuestionsVisibilityToggle");
  if(summaryPanel)summaryPanel.hidden=articleSummaryHidden;
  if(questionsPanel)questionsPanel.hidden=articleQuestionsHidden;
  if(summaryToggle){
    summaryToggle.innerHTML=articleSummaryHidden?'Show summary <span aria-hidden="true">⌃</span>':'Hide summary <span aria-hidden="true">⌄</span>';
    summaryToggle.setAttribute("aria-expanded",String(!articleSummaryHidden));
  }
  if(questionsToggle){
    questionsToggle.innerHTML=articleQuestionsHidden?'Show questions <span aria-hidden="true">⌃</span>':'Hide questions <span aria-hidden="true">⌄</span>';
    questionsToggle.setAttribute("aria-expanded",String(!articleQuestionsHidden));
  }
}
const articleAiVisibilityToggle=document.getElementById("articleAiVisibilityToggle");
if(articleAiVisibilityToggle){
  articleAiVisibilityToggle.addEventListener("click",()=>{
    articleSummaryHidden=!articleSummaryHidden;
    applyArticleInsightsVisibility();
  });
}
const articleQuestionsVisibilityToggle=document.getElementById("articleQuestionsVisibilityToggle");
if(articleQuestionsVisibilityToggle){
  articleQuestionsVisibilityToggle.addEventListener("click",()=>{
    articleQuestionsHidden=!articleQuestionsHidden;
    applyArticleInsightsVisibility();
  });
}

async function loadArticleInsights(article,refreshTarget="both"){
  const summaryPanel=document.getElementById("articleAiSummary");
  const summaryLoading=document.getElementById("articleAiSummaryLoading");
  const summaryDetails=document.getElementById("articleAiSummaryDetails");
  const summaryBullets=document.getElementById("articleAiSummaryBullets");
  const retryButton=document.getElementById("articleAiRetry");
  const questionsPanel=document.getElementById("articleSuggestedQuestions");
  const questionList=document.getElementById("articleQuestionList");
  const visibilityToggle=document.getElementById("articleAiVisibilityToggle");
  const askClear=document.getElementById("articleQuestionClear");
  if(!summaryPanel||!summaryLoading||!summaryDetails||!summaryBullets||!questionsPanel||!questionList)return;
  const content=String(article.content||"").trim();
  summaryPanel.hidden=articleSummaryHidden;
  questionsPanel.hidden=articleQuestionsHidden;
  const questionsRetry=document.getElementById("articleQuestionsRetry");
  const refreshSummary=refreshTarget==="both"||refreshTarget==="summary";
  const refreshQuestions=refreshTarget==="both"||refreshTarget==="questions";
  const hasSummary=Boolean(summaryBullets.children.length);
  if(refreshSummary){
    // Preserve the previous summary while a fresh version is generated.
    summaryLoading.hidden=hasSummary;
    if(!hasSummary)summaryLoading.textContent="Preparing a concise summary of this story…";
    summaryDetails.hidden=!hasSummary;
    if(retryButton){retryButton.hidden=false;retryButton.disabled=true;retryButton.textContent="REFRESHING…";}
  }
  if(refreshQuestions&&questionsRetry){questionsRetry.disabled=true;questionsRetry.textContent="REFRESHING…";}
  if(retryButton&&!refreshSummary){retryButton.disabled=false;retryButton.textContent="↻ REFRESH SUMMARY";}
  if(content.length<180){
    summaryLoading.textContent="This story does not yet contain enough detail to prepare a reliable AI summary.";
    return;
  }
  summaryLoading.textContent="Preparing a concise summary of this story…";
  if(retryButton&&!retryButton.dataset.bound){retryButton.dataset.bound="true";retryButton.addEventListener("click",()=>loadArticleInsights(article,"summary"));}
  if(questionsRetry&&!questionsRetry.dataset.bound){questionsRetry.dataset.bound="true";questionsRetry.addEventListener("click",()=>loadArticleInsights(article,"questions"));}
  const askForm=document.getElementById("articleQuestionAskForm"),askInput=document.getElementById("articleQuestionInput"),askButton=document.getElementById("articleQuestionSubmit"),askResponse=document.getElementById("articleQuestionResponse");
  if(askClear&&!askClear.dataset.bound){
    askClear.dataset.bound="true";
    askClear.addEventListener("click",()=>{
      if(askInput)askInput.value="";
      if(askResponse)askResponse.textContent="";
      askInput?.focus();
    });
  }
  if(askForm&&!askForm.dataset.bound){
    askForm.dataset.bound="true";
    askForm.addEventListener("submit",async event=>{
      event.preventDefault();const question=String(askInput?.value||"").trim();if(!question)return;
      askButton.disabled=true;askButton.textContent="THINKING…";askResponse.textContent="WF Pundit AI is preparing an answer from this article…";
      try{
        const answerResponse=await fetch("/api/article-insights",{method:"POST",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(30000),headers:{"Content-Type":"application/json"},body:JSON.stringify({slug:String(article.slug||articleSlug||""),question})});
        const answerResult=await readJsonResponse(answerResponse);askResponse.textContent=String(answerResult.answer||"The article does not provide enough information to answer that question.");
      }catch(error){askResponse.textContent=error.message||"AI could not answer right now. Please try again.";}
      finally{askButton.disabled=false;askButton.textContent="ASK AI";}
    });
  }
  try{
    const response=await fetch("/api/article-insights",{
      method:"POST",
      credentials:"same-origin",
      headers:{"Content-Type":"application/json"},
      cache:"no-store",
      signal:AbortSignal.timeout(30000),
      body:JSON.stringify({slug:String(article.slug||articleSlug||""),summaryStyle:"fresh",insightType:refreshTarget,forceRefresh:refreshTarget!=="both"})
    });
    const result=await readJsonResponse(response);
    const bullets=Array.isArray(result.summary)?result.summary.filter(item=>typeof item==="string"&&item.trim()).slice(0,5):[];
    const questions=Array.isArray(result.questions)?result.questions.map(item=>{
      if(typeof item==="string")return null;
      const question=String(item?.question||"").trim();
      const answer=String(item?.answer||"").trim();
      return question&&answer?{question,answer}:null;
    }).filter(Boolean).slice(0,3):[];
    if(refreshSummary){
      if(bullets.length){
        summaryBullets.replaceChildren();
        bullets.forEach(item=>{const li=document.createElement("li");li.textContent=item.trim();summaryBullets.appendChild(li);});
        summaryLoading.hidden=true;
        summaryDetails.hidden=false;
      }else{
        throw new Error("A fresh summary was not returned.");
      }
    }
    if(refreshQuestions&&questions.length){
      questionList.replaceChildren();
      questions.forEach((item,index)=>{
        const card=document.createElement("div");
        card.className="article-question";
        const details=document.createElement("details");
        const summary=document.createElement("summary");
        summary.textContent=item.question;
        const answer=document.createElement("div");
        answer.className="article-question-answer";
        answer.textContent=item.answer;
        details.append(summary,answer);
        const clearWrap=document.createElement("div");
        clearWrap.className="article-question-card-actions";
        const clearButton=document.createElement("button");
        clearButton.type="button";
        clearButton.className="article-question-clear";
        clearButton.textContent="CLEAR SELECTION";
        clearButton.setAttribute("aria-label","Clear this question and its answer");
        clearButton.addEventListener("click",()=>card.remove());
        clearWrap.appendChild(clearButton);
        card.append(details,clearWrap);
        questionList.appendChild(card);
      });
    }
    if(refreshQuestions&&!questions.length)throw new Error("Fresh questions were not returned.");
    questionsPanel.hidden=articleQuestionsHidden;
    summaryPanel.hidden=articleSummaryHidden;
    if(retryButton){retryButton.disabled=false;retryButton.textContent="↻ REFRESH SUMMARY";}
    if(questionsRetry){questionsRetry.disabled=false;questionsRetry.textContent="↻ REFRESH QUESTIONS";}
  }catch(error){
    // Keep the reader-insights area visible and offer a retry without interrupting the article.
    summaryPanel.hidden=articleSummaryHidden;
    questionsPanel.hidden=articleQuestionsHidden;
    if(refreshSummary){
      const stillHasSummary=Boolean(summaryBullets.children.length);
      summaryLoading.hidden=stillHasSummary;
      summaryDetails.hidden=!stillHasSummary;
      if(!stillHasSummary)summaryLoading.textContent="The AI summary could not load just now. Please try again.";
      if(retryButton){retryButton.disabled=false;retryButton.textContent="↻ REFRESH SUMMARY";}
    }
    if(refreshQuestions){
      if(questionsRetry){questionsRetry.disabled=false;questionsRetry.textContent="↻ REFRESH QUESTIONS";}
      if(!questionList.children.length){
        const note=document.createElement("p");note.className="article-question-intro";note.textContent="Questions could not be refreshed just now. Please try again.";questionList.replaceChildren(note);
      }
    }
    console.warn("Article insights unavailable:",error);
  }
}

async function loadArticle() {
  if (!articleSlug && (!Number.isInteger(articleId) || articleId < 1)) {
    articleStatus.textContent =
      "No article was selected. Please return to the homepage.";
    articleStatus.classList.add("error-message");
    return;
  }

  try {
    // Prefer the complete article record embedded by the Pages middleware.
    // This avoids a second network round-trip and lets the whole page reveal at once.
    const initialArticleNode = document.getElementById("wfArticleInitialData");
    let article = null;
    if (initialArticleNode) {
      try {
        const initialPayload = JSON.parse(initialArticleNode.textContent || "{}");
        article = initialPayload && initialPayload.article ? initialPayload.article : null;
      } catch (error) {
        console.warn("Initial article data could not be read; using the article API.", error);
      }
      initialArticleNode.remove();
    }
    if (!article) {
      const articleRequest = articleSlug
        ? "/api/article?slug=" + encodeURIComponent(articleSlug)
        : "/api/article?id=" + encodeURIComponent(articleId);
      const result = await fetchJsonWithTimeout(articleRequest, {
        credentials: "same-origin",
        cache: "no-store"
      }, 15000);
      article = result.article;
    }

    if (!article) {
      throw new Error("This article could not be found.");
    }

    articleId = Number(article.id);
    articleSlug = String(article.slug || articleSlug || "").trim();
    document.title = (article.title || "Women's Football News") + " | WF Pundit";
    const description = getArticleSeoDescription(article);
    let descriptionTag = document.querySelector('meta[name="description"]');
    if (!descriptionTag) {
      descriptionTag = document.createElement("meta");
      descriptionTag.name = "description";
      document.head.appendChild(descriptionTag);
    }
    descriptionTag.content = description;

    let canonicalTag = document.querySelector('link[rel="canonical"]');
    if (!canonicalTag) {
      canonicalTag = document.createElement("link");
      canonicalTag.rel = "canonical";
      document.head.appendChild(canonicalTag);
    }
    canonicalTag.href = getArticleShareUrl();
    setArticleStructuredData(article, description);

    const hubBreadcrumbLink = document.querySelector("#articleHubBreadcrumb a");
    // Use both the editorial category and kicker: a general News category
    // must not hide a competition breadcrumb such as WSL.
    const hubCategory = [article.category, article.kicker]
      .map(value => String(value || "").trim())
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    const hubChoices = [
      [/uwcl|women's champions league|champions league women/, "/competitions/uwcl", "UEFA Women's Champions League"],
      // Match NWSL before WSL, and require WSL as a whole word so the
      // ending letters in "NWSL" can never be mistaken for "WSL".
      [/\bnwsl\b|national women's soccer league/, "/competitions/nwsl", "NWSL"],
      [/\bwsl\b|women's super league|barclays/, "/competitions/wsl", "WSL"],
      [/liga f|spanish women's/, "/competitions/liga-f", "Liga F"],
      [/usl super league/, "/competitions/usl-super-league", "USL Super League"],
      [/première ligue|premiere ligue|arkema/, "/competitions/premiere-ligue", "French Première Ligue"],
      [/a-league women|aleague women/, "/competitions/a-league-women", "A-League Women"],
      [/women's euro|women's euros/, "/competitions/womens-euro", "Women's EURO"],
      [/women's world cup/, "/competitions/womens-world-cup", "Women's World Cup"]
    ];
    const matchedHub = hubChoices.find(([pattern]) => pattern.test(hubCategory));
    if (hubBreadcrumbLink) {
      hubBreadcrumbLink.href = matchedHub ? matchedHub[1] : "/latest";
      hubBreadcrumbLink.textContent = matchedHub ? matchedHub[2] : "Latest women's football news";
      const hubBreadcrumb = document.getElementById("articleHubBreadcrumb");
      if (hubBreadcrumb) hubBreadcrumb.hidden = false;
    }
    articleKicker.textContent = article.kicker || article.category || "Women's Football";
    articleKicker.hidden = !articleKicker.textContent.trim();

    articleTitle.textContent =
      article.title || "Untitled article";

    articleSummary.textContent = getArticleExcerpt(article);
    articleSummary.hidden = !articleSummary.textContent.trim();
    articlePullQuoteText.textContent = article.pull_quote || "";
    articlePullQuote.hidden = !articlePullQuoteText.textContent.trim();

    articleAuthor.textContent = "";
    const displayedAuthor = String(article.author || "").trim();
    if (displayedAuthor) {
      articleAuthor.appendChild(document.createTextNode("By "));
      const authorProfileUrl = getKnownAuthorProfileUrl(displayedAuthor);
      if (authorProfileUrl) {
        const authorLink = document.createElement("a");
        authorLink.href = authorProfileUrl;
        authorLink.textContent = displayedAuthor;
        articleAuthor.appendChild(authorLink);
      } else {
        articleAuthor.appendChild(document.createTextNode(displayedAuthor));
      }
    }

    articleDate.textContent =
      formatDateTime(article.created_at);

    renderArticleSource(article);
    setArticleShareLinks(article);
    renderArticleText(articleBody, article.content || "", article);
    const bottomSupportCallout = document.getElementById("articleBottomSupport");
    if (bottomSupportCallout) bottomSupportCallout.hidden = false;
    addMidArticleSupportCallout(articleBody);
    updateArticleReadingTools();
    renderArticleMedia(article);
    loadArticleInsights(article);

    if (article.image_url) {
      articleImage.loading = "eager";
      articleImage.fetchPriority = "high";
      articleImage.decoding = "async";
      articleImage.src = article.image_url;
      articleImage.alt = article.title || "Article image";
      prepareZoomablePhoto(articleImage, article.title);
      articleImage.hidden = false;
    } else {
      articleImage.hidden = true;
      articleImage.removeAttribute("src");
    }

    articleStatus.hidden = true;
    articleContent.hidden = false;
    commentsSection.hidden = false;
    // Offer the comment action without checking the reader's session.
    if (commentLoginPrompt) commentLoginPrompt.hidden = false;
    updateArticleReadingProgress();

    // Saved status and comments are secondary; never hold the story back for them.
    loadSavedArticleState();
    loadComments();

  } catch (error) {
    // Never expose raw API, JSON, HTML, or server error details to readers.
    console.warn("Article could not be loaded:", error);
    articleStatus.textContent =
      "We're sorry — this story isn't available right now. We're experiencing a temporary technical issue. Please refresh the page or try again shortly. Thank you for your patience.";
    articleStatus.setAttribute("role", "alert");
    articleStatus.setAttribute("aria-live", "polite");
    articleStatus.classList.add("error-message");
    articleStatus.hidden = false;
    articleContent.hidden = true;
  }
}

if (commentForm) {
  commentForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (!(await requireCurrentUser())) return;

    const comment = commentInput.value.trim();

    if (!comment) {
      commentInput.focus();
      return;
    }

    commentSubmit.disabled = true;
    commentSubmit.textContent = "POSTING...";

    try {
      const response = await fetch("/api/comments", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          articleId,
          comment
        })
      });

      await readJsonResponse(response);

      commentInput.value = "";
      await loadComments();

    } catch (error) {
      alert(error.message || "Unable to post your comment.");

    } finally {
      commentSubmit.disabled = false;
      commentSubmit.textContent = "POST COMMENT";
    }
  });
}

let isArticleSaved=false;
async function loadSavedArticleState(){
  if(!saveButton||!currentUser)return;
  try{
    const result=await fetchJsonWithTimeout("/api/saved",{credentials:"same-origin",cache:"no-store"},6000);
    isArticleSaved=Array.isArray(result.articles)&&result.articles.some(item=>Number(item.id)===Number(articleId));
  }catch(error){
    console.warn("Saved article state unavailable:",error);
    isArticleSaved=false;
  }
  saveButton.textContent=isArticleSaved?"✓ SAVED · UNSAVE":"☆ SAVE ARTICLE";
  saveButton.setAttribute("aria-pressed",String(isArticleSaved));
}

if (saveButton) {
  saveButton.addEventListener("click", async () => {
    if (!(await requireCurrentUser())) return;

    saveButton.disabled = true;
    saveButton.textContent = isArticleSaved ? "REMOVING..." : "SAVING...";

    try {
      const response = await fetch("/api/saved", {
        method: isArticleSaved ? "DELETE" : "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ articleId })
      });

      await readJsonResponse(response);
      isArticleSaved=!isArticleSaved;
      saveButton.textContent=isArticleSaved?"✓ SAVED · UNSAVE":"☆ SAVE ARTICLE";
      saveButton.setAttribute("aria-pressed",String(isArticleSaved));

    } catch (error) {
      alert(error.message || (isArticleSaved ? "Unable to unsave this article." : "Unable to save this article."));
      saveButton.textContent=isArticleSaved?"✓ SAVED · UNSAVE":"☆ SAVE ARTICLE";

    } finally {
      saveButton.disabled = false;
    }
  });
}


/* CONTINUOUS KEEP-READING STORY STREAM */
let storyStreamItems=[];let storyStreamOffset=0;let storyStreamObserver=null;
function appendStoryCards(){
 const host=document.getElementById("storyStream"),button=document.getElementById("loadMoreStories");
 const batch=storyStreamItems.slice(storyStreamOffset,storyStreamOffset+6);
 batch.forEach(item=>{
  const link=document.createElement("a");link.className="story-stream-card";link.href=item.slug?"/article?slug="+encodeURIComponent(item.slug):"/article.html?id="+encodeURIComponent(item.id);
  const image=document.createElement("img");image.loading="lazy";image.alt=item.title||"Women's football story";if(item.image_url&&/^https:\/\//i.test(item.image_url))image.src=item.image_url;
  const copy=document.createElement("div");copy.className="story-stream-copy";const category=document.createElement("span");category.className="story-stream-category";category.textContent=item.category||"Women's Football";
  const title=document.createElement("h3");title.textContent=item.title||"Untitled story";const summary=document.createElement("p");summary.textContent=String(item.summary||"").slice(0,150);
  copy.append(category,title,summary);link.append(image,copy);host.appendChild(link);
 });
 storyStreamOffset+=batch.length;button.hidden=storyStreamOffset>=storyStreamItems.length;
 if(!storyStreamItems.length)document.getElementById("keepReading").hidden=true;
}
async function loadKeepReading(){
 try{
  const response=await fetch("/api/articles",{credentials:"same-origin",cache:"no-store"});const result=await readJsonResponse(response);
  storyStreamItems=(result.articles||[]).filter(item=>Number(item.id)!==articleId).sort((a,b)=>String(b.created_at||"").localeCompare(String(a.created_at||"")));
  if(!storyStreamItems.length)return;document.getElementById("keepReading").hidden=false;appendStoryCards();
  const button=document.getElementById("loadMoreStories");button.addEventListener("click",appendStoryCards);
  const sentinel=document.getElementById("storyStreamSentinel");
  if("IntersectionObserver" in window){storyStreamObserver=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)&&storyStreamOffset<storyStreamItems.length)appendStoryCards();},{rootMargin:"500px 0px"});storyStreamObserver.observe(sentinel);}
  else button.hidden=false;
 }catch(error){console.warn("Keep-reading feed unavailable:",error);}
}



function updateArticleReadingTools(){
  const body=document.getElementById("articleBody");
  const readTime=document.getElementById("articleReadTime");
  const toc=document.getElementById("articleToc");
  const tocList=document.getElementById("articleTocList");
  if(!body)return;
  const words=(body.innerText||body.textContent||"").trim().split(/\s+/).filter(Boolean).length;
  const minutes=Math.max(1,Math.ceil(words/220));
  if(readTime)readTime.textContent=minutes+" MIN READ";
  if(toc&&tocList){
    const headings=Array.from(body.querySelectorAll("h2,h3")).filter(h=>h.textContent.trim());
    tocList.replaceChildren();
    if(headings.length>=2){
      headings.forEach((heading,index)=>{
        const id="wf-article-section-"+(index+1);
        heading.id=id;
        const item=document.createElement("li");
        if(heading.tagName.toLowerCase()==="h3")item.className="subheading";
        const link=document.createElement("a");
        link.href="#"+id;
        link.textContent=heading.textContent.trim();
        link.addEventListener("click",()=>{toc.open=false;});
        item.appendChild(link);
        tocList.appendChild(item);
      });
      toc.hidden=false;
    }else{
      toc.hidden=true;
    }
  }
}

const articleReadingProgress = document.getElementById("articleReadingProgress");
const articleReadingProgressFill = document.getElementById("articleReadingProgressFill");
function updateArticleReadingProgress(){
  if(!articleReadingProgress||!articleReadingProgressFill||!articleContent||articleContent.hidden)return;
  const pageTop=articleContent.getBoundingClientRect().top+window.scrollY;
  const pageHeight=Math.max(1,articleContent.offsetHeight-window.innerHeight);
  const progress=Math.max(0,Math.min(1,(window.scrollY-pageTop)/pageHeight));
  articleReadingProgressFill.style.transform="scaleX("+progress+")";
  articleReadingProgress.setAttribute("aria-valuenow",String(Math.round(progress*100)));
}
window.addEventListener("scroll",updateArticleReadingProgress,{passive:true});
window.addEventListener("resize",updateArticleReadingProgress);




const photoLightbox=document.getElementById("photoLightbox");
const photoLightboxImage=document.getElementById("photoLightboxImage");
const photoLightboxCaption=document.getElementById("photoLightboxCaption");
const photoLightboxClose=document.getElementById("photoLightboxClose");
function openArticlePhoto(img){
  if(!photoLightbox||!photoLightboxImage||!img)return;
  photoLightboxImage.src=img.currentSrc||img.src;
  photoLightboxImage.alt=img.alt||"Expanded article photo";
  const figure=img.closest("figure");
  const caption=figure?.querySelector("figcaption")?.innerText?.trim()||img.alt||"";
  photoLightboxCaption.textContent=caption;
  photoLightboxCaption.hidden=!caption;
  if(typeof photoLightbox.showModal==="function")photoLightbox.showModal();
}
document.addEventListener("click",event=>{
  const img=event.target.closest?.("img[data-photo-zoom]");
  if(img)openArticlePhoto(img);
});
document.addEventListener("keydown",event=>{
  if((event.key==="Enter"||event.key===" ")&&event.target.matches?.("img[data-photo-zoom]")){
    event.preventDefault();openArticlePhoto(event.target);
  }
});
if(photoLightboxClose)photoLightboxClose.addEventListener("click",()=>photoLightbox.close());
if(photoLightbox)photoLightbox.addEventListener("click",event=>{
  if(event.target===photoLightbox)photoLightbox.close();
});
if(photoLightbox)photoLightbox.addEventListener("close",()=>{
  photoLightboxImage.removeAttribute("src");
  photoLightboxCaption.textContent="";
});
function initialisePage() {
  // Resolve account state independently; never make article rendering wait for it.
  accountLookupPromise = checkLogin().finally(() => { accountLookupPromise = null; });

  // The article starts immediately using server-rendered data where available.
  loadArticle().then(() => {
    if (!articleStatus.classList.contains("error-message")) loadKeepReading();
  });
}

initialisePage();
