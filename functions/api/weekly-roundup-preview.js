import { json } from "./_auth.js";
import { buildFeedbackSection } from "./_email-feedback.js";
import { buildWeeklyRoundupEmailHtml } from "./_weekly-roundup-email.js";

function esc(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[c]);
}
function textOnly(value = "") {
  return String(value).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ")
    .replace(/<[^>]*>/g," ").replace(/&nbsp;/gi," ")
    .replace(/&amp;/gi,"&").replace(/&quot;/gi,'"')
    .replace(/&#39;|&apos;/gi,"'").replace(/&lt;/gi,"<")
    .replace(/&gt;/gi,">").replace(/\s+/g," ").trim();
}
function summary(article) {
  const value = textOnly(article.summary || article.content || "");
  return value.length > 340 ? value.slice(0,337).trimEnd()+"…" : (value || "Read the full story on WF Pundit.");
}
function b64url(bytes) {
  let binary=""; for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
}
async function approvalToken(weekKey, env) {
  const key = await crypto.subtle.importKey("raw",new TextEncoder().encode(env.WEEKLY_ROUNDUP_CRON_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const payload = b64url(new TextEncoder().encode(JSON.stringify({weekKey,exp:Math.floor(Date.now()/1000)+172800})));
  const sig = await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(payload));
  return payload+"."+b64url(new Uint8Array(sig));
}
function ukWeekKey(now) {
  const parts = new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const values = Object.fromEntries(parts.map(p=>[p.type,p.value]));
  const date = new Date(Date.UTC(Number(values.year),Number(values.month)-1,Number(values.day)));
  if (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
  const day = date.getUTCDay();
  date.setUTCDate(date.getUTCDate()-((day+6)%7));
  return date.toISOString().slice(0,10);
}
export async function onRequestPost({request,env}) {
  if (request.headers.get("Authorization") !== "Bearer "+String(env.WEEKLY_ROUNDUP_CRON_SECRET||"") || !env.WEEKLY_ROUNDUP_CRON_SECRET) {
    return json({success:false,error:"Unauthorised."},401);
  }
  if (!env.DB || !env.RESEND_API_KEY) return json({success:false,error:"Weekly roundup is not configured. Check RESEND_API_KEY."},500);
  let requestBody = {};
  try { requestBody = await request.json(); } catch {}
  const isDesignTest = requestBody?.trigger === "design-test";
  try {
    const now = new Date();
    const weekKey = ukWeekKey(now);
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS weekly_roundup_control (
        week_key TEXT PRIMARY KEY,
        preview_sent_at TEXT,
        approved_at TEXT,
        sent_at TEXT,
        updated_at TEXT NOT NULL
      )
    `).run();
    const current = await env.DB.prepare("SELECT * FROM weekly_roundup_control WHERE week_key = ?").bind(weekKey).first();
    if (current?.preview_sent_at && !isDesignTest) return json({success:true,alreadyPreviewed:true,weekKey});
    const articlesResult = await env.DB.prepare(`
      SELECT id,slug,title,summary,content,category,image_url,created_at
      FROM articles
      WHERE status='published' AND created_at >= datetime('now','-7 days')
      ORDER BY created_at DESC LIMIT 20
    `).all();
    const articles = articlesResult.results || [];
    const siteUrl = String(env.PUBLIC_SITE_URL || "https://www.wfpundit.uk").replace(/\/$/,"");
    const token = isDesignTest ? "" : await approvalToken(weekKey,env);
    const approvalUrl = isDesignTest ? "" : siteUrl+"/api/weekly-roundup-approve?week="+encodeURIComponent(weekKey)+"&token="+encodeURIComponent(token);
    const html = buildWeeklyRoundupEmailHtml({
      articles,
      period: (() => {
        const monday = new Date(weekKey + "T12:00:00Z");
        const sunday = new Date(monday); sunday.setUTCDate(sunday.getUTCDate() - 7);
        const saturday = new Date(monday); saturday.setUTCDate(saturday.getUTCDate() - 1);
        const fmt = date => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long", year: "numeric" }).format(date);
        return "Coverage: Sunday " + fmt(sunday) + " – Saturday " + fmt(saturday);
      })(),
      siteUrl,
      mode: isDesignTest ? "design-test" : "preview",
      approvalUrl,
      feedbackHtml: buildFeedbackSection()
    });
    const response = await fetch("https://api.resend.com/emails",{
      method:"POST",
      headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json"},
      body:JSON.stringify({
        from:env.RESEND_NEWSLETTER_FROM_EMAIL||env.RESEND_FROM_EMAIL||"WF Pundit Newsletter <newsletter@wfpundit.uk>",
        to:["support@wfpundit.uk"],
        reply_to:"support@wfpundit.uk",
        subject:isDesignTest ? "DESIGN TEST: WF Pundit Weekly Roundup" : "REVIEW REQUIRED: WF Pundit Weekly Roundup",
        html,
        text:isDesignTest ? "WF Pundit weekly roundup design test. Sent only to support@wfpundit.uk. No approval action, no schedule change, and no subscriber delivery. Stories: "+articles.length : "Private WF Pundit admin preview. Not sent to subscribers. Stories: "+articles.length+". Review and approve here: "+approvalUrl+"\nIf you do not approve, no subscriber email will be sent."
      })
    });
    if (!response.ok) throw new Error("Resend preview email failed ("+response.status+"): "+(await response.text()).slice(0,400));
    if (!isDesignTest) {
      await env.DB.prepare(`
        INSERT INTO weekly_roundup_control (week_key,preview_sent_at,updated_at)
        VALUES (?,?,?)
        ON CONFLICT(week_key) DO UPDATE SET preview_sent_at=excluded.preview_sent_at,updated_at=excluded.updated_at
      `).bind(weekKey,now.toISOString(),now.toISOString()).run();
    }
    return json({success:true,previewSent:!isDesignTest,designTestSent:isDesignTest,weekKey,articles:articles.length,recipient:"support@wfpundit.uk"});
  } catch(error) {
    console.error("Weekly roundup preview failed:",error);
    return json({success:false,error:"The admin preview could not be sent."},500);
  }
}
