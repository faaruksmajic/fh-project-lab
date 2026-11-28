import { describe, expect, it } from "vitest";
import type { Invoice } from "@/domain/types";
import {
  missingBf,
  buildDashboard,
  defaultFilters,
  needsReview,
  parseDashboardFilters,
  type DashboardFilters,
} from "@/services/dashboard";

const CURRENT_YEAR = 2026;

function inv(seq: number, date: string, overrides: Partial<Invoice> = {}): Invoice {
  const amount = overrides.amountBamMinor ?? 100000;
  return {
    id: `inv-${seq}`,
    seq,
    number: `${String(seq).padStart(3, "0")}-${date.slice(5, 7)}/${date.slice(2, 4)}`,
    date,
    client: { name: "Lupon Tech", address: "" },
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
    ...overrides,
  };
}

const register: Invoice[] = [
  inv(1, "2024-05-01", { client: { name: "Pcmc", address: "" }, amountBamMinor: 150000 }),
  inv(2, "2024-06-01", { client: { name: "Lupon Tech", address: "" }, amountBamMinor: 120000, paymentStatus: "Nije plaćena" }),
  inv(3, "2025-01-01", { client: { name: "Lupon Tech", address: "" }, amountBamMinor: 130000, imported: true, importNote: "Broj bez vodećih nula" }),
  inv(4, "2025-10-01", { client: { name: "Lupon Sarajevo", address: "" }, amountBamMinor: 99999, imported: true, importNote: "Duplikat broja 004-10/25", reviewed: true }),
  inv(5, "2026-03-01", { client: { name: "Horvath Saudi Arabia LLC", address: "" }, amountBamMinor: 2520941, paymentStatus: "Nije plaćena" }),
  // Stornirana: the register amount is 0 while `totals` still carry the pre-storno figure.
  { ...inv(6, "2026-11-01", { client: { name: "Lupon Tech", address: "" }, amountBamMinor: 400000 }), state: "Stornirana", amountBamMinor: 0 },
  inv(7, "2026-11-02", { client: { name: "Finrelay", address: "" }, amountBamMinor: 300000, state: "Izdata", paymentStatus: "Nije plaćena" }),
  inv(8, "2026-11-03", { client: { name: "Lupon Tech", address: "" }, amountBamMinor: 50000, paymentStatus: "Nije plaćena" }),
];

const filters = (overrides: Partial<DashboardFilters> = {}): DashboardFilters => ({
  ...defaultFilters(CURRENT_YEAR),
  ...overrides,
});

describe("buildDashboard", () => {
  it("defaults to the current year and lists its invoices by running number, newest first", () => {
    const view = buildDashboard(register, filters(), CURRENT_YEAR);

    expect(view.registerEmpty).toBe(false);
    expect(view.rows.map((r) => r.seq)).toEqual([8, 7, 6, 5]);
  });

  it("totals for 2026 exclude a Stornirana invoice", () => {
    const view = buildDashboard(register, filters({ year: 2026 }), CURRENT_YEAR);

    expect(view.invoicedBamMinor).toBe(2520941 + 300000 + 50000);
    expect(view.yearTotals).toEqual([{ year: 2026, invoicedBamMinor: 2520941 + 300000 + 50000 }]);
  });

  it("nenaplaćeno sums only Nije plaćena, non-storno rows across all years", () => {
    const view = buildDashboard(register, filters({ year: 2026 }), CURRENT_YEAR);

    // 2024 unpaid (120000) counts although 2024 is not the selected year;
    // the storno row is Plaćena anyway but would be excluded by state regardless.
    expect(view.unpaidBamMinor).toBe(120000 + 2520941 + 300000 + 50000);
  });

  it("counts the invoices behind each total and the rows still to review", () => {
    const view = buildDashboard(register, filters({ client: "pcmc" }), CURRENT_YEAR);

    // 2026 without the storno row; the client filter does not narrow the overview.
    expect(view.invoicedCount).toBe(3);
    expect(view.unpaidCount).toBe(4);
    expect(view.reviewCount).toBe(1);
    expect(buildDashboard(register, filters({ year: "all" }), CURRENT_YEAR).invoicedCount).toBe(7);
  });

  it("charts the selected year by month and all years by year, stornirane left out", () => {
    const year = buildDashboard(register, filters({ year: 2026 }), CURRENT_YEAR).chart;
    expect(year).toHaveLength(12);
    expect(year[2]).toMatchObject({ label: "Mar", title: "Mart 2026", bamMinor: 2520941, count: 1 });
    expect(year[10]).toMatchObject({ label: "Nov", bamMinor: 350000, count: 2 });
    expect(year[0]).toMatchObject({ bamMinor: 0, count: 0 });

    const all = buildDashboard(register, filters({ year: "all" }), CURRENT_YEAR).chart;
    expect(all.map((b) => b.label)).toEqual(["2024", "2025", "2026"]);
    expect(all[2]).toMatchObject({ bamMinor: 2870941, count: 3 });
  });

  it("nenaplaćeno ignores the client, payment and review filters", () => {
    const unpaidTotal = buildDashboard(register, filters({ year: "all" }), CURRENT_YEAR).unpaidBamMinor;

    expect(buildDashboard(register, filters({ client: "pcmc" }), CURRENT_YEAR).unpaidBamMinor).toBe(unpaidTotal);
    expect(buildDashboard(register, filters({ payment: "Plaćena" }), CURRENT_YEAR).unpaidBamMinor).toBe(unpaidTotal);
    expect(buildDashboard(register, filters({ review: true }), CURRENT_YEAR).unpaidBamMinor).toBe(unpaidTotal);
  });

  it("the storno row stays in the list with its number and a zero amount", () => {
    const view = buildDashboard(register, filters({ year: 2026 }), CURRENT_YEAR);
    const storno = view.rows.find((r) => r.seq === 6);

    expect(storno?.state).toBe("Stornirana");
    expect(storno?.amountBamMinor).toBe(0);
  });

  it("filter by client returns only that client's rows across years", () => {
    const view = buildDashboard(register, filters({ year: "all", client: "lupontech" }), CURRENT_YEAR);

    expect(view.rows.map((r) => r.seq)).toEqual([8, 6, 3, 2]);
    expect(view.rows.every((r) => r.client.name === "Lupon Tech")).toBe(true);
  });

  it("matches the client filter on the normalized name, not the exact spelling", () => {
    const rows = [...register, inv(9, "2026-11-03", { client: { name: "lupon  tech", address: "" } })];
    const view = buildDashboard(rows, filters({ year: "all", client: "lupontech" }), CURRENT_YEAR);

    expect(view.rows.map((r) => r.seq)).toEqual([9, 8, 6, 3, 2]);
  });

  it("filter by payment status", () => {
    const view = buildDashboard(register, filters({ year: "all", payment: "Nije plaćena" }), CURRENT_YEAR);

    expect(view.rows.map((r) => r.seq)).toEqual([8, 7, 5, 2]);
  });

  it("the Za provjeru filter returns only flagged rows not marked Provjereno", () => {
    const view = buildDashboard(register, filters({ year: "all", review: true }), CURRENT_YEAR);

    expect(view.rows.map((r) => r.seq)).toEqual([3]);
  });

  it("Sve godine lists every row and gives per-year subtotals, newest year first", () => {
    const view = buildDashboard(register, filters({ year: "all" }), CURRENT_YEAR);

    expect(view.rows.map((r) => r.seq)).toEqual([8, 7, 6, 5, 4, 3, 2, 1]);
    expect(view.yearTotals).toEqual([
      { year: 2026, invoicedBamMinor: 2520941 + 300000 + 50000 },
      { year: 2025, invoicedBamMinor: 130000 + 99999 },
      { year: 2024, invoicedBamMinor: 150000 + 120000 },
    ]);
    expect(view.invoicedBamMinor).toBe(2520941 + 300000 + 50000 + 130000 + 99999 + 150000 + 120000);
  });

  it("offers every register year plus the current one, and the distinct clients by name", () => {
    const view = buildDashboard(register.filter((r) => r.date < "2026"), filters({ year: "all" }), CURRENT_YEAR);

    expect(view.years).toEqual([2026, 2025, 2024]);
    expect(view.clients).toEqual([
      { key: "luponsarajevo", name: "Lupon Sarajevo" },
      { key: "lupontech", name: "Lupon Tech" },
      { key: "pcmc", name: "Pcmc" },
    ]);
  });

  it("reports an empty register and no rows", () => {
    const view = buildDashboard([], filters(), CURRENT_YEAR);

    expect(view.registerEmpty).toBe(true);
    expect(view.rows).toEqual([]);
    expect(view.invoicedBamMinor).toBe(0);
    expect(view.unpaidBamMinor).toBe(0);
    expect(view.years).toEqual([2026]);
  });

  it("filters that match nothing leave the register non-empty with no rows", () => {
    const view = buildDashboard(register, filters({ year: 2023 }), CURRENT_YEAR);

    expect(view.registerEmpty).toBe(false);
    expect(view.rows).toEqual([]);
    expect(view.invoicedBamMinor).toBe(0);
  });
});

describe("needsReview", () => {
  it("is true only for an imported row with a note that is not yet reviewed", () => {
    expect(needsReview(register[2])).toBe(true);
    expect(needsReview(register[3])).toBe(false);
    expect(needsReview(register[0])).toBe(false);
    expect(needsReview(inv(1, "2024-01-01", { imported: true }))).toBe(false);
  });
});

describe("missingBf", () => {
  it("flags only invoices made in the app, not stornirane, with no BF entered", () => {
    expect(missingBf(inv(1, "2026-01-01", { imported: false }))).toBe(true);
    expect(missingBf(inv(2, "2026-01-01", { imported: false, bf: "  " }))).toBe(true);
    expect(missingBf(inv(3, "2026-01-01", { imported: false, bf: "BF-1" }))).toBe(false);
    expect(missingBf(inv(4, "2026-01-01", { imported: false, state: "Stornirana" }))).toBe(false);
    expect(missingBf(inv(5, "2026-01-01", { imported: true }))).toBe(false);
  });

  it("is a filter and a count across all years", () => {
    const rows = [inv(1, "2025-01-01", { imported: false }), inv(2, "2026-01-01", { imported: false, bf: "X" }), inv(3, "2026-02-01", { imported: true })];
    const view = buildDashboard(rows, filters({ year: "all", missingBf: true }), CURRENT_YEAR);
    expect(view.rows.map((r) => r.seq)).toEqual([1]);
    expect(view.missingBfCount).toBe(1);
  });
});

describe("parseDashboardFilters", () => {
  it("defaults to the current year with no other filters", () => {
    expect(parseDashboardFilters({}, CURRENT_YEAR)).toEqual({ year: CURRENT_YEAR, review: false, missingBf: false });
  });

  it("reads year, client, payment and review from the URL", () => {
    expect(
      parseDashboardFilters({ godina: "2025", klijent: "lupontech", placanje: "neplacena", provjera: "1", bezbf: "1" }, CURRENT_YEAR),
    ).toEqual({ year: 2025, client: "lupontech", payment: "Nije plaćena", review: true, missingBf: true });
    expect(parseDashboardFilters({ godina: "sve", placanje: "placena" }, CURRENT_YEAR)).toEqual({
      year: "all",
      payment: "Plaćena",
      review: false,
      missingBf: false,
    });
  });

  it("falls back to the current year and ignores unknown values", () => {
    expect(parseDashboardFilters({ godina: "abc", placanje: "x", klijent: "" }, CURRENT_YEAR)).toEqual({
      year: CURRENT_YEAR,
      review: false,
      missingBf: false,
    });
    expect(parseDashboardFilters({ godina: ["2024", "2025"] }, CURRENT_YEAR).year).toBe(CURRENT_YEAR);
  });
});

describe("handed-over filter", () => {
  const rows = [inv(1, "2026-02-01", { handedOver: true }), inv(2, "2026-03-01")];

  it("parses predaja from the URL", () => {
    expect(parseDashboardFilters({ predaja: "predate" }, CURRENT_YEAR).handedOver).toBe(true);
    expect(parseDashboardFilters({ predaja: "nepredate" }, CURRENT_YEAR).handedOver).toBe(false);
    expect(parseDashboardFilters({ predaja: "x" }, CURRENT_YEAR).handedOver).toBeUndefined();
  });

  it("keeps only handed-over or only not handed-over invoices", () => {
    const base = defaultFilters(CURRENT_YEAR);
    expect(buildDashboard(rows, { ...base, handedOver: true }, CURRENT_YEAR).rows.map((r) => r.seq)).toEqual([1]);
    expect(buildDashboard(rows, { ...base, handedOver: false }, CURRENT_YEAR).rows.map((r) => r.seq)).toEqual([2]);
    expect(buildDashboard(rows, base, CURRENT_YEAR).rows).toHaveLength(2);
  });
});
