import { describe, expect, it } from "vitest";
import { invoiceInputSchema } from "@/domain/validation";

const line = (overrides: Record<string, string> = {}) => ({
  description: "Usluge",
  quantity: "1",
  unitPrice: "9779,00",
  net: "9779,00",
  vat: "0,00",
  total: "9779,00",
  ...overrides,
});

const base = {
  date: "2026-11-05",
  kind: "domaca",
  currency: "BAM",
  clientId: "c1",
  client: { name: "Klijent d.o.o.", address: "Ulica 1\nSarajevo", idNumber: "4200000000000" },
  paymentTermDays: 7,
  items: [line()],
  totals: { net: "9779,00", vat: "0,00", gross: "9779,00" },
};

const foreign = {
  ...base,
  kind: "inostrana",
  currency: "SAR",
  items: [line({ description: "Consulting", unitPrice: "54000.00", net: "54000.00", total: "54000.00" })],
  totals: { gross: "54000", vat: "0", wht: "2700", payable: "51300", bam: "23840,48" },
  whtPercent: "5",
  rateNote: "1 SAR = 0,464728 BAM",
};

function issuePaths(input: unknown): string[] {
  const r = invoiceInputSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
}

describe("invoiceInputSchema", () => {
  it("takes every line amount as entered, converted to minor units", () => {
    const r = invoiceInputSchema.parse({ ...base, items: [line({ quantity: "2", net: "100", vat: "17", total: "117" })] });
    expect(r.items[0]).toEqual({
      description: "Usluge",
      quantity: 2,
      unitPriceMinor: 977_900,
      netMinor: 10_000,
      vatMinor: 1_700,
      totalMinor: 11_700,
    });
    expect(r.totals).toEqual({ net: 977_900, vat: 0, gross: 977_900 });
  });

  it("parses a foreign invoice with its entered totals and note", () => {
    const r = invoiceInputSchema.parse(foreign);
    expect(r.totals).toEqual({ gross: 5_400_000, vat: 0, wht: 270_000, payable: 5_130_000, bam: 2_384_048 });
    expect(r.whtPercent).toBe(5);
    expect(r.rateNote).toBe("1 SAR = 0,464728 BAM");
  });

  it("requires at least one line item", () => {
    expect(issuePaths({ ...base, items: [] })).toContain("items");
  });

  it("requires quantity greater than zero", () => {
    expect(issuePaths({ ...base, items: [line({ quantity: "0" })] })).toContain("items.0.quantity");
  });

  it("reports each line amount that is not a number under its own path", () => {
    const paths = issuePaths({ ...base, items: [line({ unitPrice: "1.000,50", net: "", vat: "x", total: "" })] });
    expect(paths).toEqual(
      expect.arrayContaining(["items.0.unitPrice", "items.0.net", "items.0.vat", "items.0.total"]),
    );
  });

  it("requires the domestic totals", () => {
    const paths = issuePaths({ ...base, totals: { net: "", vat: "", gross: "" } });
    expect(paths).toEqual(expect.arrayContaining(["totals.net", "totals.vat", "totals.gross"]));
  });

  it("requires the amount for payment and the BAM amount on a foreign invoice", () => {
    const paths = issuePaths({ ...foreign, totals: { gross: "54000", vat: "0" } });
    expect(paths).toContain("totals.payable");
    expect(paths).toContain("totals.bam");
  });

  it("rejects WHT above 100%", () => {
    expect(issuePaths({ ...foreign, whtPercent: "101" })).toContain("whtPercent");
  });

  it("requires a date", () => {
    expect(issuePaths({ ...base, date: "" })).toContain("date");
  });
});
