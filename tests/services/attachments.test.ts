import { beforeEach, describe, expect, it } from "vitest";
import { computeTotals } from "@/domain/money";
import type { Invoice } from "@/domain/types";
import { renderInvoicePdf } from "@/pdf/render";
import { attachByNumber, findInvoiceDate, findInvoiceNumber, fixImportedDates, numberKey } from "@/services/attachments";
import { createMemoryStore, resetMemoryStore, seedMemoryStore } from "@/store/memory";

function row(id: string, number: string, client: string, amountMinor: number, extra: Partial<Invoice> = {}): Invoice {
  const items = [{ description: "Usluge", quantity: 1, unitPriceMinor: amountMinor }];
  const totals = computeTotals("domaca", items);
  return {
    id,
    seq: Number(number.split("-")[0]),
    number,
    date: "2024-12-01",
    client: { name: client, address: "Ulica 1, Sarajevo" },
    kind: "domaca",
    currency: "BAM",
    items,
    paymentTermDays: 7,
    totals,
    amountBamMinor: amountMinor,
    state: "Poslana",
    paymentStatus: "Plaćena",
    imported: true,
    reviewed: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...extra,
  };
}

/** A PDF that reads like one of the company's earlier invoices. */
async function earlierPdf(invoice: Invoice): Promise<Uint8Array> {
  return new Uint8Array(await renderInvoicePdf({ ...invoice, imported: false }));
}

beforeEach(() => resetMemoryStore());

describe("numberKey and findInvoiceNumber", () => {
  it("treats leading zeros and separators as the same number", () => {
    expect(numberKey("040-12/25")).toEqual(numberKey("40-12/25"));
    expect(numberKey("058-11:26")).toEqual({ seq: 58, month: 11, year: 26 });
    expect(numberKey("bez broja")).toBeUndefined();
  });

  it("finds the number after either label, even with text in between", () => {
    expect(findInvoiceNumber("Broj računa: Datum računa 057-10/26 29.10.2026")).toBe("057-10/26");
    expect(findInvoiceNumber("INVOICE-No: 56-09/26 INVOICE-Date: 28.09.2026")).toBe("56-09/26");
    expect(findInvoiceNumber("Ukupno 100,00")).toBeUndefined();
  });
});

describe("findInvoiceDate", () => {
  it("reads the date after either label, with or without a trailing dot", () => {
    expect(findInvoiceDate("Broj računa: 057-10/26 Uslovi plaćanja: 7 dana Datum računa 29.10.2026")).toBe("2026-10-29");
    expect(findInvoiceDate("Broj računa: Datum računa 057-10/26 29.10.2026")).toBe("2026-10-29");
    expect(findInvoiceDate("INVOICE-Date: 02.12.2024. Terms of delivery")).toBe("2024-12-02");
    expect(findInvoiceDate("Datum računa 31.02.2026")).toBeUndefined();
    expect(findInvoiceDate("Ukupno 100,00")).toBeUndefined();
  });
});

describe("fixImportedDates", () => {
  it("moves an imported row from the 1st of the month to the date in its PDF, once", async () => {
    const inv = row("a", "057-10/26", "Lupon Ventures d.o.o.", 977_900, { date: "2026-10-01" });
    seedMemoryStore({ clients: [], invoices: [inv] });
    const store = createMemoryStore();
    await attachByNumber({ store }, { fileName: "x.pdf", bytes: await earlierPdf({ ...inv, date: "2026-10-29" }) });

    expect((await store.getInvoice("a"))?.date).toBe("2026-10-29");
    expect(await fixImportedDates({ store })).toEqual([]);
  });

  it("fixes rows attached earlier, and ignores a date from another year", async () => {
    const a = row("a", "016-12/24", "Lupon Ventures d.o.o.", 350_000, { date: "2024-12-01", pdfFileId: "a" });
    const b = row("b", "017-12/24", "Finrelay", 100_000, { date: "2024-12-01", pdfFileId: "b" });
    seedMemoryStore({ clients: [], invoices: [a, b] });
    const store = createMemoryStore();
    const texts: Record<string, string> = { a: "Datum računa 16.12.2024", b: "INVOICE-Date: 03.01.2025" };
    await store.uploadPdf({ invoiceId: "a", year: 2024, fileName: "a.pdf", bytes: new TextEncoder().encode("a") });
    await store.uploadPdf({ invoiceId: "b", year: 2024, fileName: "b.pdf", bytes: new TextEncoder().encode("b") });

    const fixes = await fixImportedDates({ store, extractText: async (bytes) => texts[new TextDecoder().decode(bytes)] });

    expect(fixes).toEqual([{ number: "016-12/24", client: "Lupon Ventures d.o.o.", from: "2024-12-01", to: "2024-12-16" }]);
    expect((await store.getInvoice("b"))?.date).toBe("2024-12-01");
  });
});

describe("attachByNumber", () => {
  it("attaches an earlier PDF to the imported row with the number printed in it", async () => {
    const inv = row("a", "016-12/24", "Lupon Ventures d.o.o.", 350_000);
    seedMemoryStore({ clients: [], invoices: [inv] });
    const store = createMemoryStore();

    const outcome = await attachByNumber({ store }, { fileName: "Lupon_016-12-24.pdf", bytes: await earlierPdf(inv) });

    expect(outcome).toMatchObject({ status: "attached", invoiceId: "a", number: "016-12/24" });
    const stored = await store.getInvoice("a");
    expect(stored?.pdfFileId).toBe("a");
    expect((await store.getPdf("a")).length).toBeGreaterThan(1000);
  });

  it("tells two rows with the same number apart by the amount in the PDF", async () => {
    const effective = row("e", "016-12/24", "Effective Digital", 293_757);
    const lupon = row("l", "016-12/24", "Lupon Ventures d.o.o.", 350_000);
    seedMemoryStore({ clients: [], invoices: [effective, lupon] });
    const store = createMemoryStore();

    const outcome = await attachByNumber({ store }, { fileName: "x.pdf", bytes: await earlierPdf(lupon) });

    expect(outcome).toMatchObject({ status: "attached", invoiceId: "l" });
    expect((await store.getInvoice("e"))?.pdfFileId).toBeUndefined();
  });

  it("skips when two rows share the number and nothing tells them apart", async () => {
    const a = row("a", "007-07/24", "Effective Digital", 293_757);
    const b = row("b", "007-07/24", "Effective Digital", 293_757);
    seedMemoryStore({ clients: [], invoices: [a, b] });

    const outcome = await attachByNumber({ store: createMemoryStore() }, { fileName: "x.pdf", bytes: await earlierPdf(a) });

    expect(outcome).toMatchObject({ status: "skipped", reason: expect.stringContaining("Više faktura") });
  });

  it("never replaces a PDF that is already there, and leaves app invoices alone", async () => {
    const withPdf = row("a", "016-12/24", "Lupon Ventures d.o.o.", 350_000, { pdfFileId: "old" });
    const appMade = row("b", "059-11/26", "Lupon Ventures d.o.o.", 350_000, { imported: false });
    seedMemoryStore({ clients: [], invoices: [withPdf, appMade] });
    const store = createMemoryStore();

    expect(await attachByNumber({ store }, { fileName: "x.pdf", bytes: await earlierPdf(withPdf) })).toMatchObject({
      status: "skipped",
      reason: expect.stringContaining("već ima PDF"),
    });
    expect(await attachByNumber({ store }, { fileName: "y.pdf", bytes: await earlierPdf(appMade) })).toMatchObject({
      status: "skipped",
      reason: expect.stringContaining("napravljena u aplikaciji"),
    });
    expect((await store.getInvoice("a"))?.pdfFileId).toBe("old");
  });

  it("skips files that are not the company's invoices or carry no text", async () => {
    seedMemoryStore({ clients: [], invoices: [row("a", "016-12/24", "X", 1)] });
    const store = createMemoryStore();
    const pdfBytes = new TextEncoder().encode("%PDF-1.4 scan");

    expect(await attachByNumber({ store, extractText: async () => "" }, { fileName: "scan.pdf", bytes: pdfBytes })).toMatchObject({
      status: "skipped",
      reason: expect.stringContaining("sken"),
    });
    expect(
      await attachByNumber(
        { store, extractText: async () => "Račun dobavljača Broj računa: 016-12/24" },
        { fileName: "ulazna.pdf", bytes: pdfBytes },
      ),
    ).toMatchObject({ status: "skipped", reason: "Nije izlazna faktura firme." });
    expect(await attachByNumber({ store }, { fileName: "a.jpg", bytes: new Uint8Array([1, 2, 3, 4, 5]) })).toMatchObject({
      status: "skipped",
      reason: "Nije PDF.",
    });
  });
});
