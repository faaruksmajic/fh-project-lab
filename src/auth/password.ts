import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/** Delay added to every failed attempt so guessing stays slow. */
export const WRONG_PASSWORD_DELAY_MS = 1000;

export const MIN_PASSWORD_LENGTH = 8;

const sha256 = (text: string): Buffer => createHash("sha256").update(text, "utf8").digest();

/**
 * Compares the given password with the configured one in constant time:
 * both are hashed first so the comparison never depends on their lengths.
 * Used only for the first sign-in, which creates the admin from `APP_PASSWORD`.
 */
export function passwordMatches(given: string, expected: string | undefined): boolean {
  if (!expected) return false;
  return timingSafeEqual(sha256(given), sha256(expected));
}

const KEY_LENGTH = 64;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, (e, key) => (e ? reject(e) : resolve(key))),
  );
}

/** `scrypt$<salt>$<hash>`, both base64url. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const key = await derive(password, Buffer.from(salt, "base64url"));
  return key.length === expected.length && timingSafeEqual(key, expected);
}
