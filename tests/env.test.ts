import { describe, expect, it } from "vitest";
import { databaseUrl, isDevBypassAllowed, parseEnv } from "@/env";

const base = {
  AUTH_SECRET: "x".repeat(32),
  APP_PASSWORD: "correct horse battery",
  DATABASE_URL: "postgres://user:pass@host/db",
};

describe("isDevBypassAllowed", () => {
  it("is false on Vercel even when the bypass flag is set", () => {
    expect(
      isDevBypassAllowed({ AUTH_DEV_BYPASS: "1", NODE_ENV: "development", VERCEL: "1" }),
    ).toBe(false);
  });

  it("is false in production builds", () => {
    expect(isDevBypassAllowed({ AUTH_DEV_BYPASS: "1", NODE_ENV: "production" })).toBe(false);
  });

  it("is false when the flag is not set", () => {
    expect(isDevBypassAllowed({ NODE_ENV: "development" })).toBe(false);
  });

  it("is true locally in development with the flag", () => {
    expect(isDevBypassAllowed({ AUTH_DEV_BYPASS: "1", NODE_ENV: "development" })).toBe(true);
  });
});

describe("databaseUrl", () => {
  it("prefers DATABASE_URL and falls back to POSTGRES_URL", () => {
    expect(databaseUrl({ DATABASE_URL: "a", POSTGRES_URL: "b" })).toBe("a");
    expect(databaseUrl({ POSTGRES_URL: "b" })).toBe("b");
    expect(databaseUrl({ DATABASE_URL: " ", POSTGRES_URL: "b" })).toBe("b");
    expect(databaseUrl({})).toBeUndefined();
  });
});

describe("parseEnv", () => {
  it("accepts a complete production environment", () => {
    const env = parseEnv({ ...base, NODE_ENV: "production" });
    expect(env).toEqual({ store: "postgres", devBypass: false, ...base });
  });

  it("accepts POSTGRES_URL in place of DATABASE_URL", () => {
    const { DATABASE_URL, ...rest } = base;
    const env = parseEnv({ ...rest, POSTGRES_URL: DATABASE_URL, NODE_ENV: "production" });
    expect(env.DATABASE_URL).toBe(DATABASE_URL);
  });

  it("fails with a named error when the password is missing or too short", () => {
    const { APP_PASSWORD: _unused, ...rest } = base;
    expect(() => parseEnv({ ...rest, NODE_ENV: "production" })).toThrow(/APP_PASSWORD/);
    expect(() => parseEnv({ ...base, APP_PASSWORD: "short", NODE_ENV: "production" })).toThrow(/APP_PASSWORD/);
  });

  it("requires a secret of at least 32 characters", () => {
    expect(() => parseEnv({ ...base, AUTH_SECRET: "x".repeat(31), NODE_ENV: "production" })).toThrow(/AUTH_SECRET/);
  });

  it("fails with a named error when no database URL is set", () => {
    const { DATABASE_URL: _unused, ...rest } = base;
    expect(() => parseEnv({ ...rest, NODE_ENV: "production" })).toThrow(/DATABASE_URL/);
  });

  it("allows missing auth settings in dev bypass with the memory store", () => {
    const env = parseEnv({
      NODE_ENV: "development",
      AUTH_DEV_BYPASS: "1",
      FAKTURE_STORE: "memory",
    });
    expect(env.store).toBe("memory");
    expect(env.devBypass).toBe(true);
  });

  it("allows the dev bypass against Postgres without auth settings", () => {
    const env = parseEnv({ NODE_ENV: "development", AUTH_DEV_BYPASS: "1", DATABASE_URL: base.DATABASE_URL });
    expect(env).toEqual({ store: "postgres", devBypass: true, DATABASE_URL: base.DATABASE_URL });
  });

  it("allows the memory store with real sign-in locally, and requires the auth settings for it", () => {
    const env = parseEnv({ NODE_ENV: "development", FAKTURE_STORE: "memory", AUTH_SECRET: base.AUTH_SECRET, APP_PASSWORD: base.APP_PASSWORD });
    expect(env).toMatchObject({ store: "memory", devBypass: false });
    expect(() => parseEnv({ NODE_ENV: "development", FAKTURE_STORE: "memory" })).toThrow(/AUTH_SECRET/);
  });

  it("refuses the memory store in a production build", () => {
    expect(() => parseEnv({ ...base, NODE_ENV: "production", FAKTURE_STORE: "memory" })).toThrow(/FAKTURE_STORE/);
  });

  it("refuses the memory store on Vercel", () => {
    expect(() =>
      parseEnv({ ...base, NODE_ENV: "production", VERCEL: "1", FAKTURE_STORE: "memory" }),
    ).toThrow(/FAKTURE_STORE/);
  });
});
