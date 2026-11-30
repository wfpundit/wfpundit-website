import { adminAuthorised, ensureAccountStatusColumn, ensureAccountCountryColumn, hashPassword, json, readJson, validOrigin } from "../_auth.js";

const DELETED_EMAIL = id => "deleted-account-" + id + "@deleted.wfpundit.invalid";

async function removePrivateAccountData(env, userId) {
  const statements = [
    ["DELETE FROM saved_articles WHERE user_id = ?", userId],
    ["DELETE FROM notification_preferences WHERE user_id = ?", userId],
    ["DELETE FROM reading_preferences WHERE user_id = ?", userId],
    ["DELETE FROM article_comment_reactions WHERE user_id = ?", userId],
    ["DELETE FROM notifications WHERE user_id = ?", userId],
    ["DELETE FROM reader_sessions WHERE user_id = ?", userId],
    ["DELETE FROM reader_password_resets WHERE user_id = ?", userId]
  ];
  for (const [sql, value] of statements) {
    try { await env.DB.prepare(sql).bind(value).run(); }
    catch (error) {
      // Some optional features may not have created their tables yet.
      const message = String(error?.message || error).toLowerCase();
      if (!message.includes("no such table")) throw error;
    }
  }
}

export async function onRequestGet({ request, env }) {
  if (!(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Administrator access required." }, 403);
  }
  try {
    await ensureAccountStatusColumn(env);
    await ensureAccountCountryColumn(env);
    const adminEmail = String(env.SITE_ADMIN_EMAIL || "").trim().toLowerCase();
    const result = await env.DB.prepare(`
      SELECT id, email, display_name, email_verified_at, created_at, country_code,
             COALESCE(is_active, 1) AS is_active
      FROM reader_accounts
      WHERE email NOT LIKE 'deleted-account-%@deleted.wfpundit.invalid'
        AND (? = '' OR lower(email) != ?)
      ORDER BY created_at DESC
      LIMIT 500
    `).bind(adminEmail, adminEmail).all();
    return json({ success: true, users: result.results || [] });
  } catch (error) {
    console.error("Admin reader list failed:", error);
    return json({ success: false, error: "Unable to load reader accounts." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!validOrigin(request) || !(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Administrator access required." }, 403);
  }
  let body;
  try { body = await readJson(request); }
  catch { return json({ success: false, error: "Please submit the request again." }, 400); }

  const userId = Number(body.userId);
  const action = String(body.action || "");
  if (!Number.isSafeInteger(userId) || userId < 1) {
    return json({ success: false, error: "A valid reader account is required." }, 400);
  }
  if (!["reset_password", "deactivate", "reactivate", "delete"].includes(action)) {
    return json({ success: false, error: "Invalid account-management action." }, 400);
  }

  try {
    await ensureAccountStatusColumn(env);
    const user = await env.DB.prepare(`
      SELECT id, email, display_name, COALESCE(is_active, 1) AS is_active
      FROM reader_accounts WHERE id = ? LIMIT 1
    `).bind(userId).first();
    if (!user || String(user.email).endsWith("@deleted.wfpundit.invalid")) {
      return json({ success: false, error: "Reader account not found." }, 404);
    }

    if (action === "reset_password") {
      const resetResponse = await fetch(new URL("/api/request-password-reset", request.url), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Origin": new URL(request.url).origin
        },
        body: JSON.stringify({ email: user.email })
      });
      const resetResult = await resetResponse.json().catch(() => ({}));
      if (!resetResponse.ok || !resetResult.success) {
        return json({ success: false, error: "The password-reset email could not be requested. Please try again." }, 502);
      }
      return json({ success: true, message: "A password-reset link has been requested for " + user.email + "." });
    }

    if (action === "deactivate") {
      await env.DB.prepare("UPDATE reader_accounts SET is_active = 0 WHERE id = ?").bind(userId).run();
      await env.DB.prepare("DELETE FROM reader_sessions WHERE user_id = ?").bind(userId).run();
      return json({ success: true, message: "The account has been deactivated. Existing sessions have been signed out." });
    }

    if (action === "reactivate") {
      await env.DB.prepare("UPDATE reader_accounts SET is_active = 1 WHERE id = ?").bind(userId).run();
      return json({ success: true, message: "The account has been reactivated." });
    }

    // Preserve public conversation history. The reader row remains as an
    // anonymised author record so existing comments display "Deleted account".
    await removePrivateAccountData(env, userId);
    const replacementPassword = await hashPassword(Array.from(crypto.getRandomValues(new Uint8Array(48))).map(x => x.toString(16).padStart(2, "0")).join(""));
    await env.DB.prepare(`
      UPDATE reader_accounts
      SET email = ?, display_name = 'Deleted account', password_hash = ?,
          google_sub = NULL, email_verified_at = NULL, is_active = 0
      WHERE id = ?
    `).bind(DELETED_EMAIL(userId), replacementPassword, userId).run();

    return json({ success: true, message: "The account has been anonymised and deactivated. Existing comments remain under “Deleted account”." });
  } catch (error) {
    console.error("Admin reader account action failed:", error);
    return json({ success: false, error: "Unable to complete this account action." }, 500);
  }
}
