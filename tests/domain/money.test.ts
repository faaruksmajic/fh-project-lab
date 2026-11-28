import { describe, expect, it } from "vitest";
import {
  computeTotals,
  decimalToMinor,
  formatMoney,
  lineTotalMinor,
  parseDecimalInput,
} from "@/domain/money";

describe("computeTotals", () => {
  it("foreign 54000,00 SAR with 5% WHT at 0.466841 BAM/SAR: BAM is based on the amount after WHT", () => {
    const t = computeTotals(
      "inostrana",
      [{ description: "Consulting", quantity: 1, unitPriceMinor: 5_400_000 }],
      5,
      "0.466841",
    );
    expect(t.netMinor).toBe(5_400_000);
    expect(t.vatMinor).toBe(0);
    expect(t.grossMinor).toBe(5_400_000);
    expect(t.whtMinor).toBe(270_000);
    expect(t.payableMinor).toBe(5_130_000);
    expect(t.bamMinor).toBe(2_394_894);
    expect(formatMoney(-t.whtMinor)).toBe("-2700,00");
    expect(formatMoney(t.payableMinor)).toBe("51300,00");
    expect(formatMoney(t.bamMinor)).toBe("23948,94");
  });

  it("foreign with 0% WHT pays the full gross", () => {
    const t = computeTotals(
      "inostrana",
      [{ description: "X", quantity: 1, unitPriceMinor: 10_000 }],
      0,
      "2",
    );
    expect(t.whtMinor).toBe(0);
    expect(t.payableMinor).toBe(10_000);
    expect(t.bamMinor).toBe(20_000);
  });

  it("domestic 1 x 9779,00 totals 9779,00 with PDV 0,00 and BAM equal to gross", () => {
    const t = computeTotals("domaca", [
      { description: "Usluge", quantity: 1, unitPriceMinor: 977_900 },
    ]);
    expect(formatMoney(t.grossMinor)).toBe("9779,00");
    expect(formatMoney(t.vatMinor)).toBe("0,00");
    expect(t.whtMinor).toBe(0);
    expect(t.payableMinor).toBe(977_900);
    expect(t.bamMinor).toBe(977_900);
  });

  it("foreign without a rate is rejected", () => {
    expect(() =>
      computeTotals("inostrana", [{ description: "X", quantity: 1, unitPriceMinor: 100 }], 5),
    ).toThrow();
  });
});

describe("minor-unit rounding without float drift", () => {
  it("unit price 0,333 BAM rounds to 0,33 and 3 x 0,33 is exactly 0,99", () => {
    const unit = decimalToMinor("0.333");
    expect(unit).toBe(33);
    const t = computeTotals("domaca", [{ description: "X", quantity: 3, unitPriceMinor: unit }]);
    expect(t.grossMinor).toBe(99);
    expect(formatMoney(t.grossMinor)).toBe("0,99");
  });

  it("fractional quantity is multiplied exactly and rounded half-up", () => {
    // 1.005 * 1000 is 1004.9999999999999 in floating point
    expect(lineTotalMinor({ description: "X", quantity: 1.005, unitPriceMinor: 1000 })).toBe(1005);
    // 2.5 * 0,01 = 0,025 rounds half-up to 0,03
    expect(lineTotalMinor({ description: "X", quantity: 2.5, unitPriceMinor: 1 })).toBe(3);
    // 0.333 * 3,00 = 0,999 rounds to 1,00
    expect(lineTotalMinor({ description: "X", quantity: 0.333, unitPriceMinor: 300 })).toBe(100);
  });

  it("sums rounded line totals", () => {
    const t = computeTotals("domaca", [
      { description: "A", quantity: 0.1, unitPriceMinor: 100 },
      { description: "B", quantity: 0.2, unitPriceMinor: 100 },
    ]);
    expect(t.grossMinor).toBe(30);
  });
});

describe("formatMoney", () => {
  it("uses comma decimals and no thousands separator", () => {
    expect(formatMoney(977_900)).toBe("9779,00");
    expect(formatMoney(5)).toBe("0,05");
    expect(formatMoney(0)).toBe("0,00");
    expect(formatMoney(123_456_789)).toBe("1234567,89");
    expect(formatMoney(-270_000)).toBe("-2700,00");
  });
});

describe("parseDecimalInput", () => {
  it("accepts comma and dot as the same value", () => {
    const a = parseDecimalInput("0,466841");
    const b = parseDecimalInput("0.466841");
    expect(a).toEqual({ ok: true, value: "0.466841" });
    expect(b).toEqual(a);
  });

  it("accepts integers and trims whitespace", () => {
    expect(parseDecimalInput(" 54000 ")).toEqual({ ok: true, value: "54000" });
  });

  it.each(["1.000,50", "1,000.50", "abc", "", "  ", "1,2,3", "-"])(
    "rejects %j with a field error",
    (input) => {
      const r = parseDecimalInput(input);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error.code).toBe("invalid_decimal");
        expect(r.error.message).toMatch(/\S/);
      }
    },
  );
});
