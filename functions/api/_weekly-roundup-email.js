import { buildFeedbackSection } from "./_email-feedback.js";

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function cleanText(value = "") {
  return String(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function safeImage(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function articleUrl(article, siteUrl) {
  const slug = String(article.slug || "").trim();
  return slug
    ? siteUrl + "/article?slug=" + encodeURIComponent(slug)
    : siteUrl + "/article?id=" + encodeURIComponent(article.id);
}

function storySummary(article) {
  const value = cleanText(article.summary || article.content || "");
  if (!value) return "Read the full story on WF Pundit.";
  return value.length > 260 ? value.slice(0, 257).trimEnd() + "…" : value;
}

function storyCard(article, index, siteUrl, featured = false) {
  const title = escapeHtml(article.title || "Women's football story");
  const summary = escapeHtml(storySummary(article));
  const category = escapeHtml(article.category || "Women's Football");
  const image = safeImage(article.image_url);
  const link = escapeHtml(articleUrl(article, siteUrl));
  if (featured) {
    return `
      <tr><td style="padding:0 0 22px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:0;background:#10233e;border-radius:16px;overflow:hidden">
          ${image ? `<tr><td><a href="${link}" style="text-decoration:none"><img src="${escapeHtml(image)}" alt="" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0"></a></td></tr>` : ""}
          <tr><td style="padding:23px 22px 24px">
            <div style="font-size:10px;line-height:1.4;letter-spacing:1.8px;text-transform:uppercase;font-weight:800;color:#7ddcf4">THE LEAD STORY&nbsp;&nbsp; / &nbsp;&nbsp;${category}</div>
            <h2 style="font-family:Arial,Helvetica,sans-serif;font-size:25px;line-height:1.2;letter-spacing:-.6px;margin:10px 0 11px;color:#ffffff">${title}</h2>
            <p style="font-size:14px;line-height:1.7;color:#d5e2f1;margin:0 0 18px">${summary}</p>
            <a href="${link}" style="display:inline-block;background:#38b9e6;color:#09233e;text-decoration:none;font-size:11px;line-height:1;font-weight:900;letter-spacing:.6px;padding:14px 18px;border-radius:5px">READ THE FULL STORY&nbsp; →</a>
          </td></tr>
        </table>
      </td></tr>`;
  }
  return `
    <tr><td style="padding:0 0 19px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #dfe7f0;border-collapse:separate;border-spacing:0;border-radius:14px;overflow:hidden;background:#ffffff">
        ${image ? `<tr><td style="padding:0;background:#eaf0f6"><a href="${link}" style="display:block;text-decoration:none"><img src="${escapeHtml(image)}" alt="" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0"></a></td></tr>` : ""}
        <tr><td style="padding:19px 20px 20px">
          <div style="font-size:10px;line-height:1.4;letter-spacing:1.5px;text-transform:uppercase;font-weight:900;color:#167db7">${category}</div>
          <h3 style="font-family:Arial,Helvetica,sans-serif;font-size:20px;line-height:1.28;letter-spacing:-.3px;margin:8px 0 9px;color:#14243a">${title}</h3>
          <p style="font-size:13px;line-height:1.7;color:#5d6d82;margin:0 0 14px">${summary}</p>
          <a href="${link}" style="display:inline-block;font-size:10px;line-height:1.2;font-weight:900;letter-spacing:.8px;color:#126fbd;text-decoration:none;border-bottom:2px solid #38b9e6;padding:0 0 5px">READ THE STORY&nbsp; →</a>
        </td></tr>
      </table>
    </td></tr>`;
}

export function buildWeeklyRoundupEmailHtml({
  articles = [],
  period = "",
  siteUrl = "https://www.wfpundit.uk",
  mode = "subscriber",
  approvalUrl = "",
  unsubscribeUrl = "",
  firstName = "",
  feedbackHtml = buildFeedbackSection()
}) {
  const isPreview = mode === "preview";
  const isTest = mode === "design-test";
  const rawSiteUrl = String(siteUrl || "https://www.wfpundit.uk");
  const safeSiteUrl = rawSiteUrl.endsWith("/") ? rawSiteUrl.slice(0, -1) : rawSiteUrl;
  const stories = Array.isArray(articles) ? articles.slice(0, 20) : [];
  const featured = stories.length ? storyCard(stories[0], 0, safeSiteUrl, true) : `
    <tr><td style="padding:24px;background:#10233e;border-radius:15px;color:#fff">
      <div style="font-size:10px;letter-spacing:1.7px;color:#7ddcf4;font-weight:800">THE WEEK IN WOMEN'S FOOTBALL</div>
      <h2 style="font-size:23px;line-height:1.25;margin:12px 0;color:#fff">Your next big story starts here.</h2>
      <p style="font-size:13px;line-height:1.7;color:#d5e2f1;margin:0">No new published stories were available for this edition.</p>
    </td></tr>`;
  const moreStories = stories.slice(1).map((article, index) => storyCard(article, index + 2, safeSiteUrl)).join("");
  const categories = [...new Set(stories.map(article => cleanText(article.category || "Women's Football")).filter(Boolean))].slice(0, 4);
  const categoryLine = categories.length ? categories.map(escapeHtml).join(" &nbsp;·&nbsp; ") : "Women's Football";
  const banner = isTest
    ? "DESIGN TEST · PRIVATE INBOX ONLY"
    : isPreview ? "PRIVATE EDITION · AWAITING YOUR APPROVAL" : "YOUR WEEKLY FOOTBALL BRIEFING";
  const intro = isPreview
    ? "Your Monday edition is ready for its editorial check. Review the stories below before approving subscriber delivery."
    : isTest
      ? "A preview of the new WF Pundit editorial email design. This test is for the support inbox only."
      : "The stories, moments and talking points shaping women's football this week — selected by WF Pundit.";
  const approval = isPreview && approvalUrl ? `
    <tr><td style="padding:8px 0 22px;text-align:center">
      <a href="${escapeHtml(approvalUrl)}" style="display:inline-block;background:#176fc1;color:#fff;text-decoration:none;font-size:12px;font-weight:900;letter-spacing:.5px;padding:16px 25px;border-radius:6px">REVIEW &amp; APPROVE MONDAY'S EDITION&nbsp; →</a>
      <p style="font-size:11px;line-height:1.6;color:#748195;margin:12px 10px 0">Opening the link does not send the email. You must confirm approval on the page. Without approval, subscribers receive nothing.</p>
    </td></tr>` : "";
  const unsubscribe = !isPreview && !isTest && unsubscribeUrl ? `
    <a href="${escapeHtml(unsubscribeUrl)}" style="color:#78c9ee;text-decoration:underline">Unsubscribe from WF Pundit emails</a><br>` : "";
  const greeting = !isPreview && !isTest && firstName
    ? "Hello " + escapeHtml(firstName) + " — " : "";
  const feedback = String(feedbackHtml || "");
  const countLabel = stories.length + (stories.length === 1 ? " STORY" : " STORIES");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="margin:0;padding:0;background:#eaf0f6;font-family:Arial,Helvetica,sans-serif;color:#14243a">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eaf0f6;padding:24px 10px">
      <tr><td align="center">
        <table role="presentation" width="640" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px;background:#ffffff;border-collapse:separate;border-spacing:0;border-radius:15px;overflow:hidden">
          <tr><td style="height:6px;background:#168acb;font-size:0;line-height:0">&nbsp;</td></tr>
          <tr><td style="padding:23px 24px 18px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
              <td style="font-size:23px;line-height:1;font-weight:900;letter-spacing:-.8px;color:#12243c">wf_pundit <span style="display:inline-block;background:#168acb;color:#fff;border-radius:50%;width:17px;height:17px;line-height:17px;text-align:center;font-size:11px;vertical-align:2px">✓</span></td>
              <td align="right" style="font-size:9px;line-height:1.4;letter-spacing:1.4px;color:#718096;font-weight:800">WOMEN'S FOOTBALL<br>NEWS &amp; ANALYSIS</td>
            </tr></table>
          </td></tr>
          <tr><td style="padding:0 24px"><div style="height:1px;background:#e6edf4"></div></td></tr>
          <tr><td style="padding:25px 24px 19px">
            <div style="font-size:10px;line-height:1.4;letter-spacing:1.8px;color:#167db7;font-weight:900">${banner}</div>
            <h1 style="font-size:31px;line-height:1.12;letter-spacing:-1px;color:#11243d;margin:10px 0 9px">THE WEEK IN<br>WOMEN'S FOOTBALL<span style="color:#168acb">.</span></h1>
            <p style="font-size:13px;line-height:1.65;color:#607086;margin:0">${escapeHtml(period)} &nbsp; | &nbsp; ${countLabel}</p>
            <div style="height:3px;width:52px;background:#168acb;margin-top:18px"></div>
          </td></tr>
          <tr><td style="padding:0 24px 21px">
            <p style="font-size:13px;line-height:1.75;color:#53647a;margin:0">${greeting}${intro}</p>
          </td></tr>
          <tr><td style="padding:0 24px 7px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
              <td style="font-size:10px;letter-spacing:1.5px;font-weight:900;color:#12243c">THE BIGGEST STORY</td>
              <td align="right" style="font-size:9px;letter-spacing:1px;color:#8a97a8;font-weight:800">01 / ${String(Math.max(stories.length,1)).padStart(2,"0")}</td>
            </tr></table>
          </td></tr>
          <tr><td style="padding:0 24px">${featured}</td></tr>
          ${moreStories ? `
          <tr><td style="padding:7px 24px 12px">
            <div style="height:1px;background:#e6edf4;margin:4px 0 17px"></div>
            <div style="font-size:10px;letter-spacing:1.5px;font-weight:900;color:#12243c">MORE FROM THE WEEK</div>
            <p style="font-size:10px;line-height:1.5;color:#8290a1;margin:5px 0 14px">${categoryLine}</p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${moreStories}</table>
          </td></tr>` : ""}
          ${approval}
          ${feedback ? `<tr><td style="padding:0 24px 18px">${feedback}</td></tr>` : ""}
          <tr><td style="padding:18px 24px 22px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f7fb;border-left:3px solid #168acb">
              <tr><td style="padding:15px 16px">
                <div style="font-size:10px;letter-spacing:1.3px;font-weight:900;color:#167db7">THE WF PUNDIT PROMISE</div>
                <p style="font-size:12px;line-height:1.7;color:#53647a;margin:7px 0 0">Independent coverage. The stories behind the game. Women's football, every story matters.</p>
              </td></tr>
            </table>
          </td></tr>
          <tr><td style="background:#10233e;padding:22px 24px;text-align:center">
            <div style="font-size:17px;line-height:1.2;font-weight:900;letter-spacing:-.4px;color:#fff">wf_pundit <span style="color:#49c5ed">✓</span></div>
            <p style="font-size:11px;line-height:1.7;color:#c2d0df;margin:9px 0 7px">Women's football. Every story matters.</p>
            <p style="font-size:11px;line-height:1.7;color:#c2d0df;margin:0">Questions? <a href="mailto:support@wfpundit.uk" style="color:#78c9ee;text-decoration:none">support@wfpundit.uk</a><br>${unsubscribe}© WF Pundit · <a href="${escapeHtml(safeSiteUrl)}" style="color:#78c9ee;text-decoration:none">wfpundit.uk</a></p>
          </td></tr>
        </table>
        <p style="font-size:10px;line-height:1.5;color:#8995a5;margin:13px 0 0">WF Pundit · Your weekly women's football briefing</p>
      </td></tr>
    </table>
  </body></html>`;
}
