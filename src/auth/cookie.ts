/**
 * Session cookie: `<userId>.<sessionVersion>.<expiryEpochSeconds>.<base64url HMAC-SHA256 of the rest, AUTH_SECRET>`.
 * Only Web Crypto is used so the same code verifies the cookie in the edge
 * middleware and in Node server code.
 */

export const SESSION_COOKIE = "fakture_session";
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

const encoder = new TextEncoder();

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64url(text: string): Uint8Array<ArrayBuffer> | undefined {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return undefined;
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return undefined;
  }
}

async function hmacKey(secret: string, usage: KeyUsage): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [usage]);
}

/** Expiry in Unix seconds for a session that starts now. */
export function sessionExpiry(now: number = Date.now()): number {
  return Math.floor(now / 1000) + SESSION_TTL_SECONDS;
}

export interface SessionClaims {
  userId: string;
  /** The user's session version when they signed in; a newer one on the user ends this session. */
  version: number;
  /** Unix seconds. */
  expiry: number;
}

const USER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const payloadOf = (c: SessionClaims) => `${c.userId}.${c.version}.${c.expiry}`;

export async function signSession(claims: SessionClaims, secret: string): Promise<string> {
  if (!USER_ID_RE.test(claims.userId)) throw new Error("User id is not cookie-safe.");
  const payload = payloadOf(claims);
  const key = await hmacKey(secret, "sign");
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return `${payload}.${base64url(new Uint8Array(signature))}`;
}

/**
 * The claims of a well-formed cookie whose signature matches `secret` and whose
 * expiry is in the future; undefined otherwise. Whether the user still exists
 * and the version is current is checked by the server against the database.
 */
export async function verifySession(
  value: string | undefined,
  secret: string,
  now: number = Date.now(),
): Promise<SessionClaims | undefined> {
  if (!value || !secret) return undefined;
  const parts = value.split(".");
  if (parts.length !== 4) return undefined;
  const [userId, versionText, expiryText, signatureText] = parts;
  if (!USER_ID_RE.test(userId) || !/^\d{1,9}$/.test(versionText) || !/^\d{1,12}$/.test(expiryText)) return undefined;
  const expiry = Number(expiryText);
  if (expiry * 1000 <= now) return undefined;
  const signature = fromBase64url(signatureText);
  if (!signature) return undefined;
  const claims = { userId, version: Number(versionText), expiry };
  const key = await hmacKey(secret, "verify");
  // `verify` compares in constant time; comparing strings ourselves would not.
  const valid = await crypto.subtle.verify("HMAC", key, signature, encoder.encode(payloadOf(claims)));
  return valid ? claims : undefined;
}
