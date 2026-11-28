import { describe, expect, it } from "vitest";
import { decide } from "@/auth/routeGuard";

describe("decide", () => {
  it("redirects / to the sign-in page without a session", () => {
    expect(decide("/", false, false)).toBe("redirect");
  });

  it("redirects every app route without a session", () => {
    for (const path of ["/fakture", "/fakture/nova", "/klijenti", "/api/fakture/1/pdf", "/uvoz"]) {
      expect(decide(path, false, false)).toBe("redirect");
    }
  });

  it("lets a signed-in user through", () => {
    expect(decide("/", true, false)).toBe("allow");
  });

  it("always lets the sign-in page and static assets through", () => {
    for (const path of [
      "/prijava",
      "/_next/static/chunks/main.js",
      "/_next/image",
      "/favicon.ico",
      "/icon.svg",
      "/apple-icon.png",
    ]) {
      expect(decide(path, false, false)).toBe("allow");
    }
  });

  it("does not treat look-alike paths as public", () => {
    expect(decide("/prijava-lazna", false, false)).toBe("redirect");
    expect(decide("/api/auth/signin", false, false)).toBe("redirect");
  });

  it("lets everything through when the local dev bypass is active", () => {
    expect(decide("/", false, true)).toBe("allow");
  });
});
