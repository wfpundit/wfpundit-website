import { json, validOrigin } from "./_auth.js";

function b64decode(value) {
  const base64=value.replace(/-/g,"+").replace(/_/g,"/");
  const binary=atob(base64+"=".repeat((4-base64.length%4)%4));
  return Uint8Array.from(binary,c=>c.charCodeAt(0));
}
async function verify(token,weekKey,env) {
  try {
    if (!env.WEEKLY_ROUNDUP_CRON_SECRET || typeof token!=="string" || token.length>2000) return false;
    const parts=token.split(".");
    if(parts.length!==2) return false;
    const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(env.WEEKLY_ROUNDUP_CRON_SECRET),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
    const valid=await crypto.subtle.verify("HMAC",key,b64decode(parts[1]),new TextEncoder().encode(parts[0]));
    if(!valid) return false;
    const payload=JSON.parse(new TextDecoder().decode(b64decode(parts[0])));
    return payload.weekKey===weekKey && Number.isFinite(payload.exp) && payload.exp>=Math.floor(Date.now()/1000);
  } catch { return false; }
}
function page(title,message,form="") {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | WF Pundit</title><style>body{margin:0;padding:22px;background:#f3f6fa;font-family:Arial,sans-serif;color:#172033;display:grid;place-items:center;min-height:100vh;box-sizing:border-box}main{max-width:500px;width:100%;background:#fff;padding:30px;border-radius:14px;box-sizing:border-box}p{line-height:1.7;color:#526078}button{background:#2878dc;color:#fff;border:0;border-radius:7px;padding:14px 20px;font-weight:bold;cursor:pointer}</style></head><body><main><strong style="font-size:20px">wf_pundit <span style="color:#2878dc">✓</span></strong><h1>${title}</h1><p>${message}</p>${form}<p style="font-size:12px;color:#718096">This approval is for the current weekly edition only.</p></main></body></html>`,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
}
export async function onRequestGet({request,env}) {
  const url=new URL(request.url);
  const weekKey=url.searchParams.get("week")||"";
  const token=url.searchParams.get("token")||"";
  if(!/^\d{4}-\d{2}-\d{2}$/.test(weekKey)||!await verify(token,weekKey,env)) return page("Link invalid or expired","This review link is invalid or has expired. Please use the latest preview email.");
  const form=`<form method="POST" action="/api/weekly-roundup-approve"><input type="hidden" name="week" value="${weekKey}"><input type="hidden" name="token" value="${token}"><button type="submit">CONFIRM APPROVAL</button></form>`;
  return page("Approve weekly roundup","Please confirm that you have reviewed the preview and want the subscriber email to be sent at 9:00 a.m. UK time.",form);
}
export async function onRequestPost({request,env}) {
  if(!validOrigin(request)) return page("Request not verified","Please open the approval link directly from your WF Pundit preview email.");
  let form;
  try { form=await request.formData(); } catch { return page("Invalid request","Please reopen the review link."); }
  const weekKey=String(form.get("week")||"");
  const token=String(form.get("token")||"");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(weekKey)||!await verify(token,weekKey,env)) return page("Link invalid or expired","This review link is invalid or has expired.");
  try {
    const row=await env.DB.prepare("SELECT preview_sent_at,sent_at FROM weekly_roundup_control WHERE week_key=?").bind(weekKey).first();
    if(!row?.preview_sent_at) return page("Preview not found","The preview for this edition has not been recorded.");
    if(row.sent_at) return page("Already sent","This weekly roundup has already been sent to subscribers.");
    const now=new Date().toISOString();
    await env.DB.prepare("UPDATE weekly_roundup_control SET approved_at=?,updated_at=? WHERE week_key=? AND sent_at IS NULL").bind(now,now,weekKey).run();
    return page("Approval recorded","Thank you. The subscriber roundup is approved and will be sent at the scheduled 9:00 a.m. UK time. If approval happens after the scheduled time, it will wait until the next scheduled run.");
  } catch(error) {
    console.error("Weekly roundup approval failed:",error);
    return page("Approval unavailable","We could not record your approval. Please try again.");
  }
}
