import { beforeEach, describe, expect, it, vi } from "vitest";
import { activityPage, ACTIVITY_PAGE_SIZE, changedFields, logActivity } from "@/services/activity";
import { createMemoryStore, resetMemoryStore } from "@/store/memory";

beforeEach(() => resetMemoryStore());

describe("activity log", () => {
  it("keeps each area separate, newest first, and pages back to older events", async () => {
    const store = createMemoryStore();
    let t = Date.parse("2026-11-05T08:00:00Z");
    const now = () => new Date((t += 60_000));
    await logActivity({ store, now }, { area: "klijenti", action: "Klijent dodan", subject: "SwiftX" });
    for (let i = 0; i < ACTIVITY_PAGE_SIZE + 2; i++) await logActivity({ store, now }, { area: "fakture", action: `F${i}` });

    const klijenti = await activityPage(store, "klijenti");
    expect(klijenti.events.map((e) => e.action)).toEqual(["Klijent dodan"]);
    expect(klijenti.olderThan).toBeUndefined();

    const first = await activityPage(store, "fakture");
    expect(first.events).toHaveLength(ACTIVITY_PAGE_SIZE);
    expect(first.events[0].action).toBe(`F${ACTIVITY_PAGE_SIZE + 1}`);
    const older = await activityPage(store, "fakture", first.olderThan);
    expect(older.events.map((e) => e.action)).toEqual(["F1", "F0"]);
    expect(older.olderThan).toBeUndefined();
    expect((await activityPage(store, "obracun")).events).toEqual([]);
  });

  it("never fails the change it records when the log cannot be written", async () => {
    const store = createMemoryStore();
    store.appendActivity = () => Promise.reject(new Error("db down"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(logActivity({ store }, { area: "postavke", action: "x" })).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("names changed fields, with before and after for short values", () => {
    const before = { name: "SwiftX", address: "Ulica 1\nSarajevo", paymentTermDays: 30, vatNumber: undefined as string | undefined };
    const after = { ...before, address: "Ulica 2\nSarajevo", paymentTermDays: 45, vatNumber: "123" };
    expect(changedFields(before, after, { name: "naziv", address: "adresa", paymentTermDays: "rok plaćanja", vatNumber: "PDV broj" })).toEqual([
      "adresa",
      "rok plaćanja: 30 → 45",
      "PDV broj: – → 123",
    ]);
  });
});
