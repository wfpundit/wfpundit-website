import { json } from "./_auth.js";
import { buildFeedbackSection } from "./_email-feedback.js";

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
      SELECT id,title,summary,content,category,created_at
      FROM articles
      WHERE status='published' AND created_at >= datetime('now','-7 days')
      ORDER BY created_at DESC LIMIT 20
    `).all();
    const articles = articlesResult.results || [];
    const siteUrl = String(env.PUBLIC_SITE_URL || "https://www.wfpundit.uk").replace(/\/$/,"");
    const token = isDesignTest ? "" : await approvalToken(weekKey,env);
    const approvalUrl = isDesignTest ? "" : siteUrl+"/api/weekly-roundup-approve?week="+encodeURIComponent(weekKey)+"&token="+encodeURIComponent(token);
    const rows = articles.length ? articles.map(a=>`
      <tr><td style="padding:16px 0;border-bottom:1px solid #e6ebf2">
        <div style="font-size:10px;text-transform:uppercase;letter-spacing:1px;color:#2878dc;font-weight:bold">${esc(a.category||"Women's Football")}</div>
        <h3 style="margin:6px 0;color:#172033;font-size:17px">${esc(a.title||"Women's football story")}</h3>
        <p style="margin:0;color:#526078;font-size:13px;line-height:1.65">${esc(summary(a))}</p>
      </td></tr>`).join("") : '<tr><td style="padding:18px 0;color:#526078">No published stories were found in the last seven days. No subscriber email will be sent for an empty roundup.</td></tr>';
    const html = `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#eef3f9;font-family:Arial,Helvetica,sans-serif;color:#172033">
      <main style="max-width:640px;margin:auto;background:#fff;border:1px solid #e1e8f1;padding:30px 28px;border-radius:18px;box-shadow:0 12px 35px rgba(20,40,70,.08)">
      <div style="font-size:22px;font-weight:900;letter-spacing:-.5px">wf_pundit <span style="color:#2878dc">✓</span></div>
      <div style="margin:22px 0;padding:27px 24px;background:linear-gradient(125deg,#102b4d,#10213a 62%,#173b66);color:#fff;border-radius:14px">
      <div style="font-size:10px;letter-spacing:2px;color:#8edcf5;font-weight:800">${isDesignTest ? "DESIGN TEST · NO APPROVAL ACTION" : "ADMIN REVIEW · NOT SENT TO SUBSCRIBERS"}</div>
      <h1 style="font-size:27px;line-height:1.2;letter-spacing:-.5px;margin:11px 0">Weekly Women's Football Roundup</h1>
      <p style="margin:0;color:#d5e2f3">${isDesignTest ? "A test of the updated email design. No approval action is attached." : "Review this edition before the scheduled 9:00 a.m. UK send."}</p></div>
      <p style="font-size:14px;line-height:1.7;color:#526078">${isDesignTest ? "This is a design-only test sent to the WF Pundit support inbox. It does not change this week’s preview status or send anything to subscribers." : "This private preview is for WF Pundit review only. It has not been sent to subscribers."}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
      ${isDesignTest ? "" : `<div style="margin:26px 0 12px;text-align:center"><a href="${esc(approvalUrl)}" style="display:inline-block;background:linear-gradient(110deg,#1b9fc5,#1769e8);color:#fff;text-decoration:none;padding:14px 24px;border-radius:9px;font-weight:800;letter-spacing:.3px">REVIEW & APPROVE THIS EDITION</a></div>
      <p style="font-size:12px;line-height:1.6;color:#718096;text-align:center">Opening the link will not send anything. You must confirm approval on the page. If you do not approve, no subscriber email will be sent.</p>`}
      ${buildFeedbackSection()}
      <p style="font-size:12px;color:#718096">WF Pundit · support@wfpundit.uk</p>
      </main></body></html>`;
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
