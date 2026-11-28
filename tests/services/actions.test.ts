import { beforeEach, describe, expect, it, vi } from "vitest";

const requireSessionMock = vi.fn();
const getStoreMock = vi.fn();

vi.mock("@/auth/session", async () => {
  const actual = await vi.importActual<typeof import("@/auth/session")>("@/auth/session");
  return { ...actual, requireSession: () => requireSessionMock() };
});
vi.mock("@/store", () => ({ getStore: (...args: unknown[]) => getStoreMock(...args) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

import { UnauthorizedError } from "@/auth/session";
import { markSentAction, setBfAction } from "@/app/fakture/actions";
import { saveClientAction } from "@/app/klijenti/actions";

beforeEach(() => {
  requireSessionMock.mockReset();
  getStoreMock.mockReset();
});

describe("server actions without a session", () => {
  it("rejects an invoice action before the store is touched", async () => {
    requireSessionMock.mockRejectedValue(new UnauthorizedError("no_session"));

    const state = await markSentAction("inv-1");

    expect(state.error).toBe("Niste prijavljeni ili nemate pristup.");
    expect(state.sessionExpired).toBe(true);
    expect(getStoreMock).not.toHaveBeenCalled();
  });

  it("rejects a form action and reports the expired session", async () => {
    requireSessionMock.mockRejectedValue(new UnauthorizedError("expired"));
    const form = new FormData();
    form.set("bf", "BF-1");

    const state = await setBfAction("inv-1", {}, form);

    expect(state.sessionExpired).toBe(true);
    expect(state.error).toBe("Sesija je istekla. Prijavite se ponovo.");
    expect(getStoreMock).not.toHaveBeenCalled();
  });

  it("rejects a client action before the store is touched", async () => {
    requireSessionMock.mockRejectedValue(new UnauthorizedError("no_session"));

    const state = await saveClientAction({}, new FormData());

    expect(state.sessionExpired).toBe(true);
    expect(getStoreMock).not.toHaveBeenCalled();
  });
});
