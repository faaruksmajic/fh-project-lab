import { beforeEach, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { entryAmountMinor, monthTotals, rateOn } from "@/domain/timesheet";
import type { User } from "@/domain/users";
import { buildRecordOfWork } from "@/import/recordOfWork";
import {
  allTimeTotals,
  authenticateAgent,
  createAgentToken,
  deleteEntry,
  importWorkbook,
  monthSheet,
  ownerFor,
  revokeAgentToken,
  saveEntry,
  setRate,
  sheetMonths,
} from "@/services/timesheet";
import { createMemoryStore, resetMemoryStore } from "@/store/memory";

let ids = 0;
let clock = Date.parse("2026-11-27T10:00:00Z");
const deps = () => ({ store: createMemoryStore(), newId: () => `id-${++ids}`, now: () => new Date(clock) });

const user = (id: string, over: Partial<User> = {}): User => ({
  id,
  email: `${id}@newfin.ba`,
  name: id,
  role: "user",
  access: ["timesheet"],
  passwordHash: "",
  sessionVersion: 1,
  active: true,
  createdAt: "2026-11-01T00:00:00.000Z",
  ...over,
});

beforeEach(async () => {
  resetMemoryStore();
  ids = 0;
  clock = Date.parse("2026-11-27T10:00:00Z");
  await createMemoryStore().saveUser(user("amra"));
  await createMemoryStore().saveUser(user("zlatan"));
});

describe("whose sheet", () => {
  it("is the admin's pick for the admin and always one's own for everyone else", () => {
    expect(ownerFor({ id: "boss", role: "admin" }, "amra")).toBe("amra");
    expect(ownerFor({ id: "boss", role: "admin" })).toBe("boss");
    expect(ownerFor({ id: "zlatan", role: "user" }, "amra")).toBe("zlatan");
  });
});

describe("rows", () => {
  it("adds and changes a row, reading hours typed as 7,5", async () => {
    const added = await saveEntry(deps(), "amra", { date: "2026-11-02", hours: "7,5", activity: " Daily " }, { source: "web" });
    expect(added.ok && added.value).toMatchObject({ userId: "amra", date: "2026-11-02", hours: 7.5, activity: "Daily", source: "web" });
    if (!added.ok) return;
    const changed = await saveEntry(deps(), "amra", { date: "2026-11-03", hours: 6, activity: "Daily" }, { id: added.value.id, source: "web" });
    expect(changed.ok && changed.value).toMatchObject({ id: added.value.id, date: "2026-11-03", hours: 6, source: "web" });
  });

  it("rejects bad dates and hours", async () => {
    for (const input of [
      { date: "2026-02-30", hours: 4, activity: "" },
      { date: "2026-11-02", hours: 0, activity: "" },
      { date: "2026-11-02", hours: 25, activity: "" },
      { date: "2026-11-02", hours: "abc", activity: "" },
    ]) {
      const r = await saveEntry(deps(), "amra", input, { source: "web" });
      expect(r.ok).toBe(false);
    }
  });

  it("never lets one user change or delete another user's row", async () => {
    const r = await saveEntry(deps(), "amra", { date: "2026-11-02", hours: 4, activity: "x" }, { source: "web" });
    if (!r.ok) throw new Error();
    expect((await saveEntry(deps(), "zlatan", { date: "2026-11-02", hours: 8, activity: "y" }, { id: r.value.id, source: "web" })).ok).toBe(false);
    expect((await deleteEntry(deps(), "zlatan", r.value.id)).ok).toBe(false);
    expect((await deleteEntry(deps(), "amra", r.value.id)).ok).toBe(true);
  });

  it("shows the months with rows plus the current one, oldest first", async () => {
    await saveEntry(deps(), "amra", { date: "2026-10-26", hours: 4, activity: "" }, { source: "web" });
    expect(await sheetMonths(createMemoryStore(), "amra", "2026-11-27")).toEqual(["2026-10", "2026-11"]);
    expect(await sheetMonths(createMemoryStore(), "amra", "2026-11-27", "2027-01")).toEqual(["2026-10", "2026-11", "2027-01"]);
  });
});

describe("satnica", () => {
  it("applies each rate from its day on, so a raise does not change earlier days", async () => {
    await setRate(deps(), "amra", { from: "2026-10-01", rate: "20", currency: "EUR" });
    const r = await setRate(deps(), "amra", { from: "2026-11-15", rate: "25,50", currency: "EUR" });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.rates.map((x) => x.rateMinor)).toEqual([2000, 2550]);
    expect(rateOn(r.value.rates, "2026-09-30")).toBeUndefined();
    expect(entryAmountMinor({ date: "2026-11-14", hours: 4 }, r.value.rates)).toEqual({ minor: 8000, currency: "EUR" });
    expect(entryAmountMinor({ date: "2026-11-15", hours: 4 }, r.value.rates)).toEqual({ minor: 10200, currency: "EUR" });
    expect(monthTotals([{ date: "2026-11-14", hours: 4 }, { date: "2026-11-20", hours: 2 }], r.value.rates)).toEqual({ hours: 6, amounts: { EUR: 13100 } });
  });

  it("replaces a rate that starts on the same day and rejects nonsense", async () => {
    await setRate(deps(), "amra", { from: "2026-11-01", rate: "20", currency: "KM" });
    const r = await setRate(deps(), "amra", { from: "2026-11-01", rate: "30", currency: "KM" });
    expect(r.ok && r.value.rates).toEqual([{ from: "2026-11-01", rateMinor: 3000, currency: "KM" }]);
    expect((await setRate(deps(), "amra", { from: "2026-11-01", rate: "-1", currency: "KM" })).ok).toBe(false);
    expect((await setRate(deps(), "amra", { from: "2026-11-01", rate: "10", currency: "USD" })).ok).toBe(false);
  });

  it("gives the month's sheet with its totals", async () => {
    await setRate(deps(), "amra", { from: "2026-11-01", rate: "10", currency: "KM" });
    await saveEntry(deps(), "amra", { date: "2026-11-02", hours: 6, activity: "" }, { source: "web" });
    await saveEntry(deps(), "amra", { date: "2026-10-30", hours: 4, activity: "" }, { source: "web" });
    const sheet = await monthSheet(createMemoryStore(), "amra", "2026-11");
    expect(sheet.entries).toHaveLength(1);
    expect(sheet.totals).toEqual({ hours: 6, amounts: { KM: 6000 } });
  });

  it("totals every month, each day at its own rate", async () => {
    await setRate(deps(), "amra", { from: "2026-10-01", rate: "10", currency: "KM" });
    await setRate(deps(), "amra", { from: "2026-11-01", rate: "20", currency: "KM" });
    await saveEntry(deps(), "amra", { date: "2026-10-30", hours: 4, activity: "" }, { source: "web" });
    await saveEntry(deps(), "amra", { date: "2026-11-02", hours: 6, activity: "" }, { source: "web" });
    expect(await allTimeTotals(createMemoryStore(), "amra")).toEqual({ hours: 10, amounts: { KM: 16000 }, from: "2026-10-30" });
    expect(await allTimeTotals(createMemoryStore(), "nobody")).toEqual({ hours: 0, amounts: {}, from: undefined });
  });
});

describe("Excel import", () => {
  const file = (entries: { date: string; hours: number; activity: string }[]) => ({
    name: "Record of work.xlsx",
    bytes: buildRecordOfWork({
      name: "Amra",
      entries: entries.map((e, i) => ({ id: String(i), userId: "x", source: "web" as const, createdAt: "", updatedAt: "", ...e })),
      months: [...new Set(entries.map((e) => e.date.slice(0, 7)))],
    }),
  });

  it("replaces the months in the file and leaves the others", async () => {
    await saveEntry(deps(), "amra", { date: "2026-09-10", hours: 3, activity: "septembar" }, { source: "web" });
    await saveEntry(deps(), "amra", { date: "2026-11-02", hours: 1, activity: "staro" }, { source: "web" });
    const r = await importWorkbook(deps(), "amra", file([
      { date: "2026-11-02", hours: 6, activity: "novo" },
      { date: "2026-11-03", hours: 5, activity: "novo 2" },
    ]));
    expect(r.ok && r.value).toEqual({ months: ["2026-11"], rows: 2, skippedSheets: [] });
    const rows = await createMemoryStore().listTimeEntries("amra");
    expect(rows.map((e) => [e.date, e.activity, e.source])).toEqual([
      ["2026-09-10", "septembar", "web"],
      ["2026-11-02", "novo", "import"],
      ["2026-11-03", "novo 2", "import"],
    ]);
  });

  it("rejects a missing, wrong-type or unreadable file without touching the sheet", async () => {
    await saveEntry(deps(), "amra", { date: "2026-11-02", hours: 1, activity: "ostaje" }, { source: "web" });
    expect((await importWorkbook(deps(), "amra", undefined)).ok).toBe(false);
    expect((await importWorkbook(deps(), "amra", { name: "x.pdf", bytes: new Uint8Array([1]) })).ok).toBe(false);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["bez tabele"]]), "A");
    const r = await importWorkbook(deps(), "amra", { name: "x.xlsx", bytes: new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer) });
    expect(r.ok).toBe(false);
    expect(await createMemoryStore().listTimeEntries("amra")).toHaveLength(1);
  });
});

describe("Claude Code tokens", () => {
  it("authenticates the token's user, and stops once the token is revoked", async () => {
    const amra = user("amra");
    const created = await createAgentToken(deps(), amra, "MacBook");
    if (!created.ok) throw new Error(created.error.message);
    expect(created.value.token).toMatch(/^nfd_[A-Za-z0-9_-]{43}$/);
    // Only the hash is stored.
    expect(JSON.stringify(await createMemoryStore().listAgentTokens("amra"))).not.toContain(created.value.token);

    expect((await authenticateAgent(deps(), created.value.token))?.id).toBe("amra");
    expect((await createMemoryStore().listAgentTokens("amra"))[0].lastUsedAt).toBeDefined();
    expect(await authenticateAgent(deps(), created.value.token + "x")).toBeUndefined();
    expect(await authenticateAgent(deps(), undefined)).toBeUndefined();

    expect((await revokeAgentToken(deps(), "zlatan", created.value.record.id)).ok).toBe(false);
    expect((await revokeAgentToken(deps(), "amra", created.value.record.id)).ok).toBe(true);
    expect(await authenticateAgent(deps(), created.value.token)).toBeUndefined();
  });

  it("stops working when the user is deactivated or loses the Timesheet", async () => {
    const created = await createAgentToken(deps(), user("amra"), "Mac");
    if (!created.ok) throw new Error();
    await createMemoryStore().saveUser(user("amra", { active: false }));
    expect(await authenticateAgent(deps(), created.value.token)).toBeUndefined();
    await createMemoryStore().saveUser(user("amra", { access: ["fakture"] }));
    expect(await authenticateAgent(deps(), created.value.token)).toBeUndefined();
  });

  it("is not made for a user without the Timesheet", async () => {
    expect((await createAgentToken(deps(), user("x", { access: [] }), "Mac")).ok).toBe(false);
  });
});
