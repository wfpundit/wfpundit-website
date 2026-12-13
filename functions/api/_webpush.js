const encoder = new TextEncoder();

function b64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromB64url(value) {
  const text = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(text + "=".repeat((4 - text.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
function concat(...parts) {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) { output.set(part, offset); offset += part.length; }
  return output;
}
async function hmac(keyBytes, data) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, data));
}
async function hkdfExpand(prk, info, length) {
  const output = [];
  let previous = new Uint8Array(0), counter = 1, total = 0;
  while (total < length) {
    previous = await hmac(prk, concat(previous, info, new Uint8Array([counter++])));
    output.push(previous); total += previous.length;
  }
  return concat(...output).slice(0, length);
}
async function hkdfExtract(salt, ikm) {
  return hmac(salt.length ? salt : new Uint8Array(32), ikm);
}
function pemSafeString(value) { return String(value || "").trim(); }

async function vapidAuthorization(endpoint, env) {
  const publicKey = fromB64url(env.WEB_PUSH_PUBLIC_KEY);
  const privateKey = fromB64url(env.WEB_PUSH_PRIVATE_KEY);
  if (publicKey.length !== 65 || privateKey.length !== 32) throw new Error("Web Push VAPID keys are not configured correctly.");
  const x = b64url(publicKey.slice(1, 33));
  const y = b64url(publicKey.slice(33, 65));
  const jwk = { kty: "EC", crv: "P-256", x, y, d: b64url(privateKey), ext: true, key_ops: ["sign"] };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const audience = new URL(endpoint).origin;
  const header = b64url(encoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64url(encoder.encode(JSON.stringify({
    aud: audience,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: pemSafeString(env.WEB_PUSH_SUBJECT || "mailto:support@wfpundit.uk")
  })));
  const unsigned = header + "." + claims;
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, encoder.encode(unsigned)));
  return "vapid t=" + unsigned + "." + b64url(signature) + ", k=" + env.WEB_PUSH_PUBLIC_KEY;
}

async function encryptPayload(subscription, payload) {
  const uaPublic = fromB64url(subscription.keys.p256dh);
  const authSecret = fromB64url(subscription.keys.auth);
  if (uaPublic.length !== 65 || authSecret.length < 16) throw new Error("Invalid push subscription encryption keys.");

  const receiverKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const senderPair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const senderPublic = new Uint8Array(await crypto.subtle.exportKey("raw", senderPair.publicKey));
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: receiverKey }, senderPair.privateKey, 256));

  const authPrk = await hkdfExtract(authSecret, sharedSecret);
  const keyInfo = concat(encoder.encode("WebPush: info\0"), uaPublic, senderPublic);
  const ikm = await hkdfExpand(authPrk, keyInfo, 32);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const contentPrk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(contentPrk, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdfExpand(contentPrk, encoder.encode("Content-Encoding: nonce\0"), 12);
  const plaintext = concat(encoder.encode(JSON.stringify(payload)), new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, plaintext));

  const rs = new Uint8Array([0, 0, 16, 0]); // 4096-byte record size, network byte order
  const idLength = new Uint8Array([senderPublic.length]);
  return concat(salt, rs, idLength, senderPublic, ciphertext);
}

export async function sendWebPush(subscription, payload, env) {
  if (!env.WEB_PUSH_PUBLIC_KEY || !env.WEB_PUSH_PRIVATE_KEY) return { skipped: true };
  const endpoint = new URL(subscription.endpoint);
  if (endpoint.protocol !== "https:") throw new Error("Push endpoint must use HTTPS.");
  const body = await encryptPayload(subscription, payload);
  const authorization = await vapidAuthorization(subscription.endpoint, env);
  const response = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      "Authorization": authorization,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      "TTL": String(Number.isFinite(Number(payload.ttl)) && Number(payload.ttl) > 0
        ? Math.min(2419200, Number(payload.ttl))
        : 60),
      "Urgency": "normal"
    },
    body
  });
  return { status: response.status, ok: response.ok };
}

export async function notifyAdminDevices(env, payload) {
  if (!env.DB || !env.WEB_PUSH_PUBLIC_KEY || !env.WEB_PUSH_PRIVATE_KEY) return;
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS admin_push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
  const rows = await env.DB.prepare("SELECT id, endpoint, p256dh, auth FROM admin_push_subscriptions").all();
  for (const row of rows.results || []) {
    try {
      const result = await sendWebPush({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload, env);
      if (result.status === 404 || result.status === 410) {
        await env.DB.prepare("DELETE FROM admin_push_subscriptions WHERE id = ?").bind(row.id).run();
      } else if (!result.ok) {
        console.error("WF Pundit push delivery returned HTTP", result.status);
      }
    } catch (error) {
      console.error("WF Pundit push delivery failed:", error);
    }
  }
}
