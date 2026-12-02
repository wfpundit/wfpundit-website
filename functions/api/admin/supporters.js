import { adminAuthorised, json, readJson, validOrigin } from "../_auth.js";

async function ensureSupporterTables(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS support_contributions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supporter_name TEXT NOT NULL,
      public_name TEXT NOT NULL,
      country_name TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      message TEXT NOT NULL DEFAULT '',
      is_anonymous INTEGER NOT NULL DEFAULT 0,
      is_public INTEGER NOT NULL DEFAULT 1,
      is_confirmed INTEGER NOT NULL DEFAULT 0,
      notification_amount_style TEXT NOT NULL DEFAULT 'masked',
      created_at TEXT NOT NULL,
      confirmed_at TEXT NOT NULL
    )
  `).run();

  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS support_admin_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contribution_id INTEGER NOT NULL UNIQUE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL,
      read_at TEXT,
      FOREIGN KEY (contribution_id) REFERENCES support_contributions(id)
    )
  `).run();

  await env.DB.prepare(`
    CREATE INDEX IF NOT EXISTS support_contributions_public_recent
    ON support_contributions(is_confirmed, is_public, created_at DESC)
  `).run();

  await env.DB.prepare(`
    CREATE INDEX IF NOT EXISTS support_admin_notifications_unread
    ON support_admin_notifications(read_at, created_at DESC)
  `).run();
}

function cleanText(value, max) {
  return String(value ?? "").replace(/[<>\u0000-\u001f]/g, "").trim().slice(0, max);
}

function maskName(value) {
  const chars = Array.from(value.trim());
  if (!chars.length) return "Anonymous supporter";
  if (chars.length === 1) return chars[0] + "***";
  if (chars.length === 2) return chars[0] + "***";
  return chars[0] + "***" + chars[chars.length - 1];
}

function money(amountMinor, currency) {
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(amountMinor / 100);
  } catch {
    return currency + " " + (amountMinor / 100).toFixed(2);
  }
}

function notificationAmount(style, amountMinor, currency) {
  if (style === "none") return "";
  if (style === "full") return " Donated " + money(amountMinor, currency) + " to support WF Pundit.";
  let symbol = currency + " ";
  try {
    symbol = new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 0 })
      .formatToParts(0).find(part => part.type === "currency")?.value || symbol;
  } catch {}
  return " Donated " + symbol + "*** to support WF Pundit.";
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ success: false, error: "Support records are unavailable." }, 503);
  if (!(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Administrator access required." }, 403);
  }

  try {
    await ensureSupporterTables(env);
    const [contributions, notifications, unread] = await Promise.all([
      env.DB.prepare(`
        SELECT id, supporter_name, public_name, country_name, amount_minor,
               currency, message, is_anonymous, is_public, is_confirmed,
               notification_amount_style, created_at, confirmed_at
        FROM support_contributions
        ORDER BY created_at DESC, id DESC
        LIMIT 100
      `).all(),
      env.DB.prepare(`
        SELECT id, contribution_id, title, message, created_at, read_at
        FROM support_admin_notifications
        ORDER BY created_at DESC, id DESC
        LIMIT 50
      `).all(),
      env.DB.prepare(`
        SELECT COUNT(*) AS total
        FROM support_admin_notifications
        WHERE read_at IS NULL
      `).first()
    ]);

    return json({
      success: true,
      contributions: contributions.results || [],
      notifications: notifications.results || [],
      unread_count: Number(unread?.total || 0)
    });
  } catch (error) {
    console.error("Admin supporter records could not be loaded:", error);
    return json({ success: false, error: "Unable to load supporter records." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ success: false, error: "Support records are unavailable." }, 503);
  if (!validOrigin(request) || !(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Administrator access required." }, 403);
  }

  let body;
  try {
    body = await readJson(request);
  } catch {
    return json({ success: false, error: "Please submit the request again." }, 400);
  }

  try {
    await ensureSupporterTables(env);
    const action = String(body.action || "");

    if (action === "mark_read" || action === "mark_all_read") {
      const now = new Date().toISOString();
      if (action === "mark_all_read") {
        await env.DB.prepare(`
          UPDATE support_admin_notifications SET read_at = ?
          WHERE read_at IS NULL
        `).bind(now).run();
      } else {
        const id = Number(body.id);
        if (!Number.isSafeInteger(id) || id < 1) {
          return json({ success: false, error: "A valid notification is required." }, 400);
        }
        await env.DB.prepare(`
          UPDATE support_admin_notifications SET read_at = ?
          WHERE id = ? AND read_at IS NULL
        `).bind(now, id).run();
      }
      return json({ success: true, message: "Notification status updated." });
    }

    if (action !== "add") {
      return json({ success: false, error: "Invalid supporter action." }, 400);
    }

    const supporterName = cleanText(body.supporterName, 80);
    const countryName = cleanText(body.countryName, 80);
    const currency = String(body.currency || "").trim().toUpperCase();
    const amount = Number(body.amount);
    const message = cleanText(body.message, 180);
    const anonymous = body.anonymous === true;
    const isPublic = body.showPublicly === true;
    const confirmed = body.confirmed === true;
    const amountStyle = ["masked", "full", "none"].includes(body.notificationAmountStyle)
      ? body.notificationAmountStyle
      : "masked";

    if (!supporterName || !countryName) {
      return json({ success: false, error: "Enter the supporter name and country." }, 400);
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      return json({ success: false, error: "Choose a valid three-letter currency code." }, 400);
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) {
      return json({ success: false, error: "Enter a valid contribution amount." }, 400);
    }
    if (!confirmed) {
      return json({ success: false, error: "Confirm that the contribution has genuinely been received before adding it." }, 400);
    }

    const amountMinor = Math.round(amount * 100);
    const now = new Date().toISOString();
    const publicName = anonymous ? "Anonymous supporter" : maskName(supporterName);
    const notificationMessage =
      publicName + " · " + countryName + " —" +
      notificationAmount(amountStyle, amountMinor, currency);

    const inserted = await env.DB.prepare(`
      INSERT INTO support_contributions (
        supporter_name, public_name, country_name, amount_minor, currency,
        message, is_anonymous, is_public, is_confirmed,
        notification_amount_style, created_at, confirmed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `).bind(
      supporterName,
      publicName,
      countryName,
      amountMinor,
      currency,
      message,
      anonymous ? 1 : 0,
      isPublic ? 1 : 0,
      amountStyle,
      now,
      now
    ).run();

    const contributionId = Number(inserted.meta?.last_row_id || 0);
    if (!contributionId) {
      throw new Error("The supporter record could not be saved.");
    }

    await env.DB.prepare(`
      INSERT INTO support_admin_notifications (
        contribution_id, title, message, created_at
      ) VALUES (?, ?, ?, ?)
    `).bind(
      contributionId,
      "New supporter contribution",
      notificationMessage,
      now
    ).run();

    return json({
      success: true,
      contributionId,
      message: "The confirmed supporter contribution has been added."
    });
  } catch (error) {
    console.error("Admin supporter action failed:", error);
    return json({ success: false, error: "Unable to save this supporter contribution." }, 500);
  }
}
