import { adminAuthorised, json } from "../_auth.js";

const TOKEN_URL = "https://api.myhappr.com/api/v1/oauth/token";
const API_BASE = "https://api.myhappr.com/api/v1/oauth";
const REFRESH_SKEW_MS = 120000;
const REFRESH_LOCK_MS = 90000;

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

async function releaseRefreshLock(env) {
  try {
    await env.DB.prepare(
      "UPDATE myhappr_oauth_tokens SET refresh_lock_until = NULL WHERE id = 1"
    ).run();
  } catch (error) {
    console.error("Could not release MyHappr refresh lock:", String(error?.message || error).slice(0, 120));
  }
}

export async function getMyHapprAccessToken(env) {
  if (!env.DB || !env.MYHAPPR_TOKEN_ENCRYPTION_KEY ||
      !env.MYHAPPR_CLIENT_ID || !env.MYHAPPR_CLIENT_SECRET) {
    return { ok: false, status: 503, error: "MyHappr server configuration is incomplete." };
  }

  let row;
  try {
    row = await env.DB.prepare(
      "SELECT access_token_enc, refresh_token_enc, token_type, expires_at, scope, refresh_lock_until FROM myhappr_oauth_tokens WHERE id = 1 LIMIT 1"
    ).first();
  } catch {
    return { ok: false, status: 503, error: "The MyHappr token table is not ready. Apply the latest database migration and retry." };
  }
  if (!row) return { ok: false, status: 409, error: "MyHappr is not connected. Reconnect from the admin dashboard." };

  let accessToken;
  try {
    accessToken = await decryptToken(row.access_token_enc, env.MYHAPPR_TOKEN_ENCRYPTION_KEY);
  } catch {
    return { ok: false, status: 500, error: "The stored MyHappr access token could not be decrypted. Check the token encryption secret." };
  }

  const expiry = Date.parse(row.expires_at || "");
  if (Number.isFinite(expiry) && expiry > Date.now() + REFRESH_SKEW_MS) {
    return { ok: true, accessToken, tokenType: row.token_type || "Bearer" };
  }

  // MyHappr refresh tokens are single-use. Claim a database lease so parallel
  // requests cannot submit the same refresh token more than once.
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const lockUntil = new Date(nowMs + REFRESH_LOCK_MS).toISOString();
  let claim;
  try {
    claim = await env.DB.prepare(`
      UPDATE myhappr_oauth_tokens
      SET refresh_lock_until = ?
      WHERE id = 1 AND (refresh_lock_until IS NULL OR refresh_lock_until < ?)
    `).bind(lockUntil, nowIso).run();
  } catch {
    return { ok: false, status: 503, error: "The MyHappr refresh lock is unavailable. Apply the latest database migration and retry." };
  }

  if (claim?.meta?.changes !== 1) {
    return {
      ok: false,
      status: 503,
      retryable: true,
      error: "A MyHappr token renewal is already in progress. Please retry in a few seconds."
    };
  }

  try {
    // Re-read after taking the lock in case another request refreshed just
    // before this request acquired it.
    row = await env.DB.prepare(
      "SELECT access_token_enc, refresh_token_enc, token_type, expires_at, scope FROM myhappr_oauth_tokens WHERE id = 1 LIMIT 1"
    ).first();
    if (!row) {
      await releaseRefreshLock(env);
      return { ok: false, status: 409, error: "MyHappr is no longer connected. Reconnect from the admin dashboard." };
    }

    const latestExpiry = Date.parse(row.expires_at || "");
    if (Number.isFinite(latestExpiry) && latestExpiry > Date.now() + REFRESH_SKEW_MS) {
      accessToken = await decryptToken(row.access_token_enc, env.MYHAPPR_TOKEN_ENCRYPTION_KEY);
      await releaseRefreshLock(env);
      return { ok: true, accessToken, tokenType: row.token_type || "Bearer" };
    }

    const refreshToken = await decryptToken(row.refresh_token_enc, env.MYHAPPR_TOKEN_ENCRYPTION_KEY);
    const basic = btoa(env.MYHAPPR_CLIENT_ID + ":" + env.MYHAPPR_CLIENT_SECRET);
    let response;
    try {
      response = await fetch(TOKEN_URL, {
        method: "POST",
        headers: {
          "Authorization": "Basic " + basic,
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({ grant_type: "refresh_token", refresh_token: refreshToken }),
        signal: AbortSignal.timeout(20000)
      });
    } catch {
      await releaseRefreshLock(env);
      return { ok: false, status: 502, error: "MyHappr could not be reached to renew the connection. Please retry shortly." };
    }

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      await releaseRefreshLock(env);
      if (response.status === 400) {
        return {
          ok: false,
          status: 409,
          reauthorizationRequired: true,
          error: "MyHappr rejected the refresh token. Reconnect your account from the admin dashboard."
        };
      }
      return {
        ok: false,
        status: 502,
        error: response.status === 401
          ? "MyHappr rejected the application's client credentials. Check the server-side MyHappr credentials."
          : "MyHappr could not renew the access token. Please retry shortly."
      };
    }

    // The published MyHappr contract says every successful refresh returns a
    // replacement refresh token and revokes the submitted one. Never reuse the
    // old token if the replacement is unexpectedly missing.
    if (!payload || typeof payload.access_token !== "string" ||
        typeof payload.refresh_token !== "string" || !payload.refresh_token ||
        !Number.isFinite(Number(payload.expires_in)) || Number(payload.expires_in) <= 0) {
      await releaseRefreshLock(env);
      return {
        ok: false,
        status: 409,
        reauthorizationRequired: true,
        error: "MyHappr returned an incomplete refresh response. Reconnect the account to restore a safe token pair."
      };
    }

    const nextAccessEncrypted = await encryptToken(payload.access_token, env.MYHAPPR_TOKEN_ENCRYPTION_KEY);
    const nextRefreshEncrypted = await encryptToken(payload.refresh_token, env.MYHAPPR_TOKEN_ENCRYPTION_KEY);
    const expiresAt = new Date(Date.now() + Number(payload.expires_in) * 1000).toISOString();
    const scopes = typeof payload.scope === "string" ? payload.scope.slice(0, 500) : (row.scope || "");
    const tokenType = String(payload.token_type || row.token_type || "Bearer").slice(0, 30);

    // Persist both rotated tokens together before returning the new access token.
    await env.DB.prepare(`
      UPDATE myhappr_oauth_tokens
      SET access_token_enc = ?, refresh_token_enc = ?, token_type = ?,
          expires_at = ?, scope = ?, updated_at = ?, refresh_lock_until = NULL
      WHERE id = 1
    `).bind(
      nextAccessEncrypted,
      nextRefreshEncrypted,
      tokenType,
      expiresAt,
      scopes,
      new Date().toISOString()
    ).run();

    return { ok: true, accessToken: payload.access_token, tokenType };
  } catch (error) {
    await releaseRefreshLock(env);
    console.error("MyHappr token renewal failed:", String(error?.message || error).slice(0, 160));
    return { ok: false, status: 500, error: "MyHappr token renewal could not be completed safely. Please retry or reconnect if requested." };
  }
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
