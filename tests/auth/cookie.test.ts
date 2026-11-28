import { describe, expect, it } from "vitest";
import { SESSION_TTL_SECONDS, sessionExpiry, signSession, verifySession } from "@/auth/cookie";

const SECRET = "0123456789abcdef0123456789abcdef";
const NOW = Date.parse("2026-11-03T12:00:00Z");
const claims = (expiry = sessionExpiry(NOW)) => ({ userId: "u-1", version: 3, expiry });

describe("session cookie", () => {
  it("signs as <user>.<version>.<expiry>.<signature> and verifies to the same claims", async () => {
    const c = claims();
    const value = await signSession(c, SECRET);
    expect(value).toMatch(/^u-1\.3\.\d+\.[A-Za-z0-9_-]{43}$/);
    expect(await verifySession(value, SECRET, NOW)).toEqual(c);
  });

  it("lasts 30 days", () => {
    expect(SESSION_TTL_SECONDS).toBe(30 * 24 * 60 * 60);
    expect(sessionExpiry(NOW)).toBe(Math.floor(NOW / 1000) + SESSION_TTL_SECONDS);
  });

  it("rejects the cookie once the expiry has passed", async () => {
    const c = claims();
    const value = await signSession(c, SECRET);
    expect(await verifySession(value, SECRET, c.expiry * 1000 - 1)).toBeDefined();
    expect(await verifySession(value, SECRET, c.expiry * 1000)).toBeUndefined();
  });

  it("rejects a tampered user, version, expiry or signature", async () => {
    const c = claims();
    const value = await signSession(c, SECRET);
    const [, , , signature] = value.split(".");
    expect(await verifySession(`u-2.3.${c.expiry}.${signature}`, SECRET, NOW)).toBeUndefined();
    expect(await verifySession(`u-1.4.${c.expiry}.${signature}`, SECRET, NOW)).toBeUndefined();
    expect(await verifySession(`u-1.3.${c.expiry + 1}.${signature}`, SECRET, NOW)).toBeUndefined();
    const flipped = signature.slice(0, 5) + (signature[5] === "A" ? "B" : "A") + signature.slice(6);
    expect(await verifySession(`u-1.3.${c.expiry}.${flipped}`, SECRET, NOW)).toBeUndefined();
  });

  it("rejects a cookie signed with another secret", async () => {
    const value = await signSession(claims(), "another-secret-another-secret-00");
    expect(await verifySession(value, SECRET, NOW)).toBeUndefined();
  });

  it("rejects malformed values, an empty secret and a missing cookie", async () => {
    for (const value of [undefined, "", "abc", ".", "123.abc", "u.1.123", "u.x.123.abc", "u.1.12x.abc", "u!.1.123.abc", "u.1.123.not*base64url"]) {
      expect(await verifySession(value, SECRET, NOW)).toBeUndefined();
    }
    expect(await verifySession(await signSession(claims(), SECRET), "", NOW)).toBeUndefined();
  });

  it("refuses to sign a user id that is not cookie-safe", async () => {
    await expect(signSession({ ...claims(), userId: "a.b" }, SECRET)).rejects.toThrow();
  });
});
