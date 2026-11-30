import { createSession, ensureAccountStatusColumn, ensureAccountCountryColumn, countryCodeFromRequest, json, readJson, validOrigin, verifyPassword } from "./_auth.js";

export async function onRequestPost({ request, env }) {
  if (!validOrigin(request)) {
    return json({ success: false, error: "Request could not be verified." }, 403);
  }

  let data;
  try {
    data = await readJson(request);
  } catch {
    return json({ success: false, error: "Please submit the form again." }, 400);
  }

  const email = String(data.email || "").trim().toLowerCase();
  const password = typeof data.password === "string" ? data.password : "";

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ success: false, error: "Enter a valid email address." }, 400);
  }

  if (!password || password.length > 128) {
    return json({ success: false, error: "Check your email and password." }, 400);
  }

  try {
    await ensureAccountStatusColumn(env);
    await ensureAccountCountryColumn(env);
    const user = await env.DB.prepare(`
      SELECT id, email, display_name, password_hash, is_active
      FROM reader_accounts
      WHERE email = ?
      LIMIT 1
    `).bind(email).first();

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return json({ success: false, error: "Incorrect email or password." }, 401);
    }

    if (Number(user.is_active) === 0) {
      return json({ success: false, error: "This account is temporarily deactivated. Please contact support@wfpundit.uk." }, 403);
    }

    const countryCode = countryCodeFromRequest(request);
    if (countryCode) {
      await env.DB.prepare("UPDATE reader_accounts SET country_code = ? WHERE id = ? AND (country_code IS NULL OR country_code = '')")
        .bind(countryCode, user.id).run();
    }

    const session = await createSession(user.id, env);

    return json({
      success: true,
      message: "Login successful.",
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name
      }
    }, 200, { "Set-Cookie": session.cookie });

  } catch (error) {
    console.error("Reader login error:", error);
    return json({
      success: false,
      error: "We couldn't log you in right now. Please try again."
    }, 500);
  }
}
