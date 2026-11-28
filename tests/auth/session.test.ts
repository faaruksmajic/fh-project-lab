import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cookieStore = vi.hoisted(() => ({ get: vi.fn<(name: string) => { value: string } | undefined>() }));
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));

import { SESSION_COOKIE, sessionExpiry, signSession } from "@/auth/cookie";
import { requireSession, UnauthorizedError } from "@/auth/session";

const SECRET = "s".repeat(32);
const ORIGINAL_ENV = { ...process.env };

function setEnv(vars: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

beforeEach(() => {
  cookieStore.get.mockReset();
  setEnv({ AUTH_DEV_BYPASS: undefined, VERCEL: undefined, NODE_ENV: "test", AUTH_SECRET: SECRET });
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("requireSession", () => {
  it("rejects a request without the session cookie", async () => {
    cookieStore.get.mockReturnValue(undefined);
    await expect(requireSession()).rejects.toMatchObject({ name: "UnauthorizedError", reason: "no_session" });
    expect(cookieStore.get).toHaveBeenCalledWith(SESSION_COOKIE);
  });

  it("rejects an expired cookie and says the session expired", async () => {
    const expired = Math.floor(Date.now() / 1000) - 60;
    cookieStore.get.mockReturnValue({ value: await signSession({ userId: "u-1", version: 1, expiry: expired }, SECRET) });
    await expect(requireSession()).rejects.toMatchObject({
      reason: "expired",
      message: "Sesija je istekla. Prijavite se ponovo.",
    });
  });

  it("rejects a cookie signed with another secret", async () => {
    cookieStore.get.mockReturnValue({ value: await signSession({ userId: "u-1", version: 1, expiry: sessionExpiry() }, "x".repeat(32)) });
    await expect(requireSession()).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("accepts a valid cookie", async () => {
    cookieStore.get.mockReturnValue({ value: await signSession({ userId: "u-1", version: 2, expiry: sessionExpiry() }, SECRET) });
    await expect(requireSession()).resolves.toEqual({ devBypass: false, userId: "u-1", version: 2 });
  });

  it("returns a bypass session without reading cookies when the local dev bypass is active", async () => {
    setEnv({ AUTH_DEV_BYPASS: "1", NODE_ENV: "development" });
    await expect(requireSession()).resolves.toEqual({ devBypass: true });
    expect(cookieStore.get).not.toHaveBeenCalled();
  });

  it("ignores the dev bypass flag on Vercel", async () => {
    setEnv({ AUTH_DEV_BYPASS: "1", NODE_ENV: "development", VERCEL: "1" });
    cookieStore.get.mockReturnValue(undefined);
    await expect(requireSession()).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
