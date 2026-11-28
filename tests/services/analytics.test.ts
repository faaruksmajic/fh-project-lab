import { describe, expect, it } from "vitest";
import type { Invoice } from "@/domain/types";
import { buildAnalytics } from "@/services/analytics";

let n = 0;
function inv(date: string, amount: number, extra: Partial<Invoice> = {}): Invoice {
  n += 1;
  return {
    id: `i${n}`,
    seq: n,
    number: `${n}-01/26`,
    date,
    client: { name: "Lupon Ventures d.o.o.", address: "" },
    kind: "domaca",
    currency: "BAM",
    items: [],
    paymentTermDays: 7,
    totals: { netMinor: amount, vatMinor: 0, grossMinor: amount, whtMinor: 0, payableMinor: amount, bamMinor: amount },
    amountBamMinor: amount,
    state: "Poslana",
    paymentStatus: "Plaćena",
    imported: false,
    reviewed: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    bf: String(n),
    ...extra,
  };
}

const rows = [
  inv("2026-01-15", 100_000),
  inv("2026-01-20", 50_000, { paymentStatus: "Nije plaćena", client: { name: "Finrelay", address: "" } }),
  inv("2026-03-01", 30_000, { state: "Stornirana", amountBamMinor: 0 }),
  inv("2025-12-01", 200_000, { client: { name: "Finrelay", address: "" } }),
  inv("2026-02-10", 70_000, { bf: undefined, paymentStatus: "Nije plaćena" }),
  inv("2026-02-11", 0, { bf: undefined, state: "Stornirana" }),
];

describe("buildAnalytics", () => {
  it("sums a year, leaving stornirane out of the amounts but counting them", () => {
    const a = buildAnalytics(rows, 2026, 2026);
    expect(a.invoicedMinor).toBe(150_000);
    expect(a.count).toBe(2);
    expect(a.stornoCount).toBe(2);
    expect(a.withoutBfCount).toBe(1);
    expect(a.withoutBfMinor).toBe(70_000);
    expect(a.averageMinor).toBe(75_000);
    expect(a.unpaidMinor).toBe(50_000);
    expect(a.unpaidCount).toBe(1);
  });

  it("sums all years, with a per-year table newest first", () => {
    const a = buildAnalytics(rows, "all", 2026);
    expect(a.byYear[0]).toEqual({ year: 2026, count: 2, amountMinor: 150_000, averageMinor: 75_000, unpaidMinor: 50_000 });
    expect(a.invoicedMinor).toBe(350_000);
  });

  it("splits the period by client, largest first, with each one's share", () => {
    const a = buildAnalytics(rows, "all", 2026);
    expect(a.byClient.map((c) => [c.name, c.amountMinor, c.count])).toEqual([
      ["Finrelay", 250_000, 2],
      ["Lupon Ventures d.o.o.", 100_000, 1],
    ]);
    expect(a.byClient[0].share).toBeCloseTo(250 / 350);
  });

  it("keeps the current year selectable even without invoices", () => {
    const a = buildAnalytics(rows, 2027, 2027);
    expect(a.years[0]).toBe(2027);
    expect(a.invoicedMinor).toBe(0);
    expect(a.averageMinor).toBe(0);
  });
});
