import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const devBypassMock = vi.hoisted(() => vi.fn<() => boolean>());
vi.mock("@/env", () => ({ isDevBypassAllowed: () => devBypassMock() }));

import { SESSION_COOKIE, sessionExpiry, signSession } from "@/auth/cookie";
import middleware from "@/middleware";
import { PATH_HEADER } from "@/auth/pathHeader";

const sign = (expiry: number) => signSession({ userId: "u-1", version: 1, expiry }, SECRET);

const SECRET = "s".repeat(32);
const ORIGINAL_SECRET = process.env.AUTH_SECRET;

function request(path: string, cookie?: string): NextRequest {
  return new NextRequest(`http://localhost:3107${path}`, {
    headers: cookie ? { cookie: `${SESSION_COOKIE}=${cookie}` } : {},
  });
}

beforeEach(() => {
  devBypassMock.mockReset();
  devBypassMock.mockReturnValue(false);
  process.env.AUTH_SECRET = SECRET;
});

afterEach(() => {
  process.env.AUTH_SECRET = ORIGINAL_SECRET;
});

describe("middleware", () => {
  it("lets every request through while the local dev bypass is active, cookie or not", async () => {
    devBypassMock.mockReturnValue(true);
    const response = await middleware(request("/fakture/nova"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("redirects a request without a cookie to the sign-in page", async () => {
    const response = await middleware(request("/"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3107/prijava");
  });

  it("redirects an expired or tampered cookie and flags the session as expired", async () => {
    const expired = await sign(Math.floor(Date.now() / 1000) - 1);
    const valid = await sign(sessionExpiry());
    const at = valid.lastIndexOf(".") + 5;
    const tampered = valid.slice(0, at) + (valid[at] === "A" ? "B" : "A") + valid.slice(at + 1);
    for (const cookie of [expired, tampered, "garbage"]) {
      const response = await middleware(request("/klijenti", cookie));
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe("http://localhost:3107/prijava?error=expired");
    }
  });

  it("lets a valid cookie through", async () => {
    const response = await middleware(request("/uvoz", await sign(sessionExpiry())));
    expect(response.status).toBe(200);
  });

  it("lets the sign-in page through without a cookie", async () => {
    const response = await middleware(request("/prijava"));
    expect(response.status).toBe(200);
  });

  it("tells server code which path was opened, overwriting any value the client sent", async () => {
    const req = new NextRequest("http://localhost:3107/timesheet", {
      headers: { cookie: `${SESSION_COOKIE}=${await sign(sessionExpiry())}`, [PATH_HEADER]: "/korisnici" },
    });
    const response = await middleware(req);
    expect(response.headers.get(`x-middleware-request-${PATH_HEADER}`)).toBe("/timesheet");
  });
});
