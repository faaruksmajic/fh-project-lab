import { describe, expect, it, vi } from "vitest";
import * as nodeCrypto from "node:crypto";
import { passwordMatches } from "@/auth/password";

vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  return { ...actual, timingSafeEqual: vi.fn(actual.timingSafeEqual) };
});

describe("passwordMatches", () => {
  it("accepts the configured password and nothing else", () => {
    expect(passwordMatches("correct horse", "correct horse")).toBe(true);
    expect(passwordMatches("correct horsE", "correct horse")).toBe(false);
    expect(passwordMatches("", "correct horse")).toBe(false);
    expect(passwordMatches("correct horse ", "correct horse")).toBe(false);
  });

  it("fails closed when no password is configured", () => {
    expect(passwordMatches("", undefined)).toBe(false);
    expect(passwordMatches("", "")).toBe(false);
  });

  it("compares fixed-length digests in constant time, whatever the input lengths", () => {
    const compare = vi.mocked(nodeCrypto.timingSafeEqual);
    compare.mockClear();
    passwordMatches("a", "a much longer configured password");
    expect(compare).toHaveBeenCalledTimes(1);
    const [a, b] = compare.mock.calls[0] as [Buffer, Buffer];
    expect(a.byteLength).toBe(32);
    expect(b.byteLength).toBe(32);
  });
});
