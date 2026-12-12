import { adminAuthorised, json } from "../_auth.js";

export async function onRequestGet({ request, env }) {
  if (!(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Administrator access required." }, 403);
  }

  if (!env.DB) {
    return json({ success: false, error: "Secure storage is unavailable." }, 503);
  }

  try {
    const row = await env.DB.prepare(`
      SELECT expires_at, scope, connected_at, updated_at,
             CASE
               WHEN length(access_token_enc) > 20 AND length(refresh_token_enc) > 20
               THEN 1 ELSE 0
             END AS tokens_present
      FROM myhappr_oauth_tokens
      WHERE id = 1
      LIMIT 1
    `).first();

    if (!row || !row.tokens_present) {
      return json({
        success: true,
        connected: false,
        status: "not_connected",
        message: "No complete MyHappr connection is stored."
      });
    }

    return json({
      success: true,
      connected: true,
      status: "connected",
      expiresAt: row.expires_at,
      scopes: row.scope || "",
      connectedAt: row.connected_at,
      updatedAt: row.updated_at
    });
  } catch (error) {
    console.error("MyHappr status check failed:", String(error?.message || error).slice(0, 160));
    return json({
      success: false,
      error: "Unable to verify the MyHappr connection. Check the production database migration."
    }, 500);
  }
}
