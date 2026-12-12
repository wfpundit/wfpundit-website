import { json } from "../_auth.js";

const CALLBACK_URI = "https://www.wfpundit.uk/api/myhappr/callback";
const TOKEN_URL = "https://api.myhappr.com/api/v1/oauth/token";

function readCookie(request, name) {
  const cookies = request.headers.get("Cookie") || "";
  for (const part of cookies.split(";")) {
    const index = part.indexOf("=");
    if (index >= 0 && part.slice(0, index).trim() === name) {
      return part.slice(index + 1).trim();
    }
  }
  return "";
}

function clearStateCookie() {
  return "wf_myhappr_oauth_state=; Path=/api/myhappr; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}

function base64UrlToBytes(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function encryptToken(value, encodedKey) {
  const keyBytes = base64UrlToBytes(encodedKey);
  if (keyBytes.length !== 32) throw new Error("Invalid encryption key configuration.");
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(value)
  );
  return bytesToBase64Url(iv) + "." + bytesToBase64Url(new Uint8Array(encrypted));
}

function htmlPage(title, message, status = 200) {
  const safeTitle = String(title).replace(/[&<>"]/g, "");
  const safeMessage = String(message).replace(/[&<>"]/g, "");
  return new Response(
    "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>" +
    safeTitle +
    " | WF Pundit</title><body style=\"font:16px system-ui;max-width:560px;margin:12vh auto;padding:24px;line-height:1.6\"><h1>" +
    safeTitle +
    "</h1><p>" +
    safeMessage +
    "</p></body></html>",
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"
      }
    }
  );
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const returnedState = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  // Safe availability check: opening this URL directly should not trigger OAuth.
  if (!code && !returnedState && !oauthError) {
    return json({
      success: true,
      endpoint: "myhappr_oauth_callback",
      status: "ready",
      message: "The WF Pundit MyHappr callback endpoint is reachable."
    });
  }

  if (oauthError) {
    return htmlPage("Connection not completed", "MyHappr authorisation was cancelled or declined. No connection was saved.", 400)
      .withHeaders ? htmlPage("Connection not completed", "MyHappr authorisation was cancelled or declined. No connection was saved.", 400) : new Response("Connection not completed. No connection was saved.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8", "Set-Cookie": clearStateCookie(), "Cache-Control": "no-store" } });
  }

  const cookieState = readCookie(request, "wf_myhappr_oauth_state");
  if (
    !code || code.length > 4096 ||
    !returnedState || returnedState.length > 256 ||
    !cookieState || cookieState !== returnedState
  ) {
    return new Response("OAuth security check failed. Please restart the connection from WF Pundit.", {
      status: 400,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Set-Cookie": clearStateCookie(),
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer"
      }
    });
  }

  if (!env.MYHAPPR_CLIENT_ID || !env.MYHAPPR_CLIENT_SECRET || !env.MYHAPPR_TOKEN_ENCRYPTION_KEY || !env.DB) {
    return new Response("MyHappr integration is not fully configured. No account data was stored.", {
      status: 503,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Set-Cookie": clearStateCookie(),
        "Cache-Control": "no-store"
      }
    });
  }

  try {
    const basic = btoa(env.MYHAPPR_CLIENT_ID + ":" + env.MYHAPPR_CLIENT_SECRET);
    const tokenResponse = await fetch(TOKEN_URL, {
      method: "POST",
      headers: {
        "Authorization": "Basic " + basic,
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({
        grant_type: "authorization_code",
        code,
        redirect_uri: CALLBACK_URI
      })
    });

    const tokenData = await tokenResponse.json().catch(() => null);
    if (
      !tokenResponse.ok ||
      !tokenData ||
      typeof tokenData.access_token !== "string" ||
      typeof tokenData.refresh_token !== "string" ||
      !Number.isFinite(Number(tokenData.expires_in))
    ) {
      console.error("MyHappr token exchange failed with HTTP", tokenResponse.status);
      return new Response("MyHappr could not complete the secure connection. Please restart the process.", {
        status: 502,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Set-Cookie": clearStateCookie(),
          "Cache-Control": "no-store"
        }
      });
    }

    const accessEncrypted = await encryptToken(tokenData.access_token, env.MYHAPPR_TOKEN_ENCRYPTION_KEY);
    const refreshEncrypted = await encryptToken(tokenData.refresh_token, env.MYHAPPR_TOKEN_ENCRYPTION_KEY);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + Number(tokenData.expires_in) * 1000).toISOString();
    const scopes = typeof tokenData.scope === "string" ? tokenData.scope.slice(0, 500) : "";

    await env.DB.prepare(`
      INSERT INTO myhappr_oauth_tokens (
        id, access_token_enc, refresh_token_enc, token_type, expires_at, scope, connected_at, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        access_token_enc = excluded.access_token_enc,
        refresh_token_enc = excluded.refresh_token_enc,
        token_type = excluded.token_type,
        expires_at = excluded.expires_at,
        scope = excluded.scope,
        connected_at = excluded.connected_at,
        updated_at = excluded.updated_at
    `).bind(
      accessEncrypted,
      refreshEncrypted,
      String(tokenData.token_type || "Bearer").slice(0, 30),
      expiresAt,
      scopes,
      now,
      now
    ).run();

    return new Response(null, {
      status: 302,
      headers: {
        "Location": "https://www.wfpundit.uk/admin.html?myhappr=connected",
        "Set-Cookie": clearStateCookie(),
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer"
      }
    });
  } catch (error) {
    console.error("MyHappr OAuth callback failed:", String(error?.message || error).slice(0, 180));
    return new Response("The secure MyHappr connection could not be completed. Please try again.", {
      status: 500,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Set-Cookie": clearStateCookie(),
        "Cache-Control": "no-store"
      }
    });
  }
}
