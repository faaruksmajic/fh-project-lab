import { describe, expect, it } from "vitest";
import { extractPdfText } from "@/pdf/text";
import { computeTotals } from "@/domain/money";
import type { Invoice } from "@/domain/types";
import { renderInvoicePdf } from "@/pdf/render";
import { company } from "@/config/company";

async function textOf(pdf: Buffer): Promise<string> {
  return extractPdfText(new Uint8Array(pdf));
}

function domesticInvoice(): Invoice {
  const items = [{ description: "Consulting SAIB Project", quantity: 1, unitPriceMinor: 977_900 }];
  const totals = computeTotals("domaca", items);
  return {
    id: "inv-057",
    seq: 57,
    number: "057-10/26",
    date: "2026-10-29",
    client: {
      name: "Lupon Ventures d.o.o.",
      address: "Trg Solidarnosti 4, 71000 Sarajevo",
      idNumber: "4227619600001",
      vatNumber: "227619600001",
    },
    kind: "domaca",
    currency: "BAM",
    items,
    paymentTermDays: 7,
    totals,
    amountBamMinor: totals.bamMinor,
    state: "Izdata",
    paymentStatus: "Nije plaćena",
    imported: false,
    reviewed: false,
    createdAt: "2026-10-29T10:00:00.000Z",
  };
}

function foreignInvoice(): Invoice {
  const items = [
    {
      description:
        "Senior Consultant – Delivery (Governance), Sejad Smajic\nMonthly rate, period 01.10.2026 – 31.10.2026",
      quantity: 1,
      unitPriceMinor: 5_400_000,
    },
  ];
  const totals = computeTotals("inostrana", items, 5, "0.466841");
  return {
    id: "inv-058",
    seq: 58,
    number: "058-11/26",
    date: "2026-11-01",
    client: {
      name: "HORVATH SAUDI ARABIA LLC",
      address:
        "Riyadh Business Front, 8884 Airport Road\nGround Floor, Building S4 (Servcorp)\n13413 Riyadh, Kingdom of Saudi Arabia",
    },
    kind: "inostrana",
    currency: "SAR",
    items,
    whtPercent: 5,
    rate: "0.466841",
    rateNote:
      "Conversion to BAM at the middle exchange rate of the Central Bank of Bosnia and Herzegovina (CBBH exchange rate list no. 215 of 31.10.2026): 1 USD = 1,750653 BAM. CBBH does not quote SAR; cross rate via the official SAR/USD peg (1 USD = 3,75 SAR)",
    paymentTermDays: 45,
    deliveryTerms: "Remote",
    totals,
    amountBamMinor: totals.bamMinor,
    state: "Izdata",
    paymentStatus: "Nije plaćena",
    bf: "BF-REGISTER-ONLY",
    imported: false,
    reviewed: false,
    createdAt: "2026-11-01T10:00:00.000Z",
  };
}

describe("renderInvoicePdf", () => {
  it("renders a domestic invoice as a PDF with number, amount and diacritics intact", async () => {
    const pdf = await renderInvoicePdf(domesticInvoice());
    expect(pdf.subarray(0, 4).toString("latin1")).toBe("%PDF");

    const text = await textOf(pdf);
    expect(text).toContain("057-10/26");
    expect(text).toContain("RAČUN");
    expect(text).toContain("29.10.2026.");
    expect(text).toContain("9779,00 BAM");
    expect(text).toContain("Za plaćanje");
    expect(text).toContain("Lupon Ventures d.o.o.");
    expect(text).toContain("oslobođen prema članu 57");
    expect(text).not.toContain("PREGLED");
  });

  it("renders a foreign invoice with WHT, the balance due and the BAM total from the rate note", async () => {
    const pdf = await renderInvoicePdf(foreignInvoice());
    expect(pdf.subarray(0, 4).toString("latin1")).toBe("%PDF");

    const text = await textOf(pdf);
    expect(text).toContain("INVOICE");
    expect(text).toContain("# 058-11/26");
    expect(text).toContain("Nov 1, 2026");
    expect(text).toContain("SAR 54,000.00");
    expect(text).toContain("-SAR 2,700.00");
    expect(text).toContain("Balance Due:SAR 51,300.00");
    expect(text).toContain("Total BAM: 23948,94 BAM");
    expect(text).toContain("1 SAR = 0,466841 BAM");
    expect(text).toContain("Beneficiary name:");
    expect(text).not.toContain("BF-REGISTER-ONLY");
    expect(text).not.toContain("PREGLED");
  });

  it("prints line and invoice amounts exactly as entered, without recomputing them", async () => {
    const invoice = domesticInvoice();
    invoice.items = [
      { description: "Usluge", quantity: 2, unitPriceMinor: 10_000, netMinor: 15_000, vatMinor: 2_550, totalMinor: 17_550 },
    ];
    invoice.totals = { netMinor: 15_000, vatMinor: 2_550, grossMinor: 17_550, whtMinor: 0, payableMinor: 17_550, bamMinor: 17_550 };

    const text = await textOf(await renderInvoicePdf(invoice));

    expect(text).toContain("100,00");
    expect(text).toContain("150,00 BAM");
    expect(text).toContain("25,50");
    expect(text).toContain("175,50");
    expect(text).not.toContain("200,00");
  });

  it("prints the entered exchange-rate note as is on a foreign invoice without a stored rate", async () => {
    const invoice = foreignInvoice();
    invoice.rate = undefined;
    invoice.rateNote = "Kurs CBBH 1 SAR = 0,464728 BAM";
    invoice.totals = { ...invoice.totals, bamMinor: 2_384_048 };

    const text = await textOf(await renderInvoicePdf(invoice));

    expect(text).toContain("Kurs CBBH 1 SAR = 0,464728 BAM");
    expect(text).toContain("23840,48");
    expect(text).not.toContain("0,466841");
  });

  it("prints the client's OIB under a Croatian address on a foreign invoice", async () => {
    const invoice = foreignInvoice();
    invoice.client = { name: "Lupon Technologies d.o.o.", address: "Bratstvo I 6, 10410, Velika Gorica, Hrvatska", idNumber: "18397783239" };

    const text = await textOf(await renderInvoicePdf(invoice));

    expect(text).toContain("OIB: 18397783239");
  });

  it("prints Subtotal, Tax, Total and Balance Due on a foreign invoice without WHT", async () => {
    const invoice = foreignInvoice();
    invoice.currency = "EUR";
    invoice.whtPercent = undefined;
    invoice.totals = { netMinor: 260_000, vatMinor: 0, grossMinor: 260_000, whtMinor: 0, payableMinor: 260_000, bamMinor: 508_508 };

    const text = await textOf(await renderInvoicePdf(invoice));

    expect(text).toContain("Subtotal:€2,600.00");
    expect(text).toContain("Tax (0%):€0.00");
    expect(text).toContain("Total:€2,600.00");
    expect(text).toContain("Balance Due:€2,600.00");
    expect(text).not.toContain("Withholding");
  });

  it("renders no preview or draft marks of any kind", async () => {
    const text = await textOf(await renderInvoicePdf(domesticInvoice()));
    expect(text).not.toMatch(/PREGLED|nije kreiran|not issued/i);
  });

  it("prints the company it is given", async () => {
    const text = await textOf(
      await renderInvoicePdf(domesticInvoice(), { company: { ...company, legalName: "Test Lab d.o.o.", shortName: "Test Lab", bankAccount: "1234567890" } }),
    );
    expect(text).toContain("Test Lab nije u PDV sistemu");
    expect(text).toContain("Žiro račun broj 1234567890");
    expect(text).toContain("Test Lab d.o.o.");
  });
});
