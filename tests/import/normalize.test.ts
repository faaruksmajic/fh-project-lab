import { describe, expect, it } from "vitest";
import { nextSeq } from "@/domain/numbering";
import {
  type SourceRow,
  normalizeClientName,
  normalizeRows,
  toInvoice,
} from "@/import/normalize";

function row(year: number, rowNo: number, client: unknown, number: unknown, amount: unknown): SourceRow {
  return { year, row: rowNo, client, number, amount };
}

describe("normalizeClientName", () => {
  it("collapses case and whitespace and applies the alias list", () => {
    expect(normalizeClientName("Lupon tech")).toBe("Lupon Technologies d.o.o.");
    expect(normalizeClientName("LuponTech")).toBe("Lupon Technologies d.o.o.");
    expect(normalizeClientName("Lupon Technologies")).toBe("Lupon Technologies d.o.o.");
    expect(normalizeClientName("  lupon   tech ")).toBe("Lupon Technologies d.o.o.");
    expect(normalizeClientName("Horvat")).toBe("Horvath Saudi Arabia LLC");
    expect(normalizeClientName("Horvath Saudi Arabia LLC")).toBe("Horvath Saudi Arabia LLC");
  });

  it("treats Lupon Sarajevo and Lupon Ventures as one company and keeps others separate", () => {
    expect(normalizeClientName("Lupon Sarajevo")).toBe("Lupon Ventures d.o.o.");
    expect(normalizeClientName("Lupon Ventures")).toBe("Lupon Ventures d.o.o.");
    expect(normalizeClientName("Pcmc")).toBe("PCMC Engineering d.o.o.");
    expect(normalizeClientName("Effective digital")).toBe("Effective Digital");
    expect(normalizeClientName("Finrelay")).toBe("Finrelay");
  });
});

describe("normalizeRows", () => {
  it("imports both rows of a duplicated number and flags each one", () => {
    const { rows, errors } = normalizeRows([
      row(2024, 2, "Effective digital", "007-07/24", 2937.57),
      row(2024, 3, "Effective digital", "007-07/24", 2937.57),
    ]);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.number).toBe("007-07/24");
      expect(r.seq).toBe(7);
      expect(r.amountBamMinor).toBe(293757);
      expect(r.flags).toEqual(["Duplikat broja 007-07/24"]);
    }
  });

  it("flags the same running number used with a different number, naming the other one", () => {
    const { rows } = normalizeRows([
      row(2024, 2, "Finrelay", "011-09/24", 3895.47),
      row(2024, 3, "Lupon Ventures", "011-10/24", 3500),
    ]);
    expect(rows[0].flags).toEqual(["Isti redni broj kao 011-10/24"]);
    expect(rows[1].flags).toEqual(["Isti redni broj kao 011-09/24"]);
  });

  it("keeps an unpadded number as written, parses its running number and flags it", () => {
    const { rows } = normalizeRows([row(2025, 2, "LuponTech", "40-12/25", 8801.1)]);
    expect(rows[0].number).toBe("40-12/25");
    expect(rows[0].seq).toBe(40);
    expect(rows[0].date).toBe("2025-12-01");
    expect(rows[0].amountBamMinor).toBe(880110);
    expect(rows[0].flags).toEqual(["Broj bez vodećih nula"]);
  });

  it("imports the STORNO row as Stornirana with amount 0", () => {
    const { rows } = normalizeRows([row(2024, 2, "Effective digital", "021-12/24", "STORNO")]);
    expect(rows[0]).toMatchObject({
      number: "021-12/24",
      seq: 21,
      state: "Stornirana",
      amountBamMinor: 0,
      flags: [],
    });
  });

  it("normalizes client names and keeps the original when it changed", () => {
    const { rows } = normalizeRows([
      row(2025, 2, "Lupon tech", "022-01/25", 1200),
      row(2025, 3, "LuponTech", "030-06/25", 1300),
      row(2025, 4, "Lupon Tech", "035-09/25", 1400),
      row(2025, 5, "Lupon Sarajevo", "036-10/25", 999.99),
      row(2024, 2, "Horvat", "015-11/24", 23948.94),
    ]);
    expect(rows.map((r) => r.clientName)).toEqual([
      "Lupon Technologies d.o.o.",
      "Lupon Technologies d.o.o.",
      "Lupon Technologies d.o.o.",
      "Lupon Ventures d.o.o.",
      "Horvath Saudi Arabia LLC",
    ]);
    expect(rows.map((r) => r.originalClientName)).toEqual([
      "Lupon tech",
      "LuponTech",
      "Lupon Tech",
      "Lupon Sarajevo",
      "Horvat",
    ]);
    expect(rows[3].amountBamMinor).toBe(99999);
  });

  it("skips header, blank and total rows", () => {
    const { rows, errors } = normalizeRows([
      row(2024, 1, "Naziv klijenta", "Broj fakture", "Iznos fakture"),
      row(2024, 2, "Lupon Ventures", "001-05/24", 3000),
      row(2024, 3, null, null, null),
      row(2024, 4, "", "", ""),
      row(2024, 5, null, "Ukupno", 3000),
      row(2024, 6, null, null, 3000),
    ]);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ year: 2024, row: 2, number: "001-05/24", seq: 1, date: "2024-05-01" });
  });

  it("reports a row whose number cannot be parsed as an error instead of importing it", () => {
    const { rows, errors } = normalizeRows([
      row(2024, 2, "Pcmc", "bez broja", 100),
      row(2024, 3, "Pcmc", "002-05/24", 1500),
    ]);
    expect(rows).toHaveLength(1);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ year: 2024, row: 2, clientName: "Pcmc", number: "bez broja" });
    expect(errors[0].message).toContain("bez broja");
  });

  it("keeps a row with a valid number but an unreadable amount, at 0 and flagged, so its number stays used", () => {
    const { rows, errors } = normalizeRows([row(2024, 2, "Pcmc", "002-05/24", "n/a")]);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ seq: 2, number: "002-05/24", amountBamMinor: 0, state: "Poslana" });
    expect(rows[0].flags.join(" ")).toContain("Neispravan iznos");
  });

  it("keeps a row with a valid number but no client name, flagged, so its number stays used", () => {
    const { rows, errors } = normalizeRows([row(2026, 17, "", "058-11/26", 23840.48)]);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ seq: 58, clientName: "(nepoznat klijent)", amountBamMinor: 2384048 });
    expect(rows[0].flags.join(" ")).toContain("Nedostaje naziv klijenta");
    expect(nextSeq(rows)).toBe(59);
  });

  it("accepts amounts written as text with a comma decimal", () => {
    const { rows } = normalizeRows([row(2024, 2, "Pcmc", "002-05/24", "1500,50")]);
    expect(rows[0].amountBamMinor).toBe(150050);
  });
});

describe("toInvoice", () => {
  const base = normalizeRows([
    row(2025, 6, "LuponTech", "40-12/25", 8801.1),
    row(2024, 10, "Effective digital", "021-12/24", "STORNO"),
  ]).rows;

  it("maps a normalized row to an imported, paid, sent invoice with one consistent line item", () => {
    const inv = toInvoice(base[0], { id: "inv-a", clientId: "cl-a", createdAt: "2026-11-03T10:00:00.000Z" });
    expect(inv).toMatchObject({
      id: "inv-a",
      seq: 40,
      number: "40-12/25",
      date: "2025-12-01",
      clientId: "cl-a",
      client: { name: "Lupon Technologies d.o.o." },
      kind: "domaca",
      currency: "BAM",
      items: [{ description: "Uvezeno iz evidencije", quantity: 1, unitPriceMinor: 880110 }],
      amountBamMinor: 880110,
      state: "Poslana",
      paymentStatus: "Plaćena",
      imported: true,
      importNote: "Broj bez vodećih nula",
      reviewed: false,
      idempotencyKey: "import:2025:6",
      createdAt: "2026-11-03T10:00:00.000Z",
    });
    expect(inv.totals.grossMinor).toBe(880110);
    expect(inv.totals.bamMinor).toBe(880110);
    expect(inv.totals.vatMinor).toBe(0);
  });

  it("maps the storno row to Stornirana with zero amounts and no note", () => {
    const inv = toInvoice(base[1], { id: "inv-b", createdAt: "2026-11-03T10:00:00.000Z" });
    expect(inv).toMatchObject({
      state: "Stornirana",
      amountBamMinor: 0,
      imported: true,
      paymentStatus: "Plaćena",
      idempotencyKey: "import:2024:10",
    });
    expect(inv.totals.grossMinor).toBe(0);
    expect(inv.importNote).toBeUndefined();
    expect(inv.clientId).toBeUndefined();
  });

  it("feeds the numbering: the next running number follows the highest imported one", () => {
    const invoices = base.map((r, i) => toInvoice(r, { id: `inv-${i}`, createdAt: "2026-11-03T10:00:00.000Z" }));
    expect(nextSeq(invoices)).toBe(41);
  });
});
