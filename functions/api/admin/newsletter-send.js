import { adminAuthorised } from "../_auth.js";
import { ensureNewsletterSubscribersTable } from "../_newsletter.js";


function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}


function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function escapeMessageText(value) {
  const placeholders = [];
  const protectedText = String(value || "").replace(
    /\{\{\s*contact\.FIRSTNAME\|default:"there"\s*\}\}/g,
    match => {
      const marker = "WFCONTACTFIRSTNAME" + placeholders.length + "TOKEN";
      placeholders.push(match);
      return marker;
    }
  );

  let escaped = escapeHtml(protectedText);

  placeholders.forEach((placeholder, index) => {
    escaped = escaped.replace(
      "WFCONTACTFIRSTNAME" + index + "TOKEN",
      placeholder
    );
  });

  return escaped;
}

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

// Converts unlimited [link text](https://example.com) links
// into safe clickable email links.
function messageToHtml(message) {
  const lines = String(message || "").split(/\r?\n/);

  return lines.map(line => {
    if (!line) return "&nbsp;";

    const linkPattern = /\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g;

    let result = "";
    let lastIndex = 0;
    let match;

    while ((match = linkPattern.exec(line)) !== null) {
      result += escapeMessageText(line.slice(lastIndex, match.index));

      const label = match[1].trim();
      const safeUrl = getSafeHttpsUrl(match[2]);

      if (label && safeUrl) {
        result +=
          '<a href="' + escapeHtml(safeUrl) +
          '" target="_blank" rel="noopener noreferrer" ' +
          'style="color:#2878dc;text-decoration:underline">' +
          escapeMessageText(label) +
          '</a>';
      } else {
        result += escapeMessageText(match[0]);
      }

      lastIndex = linkPattern.lastIndex;
    }

    result += escapeMessageText(line.slice(lastIndex));

    return result;
  }).join("<br>");
}

function buildEmailHtml(message, buttons, template, musicUrl, videoUrl) {
  const buttonHtml = buttons.map(button =>
    '<div style="margin:12px 0;text-align:center"><a href="' + escapeHtml(button.url) + '" style="display:inline-block;padding:13px 22px;background:#2878dc;color:#ffffff;text-decoration:none;font-family:Arial,sans-serif;font-size:14px;font-weight:bold;border-radius:7px">' +
    escapeHtml(button.text) + '</a></div>'
  ).join("");

  const christmas = template === "christmas";
  const newyear = template === "newyear";
  const nativityImage = "https://cdn.pixabay.com/photo/2018/12/20/10/53/living-nativity-3885689_1280.jpg";
  const santaImage = "https://commons.wikimedia.org/wiki/Special:FilePath/Santa_Claus_for_Christmas.jpg";
  const christmasVideoThumb = "https://img.youtube.com/vi/yUXaagRUluU/hqdefault.jpg";
  const mediaHtml = christmas
    ? '<style>@keyframes wfTwinkle{0%,100%{opacity:.35}50%{opacity:1}}.wf-star{animation:wfTwinkle 2s ease-in-out infinite;color:#ffe3a0;text-shadow:0 0 10px #f2c45d}</style>' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border:1px solid #d8b76d;border-radius:14px;overflow:hidden;background:#091a31;color:#fff">' +
      '<tr><td align="center" style="padding:22px 16px 18px;background:radial-gradient(circle at 12% 20%,#30466a 0,transparent 35%),linear-gradient(135deg,#07172d,#173653 60%,#3b202c)">' +
      '<div style="font-family:Arial,sans-serif;font-size:10px;font-weight:bold;letter-spacing:3px;color:#f6d994">WF PUNDIT · CHRISTMAS 2026</div>' +
      '<div style="font-family:Georgia,serif;font-size:30px;line-height:1.15;font-weight:bold;margin:13px 0 8px;color:#fff">A season of joy<br>and togetherness</div>' +
      '<div style="font-family:Arial,sans-serif;font-size:12px;color:#f4e9d4">Warm wishes from our newsroom to you</div>' +
      '<div style="margin-top:12px;color:#f6d994;font-size:16px"><span class="wf-star">✦</span>　✧　<span class="wf-star">✦</span></div></td></tr>' +
      '<tr><td background="' + nativityImage + '" bgcolor="#39204f" style="background-color:#39204f;background-image:linear-gradient(rgba(54,28,78,.58),rgba(38,18,61,.76)),url(' + nativityImage + ');background-position:center;background-size:cover;padding:38px 18px;text-align:center">' +
      '<div style="font-family:Arial,sans-serif;font-size:11px;font-weight:bold;letter-spacing:4px;color:#ffe3a0;text-shadow:0 2px 8px #000">GIVING THANKS</div>' +
      '<div style="max-width:430px;margin:14px auto 0;font-family:Georgia,serif;font-size:23px;line-height:1.4;color:#fff;text-shadow:0 2px 9px #000">The birth of Jesus brought joy, hope and peace to the world. May that same joy fill your home this Christmas. Wishing you and your loved ones a blessed and beautiful Christmas.</div>' +
      '<div style="margin-top:19px;color:#f8d98c;font-size:17px;letter-spacing:4px;text-shadow:0 0 12px #e6b94e">✦　✧　✷　·　✦　✧　✷　·　✦　✧</div></td></tr>' +
      '<tr><td style="padding:12px 12px 0;background:#0b1d35"><img src="' + santaImage + '" alt="Father Christmas" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:1px solid #b58a3b;border-radius:9px"></td></tr>' +
      '<tr><td align="center" style="padding:17px 12px 20px;background:#0b1d35;color:#f7e8c5;font-family:Arial,sans-serif;font-size:12px">Thank you for being part of the WF Pundit community. We wish you a blessed Christmas. ✨<div style="margin-top:10px;color:#f5d98b;font-size:17px;text-shadow:0 0 10px #e5bd66">✦　✧　✦　✧　✦</div></td></tr></table>' +
      '<div style="text-align:center;margin:0 0 22px">' +
      (musicUrl ? '<a href="' + escapeHtml(musicUrl) + '" style="display:inline-block;margin:5px;padding:12px 16px;border-radius:8px;background:#a77a24;color:#fff;text-decoration:none;font-weight:bold;font-size:13px">♫ Listen to Joy to the World</a>' : '') +
      (videoUrl ? '<a href="' + escapeHtml(videoUrl) + '" target="_blank" rel="noopener noreferrer" style="display:block;max-width:440px;margin:14px auto 5px;text-decoration:none;color:#fff"><img src="' + christmasVideoThumb + '" alt="Watch Joy to the World — One Voice Children’s Choir" width="440" style="display:block;width:100%;max-width:440px;height:auto;border:1px solid #d8b76d;border-radius:10px"><span style="display:inline-block;margin-top:9px;padding:11px 16px;border-radius:8px;background:#9d3445;color:#fff;font-weight:bold;font-size:13px">▶ Watch Joy to the World music video</span></a>' : '') + '</div>'
    : newyear
      ? '<style>@keyframes wfNewYearTwinkle{0%,100%{opacity:.3;text-shadow:0 0 4px #f8d98c}50%{opacity:1;text-shadow:0 0 10px #ffe7a8,0 0 22px #e7b94e}}.wf-ny-star{display:inline-block;color:#ffe7a8;animation:wfNewYearTwinkle 2.2s ease-in-out infinite}.wf-ny-star:nth-child(2n){animation-delay:.6s}.wf-ny-star:nth-child(3n){animation-delay:1.1s}</style>' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border:1px solid #d9b96e;border-radius:14px;overflow:hidden;background:#08172f;color:#fff"><tr><td align="center" style="position:relative;padding:34px 16px 28px;background:radial-gradient(circle at 15% 18%,rgba(255,222,151,.24),transparent 22%),radial-gradient(circle at 85% 20%,rgba(255,255,255,.17),transparent 20%),radial-gradient(circle at 50% 50%,#203e70,#102448 58%,#241a3e)">' +
      '<div style="font-size:10px;letter-spacing:3px;font-weight:bold;color:#f5d98b">WF PUNDIT PRESENTS</div><div style="font-family:Georgia,serif;font-size:39px;line-height:1.1;font-weight:bold;margin:17px 0 9px;color:#fff;text-shadow:0 0 18px #d6ac59">HELLO, 2027!</div>' +
      '<div style="font-size:25px;line-height:2.1;color:#ffe7a8;letter-spacing:2px"><span class="wf-ny-star">✷</span>　<span class="wf-ny-star">✦</span>　<span class="wf-ny-star">✺</span>　<span class="wf-ny-star">✧</span>　<span class="wf-ny-star">✷</span>　<span class="wf-ny-star">✦</span>　<span class="wf-ny-star">✺</span>　<span class="wf-ny-star">✧</span>　<span class="wf-ny-star">✷</span>　<span class="wf-ny-star">✦</span>　<span class="wf-ny-star">✺</span></div><div style="margin-top:9px;font-size:15px;letter-spacing:5px;color:#f9df9c;text-shadow:0 0 12px #e7b94e">✦　✧　✷　✺　✦　✧　✷</div>' +
      '<div style="font-size:14px;color:#fff0d0;margin-top:8px">A new year. New stories. More women’s football.</div><div style="font-size:12px;color:#d9e4f5;margin-top:17px">Thank you for being part of our community.</div>' +
      '<div style="margin-top:25px;font-size:9px;font-weight:bold;letter-spacing:3px;color:#f5d98b">A BRIGHT NEW YEAR AWAITS</div></td></tr></table>' +
      (musicUrl ? '<div style="text-align:center;margin:0 0 22px"><a href="' + escapeHtml(musicUrl) + '" style="display:inline-block;padding:12px 17px;border-radius:8px;background:#a77a24;color:#fff;text-decoration:none;font-weight:bold;font-size:13px">♫ Listen to Auld Lang Syne</a></div>' : '')
      : "";

  return [
    '<!DOCTYPE html><html lang="en">',
    '<body style="margin:0;padding:24px 12px;background:#f3f6fa;font-family:Arial,sans-serif;color:#172033">',
    '<main style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e5eaf1;border-radius:12px;padding:28px">',
    '<div style="font-size:19px;font-weight:900;letter-spacing:-.3px;color:#172033">wf_pundit <span style="display:inline-block;background:#2878dc;color:#fff;border-radius:50%;width:17px;height:17px;line-height:17px;text-align:center;font-size:11px">✓</span></div>',
    '<div style="height:3px;width:42px;background:#2878dc;margin:18px 0 24px"></div>',
    mediaHtml,
    '<div style="font-size:15px;line-height:1.85;color:#344256;overflow-wrap:anywhere">' + messageToHtml(message) + '</div>',
    buttons.length ? '<div style="margin:20px 0 8px">' + buttonHtml + '</div>' : '',
    '<div style="border-top:1px solid #e5eaf1;margin-top:28px;padding-top:18px;color:#718096;font-size:12px;line-height:1.7"><strong style="color:#172033">WF Pundit</strong><br>Women&#39;s football. Every story matters.</div>',
    '<section style="margin-top:20px;padding:17px 18px;background:#f4f8fd;border:1px solid #e5edf7;border-radius:9px;color:#344256;font-family:Arial,sans-serif"><h3 style="margin:0 0 8px;color:#172033;font-size:15px">Help us make WF Pundit better.</h3><p style="margin:0 0 9px;font-size:13px;line-height:1.7">Have a suggestion, spotted something we could improve, or have an idea for a story you&#39;d like us to cover? We&#39;d love to hear from you.</p><p style="margin:0 0 8px;font-size:13px;line-height:1.7">Share your thoughts with us at <a href="mailto:support@wfpundit.uk" style="color:#2878dc;font-weight:bold">support@wfpundit.uk</a>.</p><p style="margin:0;color:#718096;font-size:11px;line-height:1.6">Your feedback helps us deliver better women&#39;s football coverage.</p></section>',
    '<div style="margin-top:22px;padding-top:14px;border-top:1px solid #e5eaf1;text-align:center;font-size:12px;color:#718096"><a href="{{ unsubscribe }}" style="color:#2878dc;text-decoration:underline">Unsubscribe from WF Pundit newsletter</a></div>',
    '</main></body></html>'
  ].join("");
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/g, "");
}

async function createUnsubscribeToken(email, env) {
  const secret = env.NEWSLETTER_UNSUBSCRIBE_SECRET || env.BREVO_API_KEY;
  if (!secret) throw new Error("Newsletter unsubscribe signing is not configured.");
  const payload = base64Url(new TextEncoder().encode(JSON.stringify({
    email,
    exp: Math.floor(Date.now() / 1000) + 31536000
  })));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return payload + "." + base64Url(new Uint8Array(signature));
}

function personaliseMessage(value, firstName) {
  return String(value || "").replace(
    /\\{\\{\\s*contact\\.FIRSTNAME\\|default:"there"\\s*\\}\\}/gi,
    firstName || "there"
  );
}

export async function onRequestPost({ request, env }) {
  if (!(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Unauthorised." }, 401);
  }

  const origin = request.headers.get("Origin");
  if (origin) {
    try {
      if (new URL(origin).origin !== new URL(request.url).origin) {
        return json({ success: false, error: "Request could not be verified." }, 403);
      }
    } catch {
      return json({ success: false, error: "Request could not be verified." }, 403);
    }
  }

  if (!env.RESEND_API_KEY) {
    return json({ success: false, error: "Newsletter sending is not configured. Check RESEND_API_KEY." }, 500);
  }

  let data;
  try {
    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 26000) {
      return json({ success: false, error: "The newsletter message is too large." }, 413);
    }
    data = await request.json();
  } catch {
    return json({ success: false, error: "Please enter a valid newsletter message." }, 400);
  }

  const subject = String(data.subject || "").trim();
  const message = String(data.message || "").trim();
  const template = ["christmas", "newyear"].includes(String(data.template || "")) ? String(data.template) : "standard";
  const musicUrl = data.musicUrl ? getSafeHttpsUrl(data.musicUrl) : "";
  const videoUrl = data.videoUrl ? getSafeHttpsUrl(data.videoUrl) : "";
  if (data.musicUrl && !musicUrl) return json({ success: false, error: "The music link must be a valid HTTPS URL." }, 400);
  if (data.videoUrl && !videoUrl) return json({ success: false, error: "The video link must be a valid HTTPS URL." }, 400);

  const testOnly = data.testOnly === true;
  const testEmail = String(data.testEmail || "").trim().toLowerCase();
  if (testOnly && (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(testEmail) || testEmail.length > 254)) {
    return json({ success: false, error: "Enter a valid email address for the test message." }, 400);
  }

  const rawScheduledAt = data.scheduledAt == null ? "" : String(data.scheduledAt).trim();
  let scheduledAt = null;
  if (rawScheduledAt) {
    const hasTimezone = /T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,3})?(?:Z|[+-]\\d{2}:\\d{2})$/.test(rawScheduledAt);
    const parsedSchedule = new Date(rawScheduledAt);
    if (!hasTimezone || Number.isNaN(parsedSchedule.getTime()) || parsedSchedule.getTime() <= Date.now()) {
      return json({ success: false, error: "Choose a valid future schedule date and time, including its timezone." }, 400);
    }
    scheduledAt = parsedSchedule.toISOString();
  }

  const rawButtons = data.buttons === undefined ? [] : data.buttons;
  if (!Array.isArray(rawButtons) || rawButtons.length > 3) {
    return json({ success: false, error: "You can add a maximum of three newsletter buttons." }, 400);
  }
  const buttons = [];
  for (let i = 0; i < rawButtons.length; i++) {
    const item = rawButtons[i] || {};
    const buttonText = String(item.text || "").trim();
    const buttonUrl = String(item.url || "").trim();
    if (!buttonText || !buttonUrl || buttonText.length > 40 || buttonUrl.length > 2048) {
      return json({ success: false, error: "Each button needs text (up to 40 characters) and a valid link." }, 400);
    }
    const safeUrl = getSafeHttpsUrl(buttonUrl);
    if (!safeUrl) return json({ success: false, error: "Button " + (i + 1) + " must have a valid HTTPS link." }, 400);
    buttons.push({ text: buttonText, url: safeUrl });
  }

  if (subject.length < 3 || subject.length > 150) {
    return json({ success: false, error: "The subject must be between 3 and 150 characters." }, 400);
  }
  if (message.length < 5 || message.length > 15000) {
    return json({ success: false, error: "The message must be between 5 and 15,000 characters." }, 400);
  }

  try {
    let recipients;
    if (testOnly) {
      recipients = [{ email: testEmail, first_name: "WF Pundit Test" }];
    } else {
      if (!env.DB) return json({ success: false, error: "Subscriber database is not configured." }, 500);
      await ensureNewsletterSubscribersTable(env);
      const result = await env.DB.prepare(`
        SELECT email, first_name
        FROM newsletter_subscribers
        WHERE status = 'active'
        ORDER BY id ASC
        LIMIT 2000
      `).all();
      recipients = result.results || [];
      if (!recipients.length) {
        return json({ success: false, error: "There are no active newsletter subscribers to send to." }, 400);
      }
    }

    const siteUrl = String(env.PUBLIC_SITE_URL || "https://www.wfpundit.uk").replace(/\\/$/, "");
    let sent = 0;
    const failures = [];

    for (const recipient of recipients) {
      const email = String(recipient.email || "").trim().toLowerCase();
      if (!email) continue;
      const firstName = String(recipient.first_name || "").trim().split(/\\s+/)[0] || "there";
      const token = await createUnsubscribeToken(email, env);
      const unsubscribeUrl = siteUrl + "/api/newsletter-unsubscribe?token=" + encodeURIComponent(token);
      const personalised = personaliseMessage(message, firstName);
      const html = buildEmailHtml(personalised, buttons, template, musicUrl, videoUrl)
        .replace(/\\{\\{\\s*unsubscribe\\s*\\}\\}/gi, escapeHtml(unsubscribeUrl));
      const text = personalised.replace(/\\[([^\\]]+)\\]\\((https:\\/\\/[^)\\s]+)\\)/g, "$1 ($2)") +
        "\\n\\nUnsubscribe from WF Pundit: " + unsubscribeUrl;

      const payload = {
        from: env.RESEND_NEWSLETTER_FROM_EMAIL || "WF Pundit Newsletter <newsletter@wfpundit.uk>",
        to: [email],
        reply_to: "support@wfpundit.uk",
        subject,
        html,
        text,
        ...(scheduledAt ? { scheduled_at: scheduledAt } : {})
      };

      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + env.RESEND_API_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const detail = (await response.text()).slice(0, 400);
        failures.push({ email, error: "Resend rejected the email (" + response.status + "): " + detail });
      } else {
        sent++;
      }
    }

    return json({
      success: failures.length === 0,
      testOnly,
      scheduled: Boolean(scheduledAt),
      scheduledAt,
      recipients: recipients.length,
      sent,
      failed: failures.length,
      failures: failures.slice(0, 20),
      message: testOnly
        ? "Test email sent only to the address you specified. Subscribers were not contacted."
        : scheduledAt
          ? "Newsletter emails have been scheduled through Resend."
          : "Newsletter emails have been submitted through Resend."
    }, failures.length ? 207 : 200);

  } catch (error) {
    console.error("Admin newsletter send failed:", error);
    return json({ success: false, error: "The newsletter could not be sent through Resend. Check the sending configuration before retrying." }, 502);
  }
}
