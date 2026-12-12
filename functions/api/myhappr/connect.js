import { adminAuthorised, json } from "../_auth.js";

const CALLBACK_URI = "https://www.wfpundit.uk/api/myhappr/callback";
const AUTHORIZE_URL = "https://myhappr.com/oauth/authorize";
const SCOPES = ["profile:read", "email:read", "supporters:read", "notifications:read"];

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export async function onRequestGet({ request, env }) {
  if (!(await adminAuthorised(request, env))) {
    return json({ success: false, error: "Administrator access required." }, 403);
  }

  if (!env.MYHAPPR_CLIENT_ID || !env.MYHAPPR_CLIENT_SECRET || !env.MYHAPPR_TOKEN_ENCRYPTION_KEY) {
    return json({
      success: false,
      error: "MyHappr integration is not fully configured. Required server-side secrets are missing."
    }, 503);
  }

  if (!env.DB) {
    return json({ success: false, error: "Secure storage is unavailable." }, 503);
  }

  const state = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const authorize = new URL(AUTHORIZE_URL);
  authorize.searchParams.set("client_id", env.MYHAPPR_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", CALLBACK_URI);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", SCOPES.join(" "));
  authorize.searchParams.set("state", state);

  return new Response(null, {
    status: 302,
    headers: {
      "Location": authorize.toString(),
      "Set-Cookie": "wf_myhappr_oauth_state=" + state + "; Path=/api/myhappr; HttpOnly; Secure; SameSite=Lax; Max-Age=600",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer"
    }
  });
}
