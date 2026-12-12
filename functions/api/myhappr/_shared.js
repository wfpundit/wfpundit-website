import { adminAuthorised, json } from "../_auth.js";

const TOKEN_URL = "https://api.myhappr.com/api/v1/oauth/token";
const API_BASE = "https://api.myhappr.com/api/v1/oauth";

function fromBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function cryptoKey(encodedKey, usage) {
  const raw = fromBase64Url(encodedKey);
  if (raw.length !== 32) throw new Error("Invalid token encryption key.");
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, [usage]);
}
async function decryptToken(value, encodedKey) {
  const [ivText, cipherText] = String(value || "").split(".");
  if (!ivText || !cipherText) throw new Error("Stored token is unreadable.");
  const key = await cryptoKey(encodedKey, "decrypt");
  const clear = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64Url(ivText) },
    key,
    fromBase64Url(cipherText)
  );
  return new TextDecoder().decode(clear);
}
async function encryptToken(value, encodedKey) {
  const key = await cryptoKey(encodedKey, "encrypt");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(value)
  );
  return toBase64Url(iv) + "." + toBase64Url(new Uint8Array(cipher));
}

export async function getMyHapprAccessToken(env) {
  if (!env.DB || !env.MYHAPPR_TOKEN_ENCRYPTION_KEY ||
      !env.MYHAPPR_CLIENT_ID || !env.MYHAPPR_CLIENT_SECRET) {
    return { ok: false, status: 503, error: "MyHappr server configuration is incomplete." };
  }
  const row = await env.DB.prepare(
    "SELECT access_token_enc, refresh_token_enc, token_type, expires_at, scope FROM myhappr_oauth_tokens WHERE id = 1 LIMIT 1"
  ).first();
  if (!row) return { ok: false, status: 409, error: "MyHappr is not connected. Reconnect from the admin dashboard." };

  let accessToken, refreshToken;
  try {
    accessToken = await decryptToken(row.access_token_enc, env.MYHAPPR_TOKEN_ENCRYPTION_KEY);
    refreshToken = await decryptToken(row.refresh_token_enc, env.MYHAPPR_TOKEN_ENCRYPTION_KEY);
  } catch {
    return { ok: false, status: 500, error: "The stored MyHappr credentials could not be decrypted. Check the token encryption secret." };
  }

  const expiry = Date.parse(row.expires_at || "");
  if (!Number.isFinite(expiry) || expiry <= Date.now() + 120000) {
    let response;
    try {
      response = await fetch(TOKEN_URL, {
        method: "POST",
        headers: {
          "Authorization": "Basic " + btoa(env.MYHAPPR_CLIENT_ID + ":" + env.MYHAPPR_CLIENT_SECRET),
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({ grant_type: "refresh_token", refresh_token: refreshToken })
      });
    } catch {
      return { ok: false, status: 502, error: "MyHappr could not be reached to renew the connection. Please retry shortly." };
    }

    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload || typeof payload.access_token !== "string" ||
        !Number.isFinite(Number(payload.expires_in))) {
      const invalid = response.status === 400 || response.status === 401;
      return {
        ok: false,
        status: invalid ? 409 : 502,
        reauthorizationRequired: invalid,
        error: invalid
          ? "MyHappr did not accept the refresh token. Reconnect your account from the admin dashboard."
          : "MyHappr could not renew the access token. The existing encrypted connection has been preserved."
      };
    }

    const nextRefresh = typeof payload.refresh_token === "string" && payload.refresh_token
      ? payload.refresh_token : refreshToken;
    const nextAccessEncrypted = await encryptToken(payload.access_token, env.MYHAPPR_TOKEN_ENCRYPTION_KEY);
    const nextRefreshEncrypted = nextRefresh === refreshToken
      ? row.refresh_token_enc
      : await encryptToken(nextRefresh, env.MYHAPPR_TOKEN_ENCRYPTION_KEY);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + Number(payload.expires_in) * 1000).toISOString();
    const scopes = typeof payload.scope === "string" ? payload.scope.slice(0, 500) : (row.scope || "");
    await env.DB.prepare(`
      UPDATE myhappr_oauth_tokens
      SET access_token_enc = ?, refresh_token_enc = ?, token_type = ?, expires_at = ?, scope = ?, updated_at = ?
      WHERE id = 1
    `).bind(nextAccessEncrypted, nextRefreshEncrypted, String(payload.token_type || row.token_type || "Bearer").slice(0,30), expiresAt, scopes, now).run();
    accessToken = payload.access_token;
  }

  return { ok: true, accessToken, tokenType: row.token_type || "Bearer" };
}

export async function myHapprAdmin(request, env) {
  return adminAuthorised(request, env);
}
export async function myHapprJson(request, env, data, status = 200) {
  if (!(await myHapprAdmin(request, env))) return json({ success: false, error: "Administrator access required." }, 403);
  return json(data, status);
}
export async function fetchMyHapprResource(accessToken, path) {
  const response = await fetch(API_BASE + path, {
    headers: { "Authorization": "Bearer " + accessToken, "Accept": "application/json" },
    method: "GET"
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error("MyHappr API returned HTTP " + response.status + ".");
  return data;
}
