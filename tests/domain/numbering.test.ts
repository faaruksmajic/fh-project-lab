import { describe, expect, it } from "vitest";
import { formatNumber, nextNumber, nextSeq, parseNumber } from "@/domain/numbering";

describe("nextSeq / nextNumber", () => {
  it("continues across years: after 58 an invoice dated 2027-01-05 is 59", () => {
    const rows = [{ seq: 56 }, { seq: 58 }, { seq: 57 }];
    expect(nextSeq(rows)).toBe(59);
    expect(nextNumber(rows, "2027-01-05")).toEqual({ seq: 59, number: "59" });
  });

  it("counts stornirane and imported rows", () => {
    const rows = [
      { seq: 60, state: "Poslana", imported: true },
      { seq: 61, state: "Stornirana", imported: false },
    ];
    expect(nextSeq(rows)).toBe(62);
  });

  it("starts at 1 for no rows", () => {
    expect(nextSeq([])).toBe(1);
  });
});

describe("formatNumber", () => {
  it("is the plain running number, as printed on FH Project Lab's invoices", () => {
    expect(formatNumber(7, "2024-07-15")).toBe("7");
    expect(formatNumber(1000, "2030-03-01")).toBe("1000");
  });

  it("still refuses an invalid date or running number", () => {
    expect(() => formatNumber(7, "15.07.2024")).toThrow();
    expect(() => formatNumber(0, "2024-07-15")).toThrow();
  });
});

describe("parseNumber", () => {
  it("accepts padded and unpadded numbers", () => {
    expect(parseNumber("007-07/24")).toEqual({ ok: true, value: { seq: 7, month: 7, year: 24 } });
    expect(parseNumber("40-12/25")).toEqual({ ok: true, value: { seq: 40, month: 12, year: 25 } });
  });

  it.each(["058-11:26", "", "abc", "058-13/26", "058-1/26"])("rejects %j with a parse error", (input) => {
    const r = parseNumber(input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("invalid_number");
  });
});
