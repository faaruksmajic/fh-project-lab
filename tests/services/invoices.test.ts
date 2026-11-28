import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InvoiceInputRaw } from "@/domain/validation";
import type { Client, Invoice } from "@/domain/types";
import {
  deleteInvoice,
  createInvoice,
  editInvoice,
  markReviewed,
  markSent,
  previewInvoice,
  regeneratePdf,
  setBf,
  setFiscalScan,
  setHandedOver,
  setPaymentStatus,
  stornoInvoice,
  type InvoiceDeps,
} from "@/services/invoices";
import { createMemoryStore, resetMemoryStore, seedMemoryStore } from "@/store/memory";
import { StoreError, type Store } from "@/store/types";

const client: Client = {
  id: "cl-1",
  name: "Lupon Ventures d.o.o.",
  address: "Trg Solidarnosti 4, 71000 Sarajevo",
  idNumber: "4227619600001",
  vatNumber: "227619600001",
  kind: "domaca",
  currency: "BAM",
  paymentTermDays: 7,
  language: "bs",
};

function importedRow(seq: number, overrides: Partial<Invoice> = {}): Invoice {
  const month = String(((seq - 1) % 12) + 1).padStart(2, "0");
  return {
    id: `imp-${seq}`,
    seq,
    number: `${String(seq).padStart(3, "0")}-${month}/25`,
    date: `2025-${month}-01`,
    client: { name: "Lupon Ventures d.o.o.", address: "" },
    kind: "domaca",
    currency: "BAM",
    items: [],
    paymentTermDays: 7,
    totals: { netMinor: 100000, vatMinor: 0, grossMinor: 100000, whtMinor: 0, payableMinor: 100000, bamMinor: 100000 },
    amountBamMinor: 100000,
    state: "Poslana",
    paymentStatus: "Plaćena",
    imported: true,
    reviewed: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function seedHistory(count = 58): void {
  seedMemoryStore({
    clients: [client],
    invoices: Array.from({ length: count }, (_, i) => importedRow(i + 1)),
  });
}

/** One line item with every amount typed in, as the form submits it. */
function line(description: string, amount: string, overrides: Record<string, string> = {}) {
  return { description, quantity: "1", unitPrice: amount, net: amount, vat: "0", total: amount, ...overrides };
}

function domesticInput(overrides: Partial<InvoiceInputRaw> = {}): InvoiceInputRaw {
  return {
    date: "2026-11-03",
    kind: "domaca",
    currency: "BAM",
    clientId: "cl-1",
    client: {
      name: client.name,
      address: client.address,
      idNumber: client.idNumber,
      vatNumber: client.vatNumber,
    },
    items: [line("Consulting", "9779,00")],
    totals: { net: "9779,00", vat: "0", gross: "9779,00" },
    paymentTermDays: "7",
    idempotencyKey: "key-1",
    ...overrides,
  };
}

function foreignInput(overrides: Partial<InvoiceInputRaw> = {}): InvoiceInputRaw {
  return domesticInput({
    kind: "inostrana",
    currency: "SAR",
    clientId: undefined,
    client: { name: "HORVATH SAUDI ARABIA LLC", address: "Riyadh" },
    items: [line("Senior Consultant", "54000")],
    totals: { gross: "54000", vat: "0", wht: "2700", payable: "51300", bam: "23840,48" },
    whtPercent: "5",
    rateNote: "1 SAR = 0,464728 BAM",
    paymentTermDays: "45",
    idempotencyKey: "key-foreign",
    ...overrides,
  });
}

let ids = 0;

function makeDeps(store: Store = createMemoryStore()): InvoiceDeps & { renderPdf: ReturnType<typeof vi.fn> } {
  const renderPdf = vi.fn(async (invoice: Invoice) => new TextEncoder().encode(`pdf ${invoice.number}`));
  return {
    store,
    renderPdf,
    now: () => new Date("2026-11-03T12:00:00.000Z"),
    newId: () => `id-${++ids}`,
  };
}

function okValue<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error(`expected ok, got ${JSON.stringify(r.error)}`);
  return r.value;
}

function errValue<E>(r: { ok: true; value: unknown } | { ok: false; error: E }): E {
  if (r.ok) throw new Error(`expected error, got ${JSON.stringify(r.value)}`);
  return r.error;
}

beforeEach(() => {
  resetMemoryStore();
  ids = 0;
});

describe("createInvoice", () => {
  it("assigns 059-MM/GG to the first invoice after 58 imported rows, uploads one PDF and appends one row", async () => {
    seedHistory();
    const deps = makeDeps();
    const uploads = vi.spyOn(deps.store, "uploadPdf");

    const { invoice, pdfError } = okValue(await createInvoice(deps, domesticInput()));

    expect(pdfError).toBeUndefined();
    expect(invoice.seq).toBe(59);
    expect(invoice.number).toBe("059-11/26");
    expect(invoice.state).toBe("Izdata");
    expect(invoice.paymentStatus).toBe("Nije plaćena");
    expect(invoice.totals.grossMinor).toBe(977_900);
    expect(invoice.amountBamMinor).toBe(977_900);
    expect(invoice.pdfFileId).toBeDefined();
    expect(invoice.idempotencyKey).toBe("key-1");
    expect(invoice.imported).toBe(false);

    expect(uploads).toHaveBeenCalledTimes(1);
    expect(uploads.mock.calls[0][0]).toMatchObject({
      invoiceId: invoice.id,
      year: 2026,
      fileName: "Lupon Ventures d.o.o. 059-11-26.pdf",
      existingFileId: undefined,
    });
    expect(deps.renderPdf).toHaveBeenCalledTimes(1);

    const rows = await deps.store.listInvoices();
    expect(rows).toHaveLength(59);
    const stored = await deps.store.getInvoice(invoice.id);
    expect(stored).toEqual(invoice);
  });

  it("stores the foreign amounts exactly as entered, with the entered BAM amount in the register", async () => {
    seedHistory();
    const deps = makeDeps();

    const { invoice } = okValue(await createInvoice(deps, foreignInput()));

    expect(invoice.kind).toBe("inostrana");
    expect(invoice.rate).toBeUndefined();
    expect(invoice.rateNote).toBe("1 SAR = 0,464728 BAM");
    expect(invoice.whtPercent).toBe(5);
    expect(invoice.totals).toEqual({
      netMinor: 5_400_000,
      vatMinor: 0,
      grossMinor: 5_400_000,
      whtMinor: 270_000,
      payableMinor: 5_130_000,
      bamMinor: 2_384_048,
    });
    expect(invoice.amountBamMinor).toBe(2_384_048);
  });

  it("takes the amount for payment as the invoice amount on a foreign invoice without WHT", async () => {
    seedHistory();
    const deps = makeDeps();

    const { invoice } = okValue(
      await createInvoice(
        deps,
        foreignInput({ currency: "EUR", whtPercent: undefined, totals: { vat: "0", payable: "2600", bam: "5085,08" } }),
      ),
    );

    expect(invoice.totals).toEqual({
      netMinor: 260_000,
      vatMinor: 0,
      grossMinor: 260_000,
      whtMinor: 0,
      payableMinor: 260_000,
      bamMinor: 508_508,
    });
    expect(invoice.amountBamMinor).toBe(508_508);
  });

  it("does not recompute line or invoice amounts that disagree with quantity x price", async () => {
    seedHistory();
    const deps = makeDeps();

    const { invoice } = okValue(
      await createInvoice(
        deps,
        domesticInput({
          items: [line("Consulting", "100", { quantity: "2", net: "150", vat: "25,50", total: "175,50" })],
          totals: { net: "150", vat: "25,50", gross: "175,50" },
        }),
      ),
    );

    expect(invoice.items[0]).toMatchObject({ quantity: 2, unitPriceMinor: 10_000, netMinor: 15_000, vatMinor: 2_550, totalMinor: 17_550 });
    expect(invoice.totals).toMatchObject({ netMinor: 15_000, vatMinor: 2_550, grossMinor: 17_550 });
    expect(invoice.amountBamMinor).toBe(17_550);
  });

  it("returns the existing invoice when the same idempotency key is submitted twice", async () => {
    seedHistory();
    const deps = makeDeps();
    const uploads = vi.spyOn(deps.store, "uploadPdf");

    const first = okValue(await createInvoice(deps, domesticInput())).invoice;
    const second = okValue(await createInvoice(deps, domesticInput())).invoice;

    expect(second.id).toBe(first.id);
    expect(second.number).toBe("059-11/26");
    expect(await deps.store.listInvoices()).toHaveLength(59);
    expect(uploads).toHaveBeenCalledTimes(1);
  });

  it("retries with the next number when another row with a different key took the same Seq first", async () => {
    seedHistory();
    const base = createMemoryStore();
    let intruded = false;
    const store: Store = {
      ...base,
      async appendInvoice(invoice) {
        if (!intruded) {
          intruded = true;
          await base.appendInvoice({ ...invoice, id: "other-tab", idempotencyKey: "other-key" });
        }
        return base.appendInvoice(invoice);
      },
    };
    const deps = makeDeps(store);
    const uploads = vi.spyOn(store, "uploadPdf");

    const { invoice } = okValue(await createInvoice(deps, domesticInput()));

    expect(invoice.seq).toBe(60);
    expect(invoice.number).toBe("060-11/26");
    const rows = await base.listInvoices();
    expect(rows).toHaveLength(60);
    expect(rows.filter((r) => r.seq === 59).map((r) => r.id)).toEqual(["other-tab"]);
    expect(rows.filter((r) => r.seq === 60).map((r) => r.id)).toEqual([invoice.id]);
    expect(uploads).toHaveBeenCalledTimes(1);
    expect(uploads.mock.calls[0][0].fileName).toContain("060-11-26");
  });

  it("takes the next number when the store refuses the append because the Seq is already taken", async () => {
    seedHistory();
    const base = createMemoryStore();
    let intruded = false;
    const store: Store = {
      ...base,
      async appendInvoice(invoice) {
        if (!intruded) {
          intruded = true;
          await base.appendInvoice({ ...invoice, id: "other-tab", idempotencyKey: "other-key" });
          throw new StoreError("conflict", "Broj fakture je već zauzet.");
        }
        return base.appendInvoice(invoice);
      },
    };
    const deps = makeDeps(store);
    const uploads = vi.spyOn(store, "uploadPdf");
    const deletes = vi.spyOn(store, "deleteInvoiceRow");

    const { invoice } = okValue(await createInvoice(deps, domesticInput()));

    expect(invoice.seq).toBe(60);
    expect(invoice.number).toBe("060-11/26");
    const rows = await base.listInvoices();
    expect(rows).toHaveLength(60);
    expect(rows.filter((r) => r.seq === 59).map((r) => r.id)).toEqual(["other-tab"]);
    expect(deletes).not.toHaveBeenCalled();
    expect(uploads).toHaveBeenCalledTimes(1);
  });

  it("returns the row of the same key when the store refuses the append and that row holds the Seq", async () => {
    seedHistory();
    const base = createMemoryStore();
    let intruded = false;
    const store: Store = {
      ...base,
      async appendInvoice(invoice) {
        if (!intruded) {
          intruded = true;
          await base.appendInvoice({ ...invoice, id: "first-submit" });
          throw new StoreError("conflict", "Broj fakture je već zauzet.");
        }
        return base.appendInvoice(invoice);
      },
    };
    const deps = makeDeps(store);
    const uploads = vi.spyOn(store, "uploadPdf");

    const { invoice } = okValue(await createInvoice(deps, domesticInput()));

    expect(invoice.id).toBe("first-submit");
    expect(invoice.seq).toBe(59);
    expect(await base.listInvoices()).toHaveLength(59);
    expect(uploads).not.toHaveBeenCalled();
  });

  it("gives up with a conflict when the store refuses both attempts", async () => {
    seedHistory();
    const base = createMemoryStore();
    const store: Store = {
      ...base,
      async appendInvoice() {
        throw new StoreError("conflict", "Broj fakture je već zauzet.");
      },
    };
    const deps = makeDeps(store);

    const error = errValue(await createInvoice(deps, domesticInput()));

    expect(error.code).toBe("conflict");
    expect(error.message).toContain("u međuvremenu zauzet");
    expect(await base.listInvoices()).toHaveLength(58);
  });

  it("cancels its own row instead of leaving a duplicate number when backing out of a collision fails", async () => {
    seedHistory();
    const base = createMemoryStore();
    let intruded = false;
    const store: Store = {
      ...base,
      async appendInvoice(invoice) {
        if (!intruded) {
          intruded = true;
          await base.appendInvoice({ ...invoice, id: "other-tab", idempotencyKey: "other-key" });
        }
        return base.appendInvoice(invoice);
      },
      async deleteInvoiceRow() {
        throw new Error("Baza nedostupna");
      },
    };
    const deps = makeDeps(store);

    const result = await createInvoice(deps, domesticInput());

    expect(result.ok).toBe(false);
    const live59 = (await base.listInvoices()).filter((r) => r.seq === 59 && r.state !== "Stornirana");
    expect(live59.map((r) => r.id)).toEqual(["other-tab"]);
  });

  it("refuses to generate a PDF for an imported historical invoice", async () => {
    seedHistory();
    const deps = makeDeps();
    expect(errValue(await regeneratePdf(deps, "imp-5")).code).toBe("imported");
    expect(deps.renderPdf).not.toHaveBeenCalled();
  });

  it("leaves one row and one file when two submits with the same key race", async () => {
    seedHistory();
    const deps = makeDeps();
    const uploads = vi.spyOn(deps.store, "uploadPdf");

    const [a, b] = await Promise.all([
      createInvoice(deps, domesticInput()),
      createInvoice(deps, domesticInput()),
    ]);

    const first = okValue(a).invoice;
    const second = okValue(b).invoice;
    expect(first.id).toBe(second.id);
    expect(first.number).toBe("059-11/26");
    expect(await deps.store.listInvoices()).toHaveLength(59);
    expect(uploads).toHaveBeenCalledTimes(1);
  });

  it("keeps the numbered row with an empty PDF id when the upload fails, and regenerates under the same number", async () => {
    seedHistory();
    const deps = makeDeps();
    const uploads = vi
      .spyOn(deps.store, "uploadPdf")
      .mockRejectedValueOnce(new Error("Baza: 503 Service Unavailable"));

    const { invoice, pdfError } = okValue(await createInvoice(deps, domesticInput()));

    expect(pdfError).toContain("503");
    expect(invoice.number).toBe("059-11/26");
    expect(invoice.pdfFileId).toBeUndefined();
    const stored = await deps.store.getInvoice(invoice.id);
    expect(stored?.pdfFileId).toBeUndefined();
    expect(stored?.seq).toBe(59);

    const regenerated = okValue(await regeneratePdf(deps, invoice.id));
    expect(regenerated.number).toBe("059-11/26");
    expect(regenerated.pdfFileId).toBeDefined();
    expect(uploads).toHaveBeenCalledTimes(2);
    expect((await deps.store.getInvoice(invoice.id))?.pdfFileId).toBe(regenerated.pdfFileId);
  });

  it("refuses to create while the register is empty", async () => {
    seedMemoryStore({ clients: [client] });
    const deps = makeDeps();
    const uploads = vi.spyOn(deps.store, "uploadPdf");

    const error = errValue(await createInvoice(deps, domesticInput()));

    expect(error.code).toBe("empty_register");
    expect(error.message).toContain("Prvo uvezi historiju");
    expect(await deps.store.listInvoices()).toHaveLength(0);
    expect(uploads).not.toHaveBeenCalled();
  });

  it("does not modify the saved client when the invoice overrides its data", async () => {
    seedHistory();
    const deps = makeDeps();

    const { invoice } = okValue(
      await createInvoice(
        deps,
        domesticInput({
          client: { name: "Lupon Ventures d.o.o. - PJ Mostar", address: "Mostar bb", idNumber: "999" },
        }),
      ),
    );

    expect(invoice.clientId).toBe("cl-1");
    expect(invoice.client).toEqual({ name: "Lupon Ventures d.o.o. - PJ Mostar", address: "Mostar bb", idNumber: "999" });
    const saved = (await deps.store.listClients()).find((c) => c.id === "cl-1");
    expect(saved).toEqual(client);
  });

  it("rejects an invoice without line items with a field error", async () => {
    seedHistory();
    const deps = makeDeps();

    const error = errValue(await createInvoice(deps, domesticInput({ items: [] })));

    expect(error.code).toBe("validation");
    if (error.code !== "validation") throw new Error("unreachable");
    expect(error.fieldErrors.items).toBe("Dodajte barem jednu stavku.");
    expect(await deps.store.listInvoices()).toHaveLength(58);
  });

  it("rejects a foreign invoice without the BAM amount with a field error", async () => {
    seedHistory();
    const deps = makeDeps();

    const error = errValue(
      await createInvoice(deps, foreignInput({ totals: { gross: "54000", vat: "0", payable: "51300" } })),
    );

    expect(error.code).toBe("validation");
    if (error.code !== "validation") throw new Error("unreachable");
    expect(error.fieldErrors["totals.bam"]).toBe("Iznos u BAM je obavezan.");
    expect(deps.renderPdf).not.toHaveBeenCalled();
  });

  it("reports a wrong line quantity under the item's path", async () => {
    seedHistory();
    const deps = makeDeps();

    const error = errValue(
      await createInvoice(
        deps,
        domesticInput({ items: [line("X", "1", { quantity: "abc" })] }),
      ),
    );

    expect(error.code).toBe("validation");
    if (error.code !== "validation") throw new Error("unreachable");
    expect(error.fieldErrors["items.0.quantity"]).toBeDefined();
  });
});

describe("typed invoice numbers and deletion", () => {
  it("creates the invoice under a typed number out of order", async () => {
    seedHistory();
    const deps = makeDeps();
    const created = okValue(await createInvoice(deps, domesticInput({ seq: "70" }))).invoice;
    expect(created.seq).toBe(70);
    expect(created.number).toBe("070-11/26");
    expect(okValue(await previewInvoice(deps, domesticInput({ seq: "61" })))).toBeDefined();
  });

  it("refuses a typed number that another row holds, with a field error naming it", async () => {
    seedHistory();
    const deps = makeDeps();
    const error = errValue(await createInvoice(deps, domesticInput({ seq: "12" })));
    expect(error.code).toBe("validation");
    expect(error.code === "validation" && error.fieldErrors.seq).toMatch(/zauzet/);
    expect(await deps.store.listInvoices()).toHaveLength(58);
  });

  it("rejects a typed number that is not a positive whole number", async () => {
    seedHistory();
    const deps = makeDeps();
    for (const seq of ["0", "-3", "5a", "1,5"]) {
      expect(errValue(await createInvoice(deps, domesticInput({ seq }))).code).toBe("validation");
    }
  });

  it("deletes an invoice with its PDF, freeing the number for the next one", async () => {
    seedHistory();
    const deps = makeDeps();
    const created = okValue(await createInvoice(deps, domesticInput())).invoice;
    expect(created.number).toBe("059-11/26");

    expect(okValue(await deleteInvoice(deps, created.id)).number).toBe("059-11/26");
    expect(await deps.store.getInvoice(created.id)).toBeUndefined();
    await expect(deps.store.getPdf(created.pdfFileId!)).rejects.toThrow();

    const again = okValue(await createInvoice(deps, domesticInput({ idempotencyKey: "other" }))).invoice;
    expect(again.number).toBe("059-11/26");
    expect(errValue(await deleteInvoice(deps, "missing")).code).toBe("not_found");
  });
});

describe("previewInvoice", () => {
  it("renders the predicted number as a preview without storing anything", async () => {
    seedHistory();
    const deps = makeDeps();
    const uploads = vi.spyOn(deps.store, "uploadPdf");

    const bytes = okValue(await previewInvoice(deps, domesticInput()));

    expect(new TextDecoder().decode(bytes)).toBe("pdf 059-11/26");
    expect(await deps.store.listInvoices()).toHaveLength(58);
    expect(uploads).not.toHaveBeenCalled();
  });

  it("returns field errors for invalid input", async () => {
    seedHistory();
    const deps = makeDeps();
    const error = errValue(await previewInvoice(deps, domesticInput({ items: [] })));
    expect(error.code).toBe("validation");
  });
});

describe("editInvoice", () => {
  it("keeps the number and replaces the same PDF when an Izdata invoice changes amount", async () => {
    seedHistory();
    const deps = makeDeps();
    const uploads = vi.spyOn(deps.store, "uploadPdf");
    const created = okValue(await createInvoice(deps, domesticInput())).invoice;

    const { invoice } = okValue(
      await editInvoice(deps, created.id, domesticInput({
        items: [line("Consulting", "12000")],
        totals: { net: "12000", vat: "0", gross: "12000" },
        date: "2026-11-20",
      })),
    );

    expect(invoice.id).toBe(created.id);
    expect(invoice.seq).toBe(59);
    expect(invoice.number).toBe("059-11/26");
    expect(invoice.date).toBe("2026-11-20");
    expect(invoice.totals.grossMinor).toBe(1_200_000);
    expect(invoice.amountBamMinor).toBe(1_200_000);
    expect(invoice.pdfFileId).toBe(created.pdfFileId);
    expect(invoice.state).toBe("Izdata");
    expect(uploads).toHaveBeenCalledTimes(2);
    expect(uploads.mock.calls[1][0].existingFileId).toBe(created.pdfFileId);
    expect((await deps.store.getInvoice(created.id))?.amountBamMinor).toBe(1_200_000);
    expect(await deps.store.listInvoices()).toHaveLength(59);
  });

  it("rejects a date outside the original month and year with a field error", async () => {
    seedHistory();
    const deps = makeDeps();
    const created = okValue(await createInvoice(deps, domesticInput())).invoice;

    const error = errValue(await editInvoice(deps, created.id, domesticInput({ date: "2026-12-01" })));

    expect(error.code).toBe("validation");
    if (error.code !== "validation") throw new Error("unreachable");
    expect(error.fieldErrors.date).toContain("istog mjeseca");
    expect(deps.renderPdf).toHaveBeenCalledTimes(1);
  });

  it("refuses to edit a Poslana invoice", async () => {
    seedHistory();
    const deps = makeDeps();
    const created = okValue(await createInvoice(deps, domesticInput())).invoice;
    okValue(await markSent(deps, created.id));

    const error = errValue(await editInvoice(deps, created.id, domesticInput()));

    expect(error.code).toBe("not_editable");
    expect((await deps.store.getInvoice(created.id))?.totals.grossMinor).toBe(977_900);
  });

  it("reports an unknown invoice", async () => {
    seedHistory();
    const deps = makeDeps();
    expect(errValue(await editInvoice(deps, "nope", domesticInput())).code).toBe("not_found");
  });
});

describe("lifecycle", () => {
  it("storno of a Poslana invoice keeps the row as Stornirana with amount 0 and the next invoice skips its number", async () => {
    seedHistory();
    const deps = makeDeps();
    const created = okValue(await createInvoice(deps, domesticInput())).invoice;
    const sent = okValue(await markSent(deps, created.id));
    expect(sent.state).toBe("Poslana");

    const storno = okValue(await stornoInvoice(deps, created.id));

    expect(storno.state).toBe("Stornirana");
    expect(storno.number).toBe("059-11/26");
    expect(storno.amountBamMinor).toBe(0);
    expect(storno.totals.grossMinor).toBe(977_900);
    expect(errValue(await stornoInvoice(deps, created.id)).code).toBe("stornirana");
    expect(errValue(await markSent(deps, created.id)).code).toBe("stornirana");

    const next = okValue(await createInvoice(deps, domesticInput({ idempotencyKey: "key-2" }))).invoice;
    expect(next.number).toBe("060-11/26");
    expect(await deps.store.listInvoices()).toHaveLength(60);
  });

  it("marks sent only once", async () => {
    seedHistory();
    const deps = makeDeps();
    const created = okValue(await createInvoice(deps, domesticInput())).invoice;
    okValue(await markSent(deps, created.id));
    expect(errValue(await markSent(deps, created.id)).code).toBe("already_sent");
  });

  it("sets BF on a Poslana invoice without re-rendering the PDF", async () => {
    seedHistory();
    const deps = makeDeps();
    const uploads = vi.spyOn(deps.store, "uploadPdf");
    const created = okValue(await createInvoice(deps, domesticInput())).invoice;
    okValue(await markSent(deps, created.id));

    const updated = okValue(await setBf(deps, created.id, " BF-2026-17 "));

    expect(updated.bf).toBe("BF-2026-17");
    expect(updated.state).toBe("Poslana");
    expect(updated.pdfFileId).toBe(created.pdfFileId);
    expect(deps.renderPdf).toHaveBeenCalledTimes(1);
    expect(uploads).toHaveBeenCalledTimes(1);
    expect((await deps.store.getInvoice(created.id))?.bf).toBe("BF-2026-17");

    const cleared = okValue(await setBf(deps, created.id, ""));
    expect(cleared.bf).toBeUndefined();
  });

  it("marks and clears the fiscal scan without re-rendering the PDF", async () => {
    seedHistory();
    const deps = makeDeps();
    const created = okValue(await createInvoice(deps, domesticInput())).invoice;
    okValue(await markSent(deps, created.id));

    expect(okValue(await setFiscalScan(deps, created.id, true)).fiscalScan).toBe(true);
    expect((await deps.store.getInvoice(created.id))?.fiscalScan).toBe(true);
    expect(deps.renderPdf).toHaveBeenCalledTimes(1);

    expect(okValue(await setFiscalScan(deps, created.id, false)).fiscalScan).toBeUndefined();
    expect(errValue(await setFiscalScan(deps, "x", true)).code).toBe("not_found");
  });

  it("marks and clears the handed-over flag without re-rendering the PDF", async () => {
    seedHistory();
    const deps = makeDeps();
    const created = okValue(await createInvoice(deps, domesticInput())).invoice;

    expect(okValue(await setHandedOver(deps, created.id, true)).handedOver).toBe(true);
    expect((await deps.store.getInvoice(created.id))?.handedOver).toBe(true);
    expect(deps.renderPdf).toHaveBeenCalledTimes(1);

    expect(okValue(await setHandedOver(deps, created.id, false)).handedOver).toBeUndefined();
    expect(errValue(await setHandedOver(deps, "x", true)).code).toBe("not_found");
  });

  it("allows BF on a Stornirana invoice", async () => {
    seedHistory();
    const deps = makeDeps();
    const created = okValue(await createInvoice(deps, domesticInput())).invoice;
    okValue(await stornoInvoice(deps, created.id));
    expect(okValue(await setBf(deps, created.id, "BF-9")).bf).toBe("BF-9");
  });

  it("toggles the payment status and persists it", async () => {
    seedHistory();
    const deps = makeDeps();
    const created = okValue(await createInvoice(deps, domesticInput())).invoice;

    expect(okValue(await setPaymentStatus(deps, created.id, "Plaćena")).paymentStatus).toBe("Plaćena");
    expect((await deps.store.getInvoice(created.id))?.paymentStatus).toBe("Plaćena");
    expect(okValue(await setPaymentStatus(deps, created.id, "Nije plaćena")).paymentStatus).toBe("Nije plaćena");
    expect((await deps.store.getInvoice(created.id))?.paymentStatus).toBe("Nije plaćena");
    expect(deps.renderPdf).toHaveBeenCalledTimes(1);
  });

  it("refuses a payment status change on a Stornirana invoice", async () => {
    seedHistory();
    const deps = makeDeps();
    const created = okValue(await createInvoice(deps, domesticInput())).invoice;
    okValue(await stornoInvoice(deps, created.id));
    expect(errValue(await setPaymentStatus(deps, created.id, "Plaćena")).code).toBe("stornirana");
  });

  it("marks a flagged imported row as reviewed and keeps the import note", async () => {
    seedMemoryStore({
      clients: [client],
      invoices: [importedRow(7, { importNote: "Duplikat broja 007-07/24" })],
    });
    const deps = makeDeps();

    const reviewed = okValue(await markReviewed(deps, "imp-7"));

    expect(reviewed.reviewed).toBe(true);
    expect(reviewed.importNote).toBe("Duplikat broja 007-07/24");
    expect((await deps.store.getInvoice("imp-7"))?.reviewed).toBe(true);
  });

  it("reports unknown invoices for every action", async () => {
    seedHistory();
    const deps = makeDeps();
    expect(errValue(await markSent(deps, "x")).code).toBe("not_found");
    expect(errValue(await stornoInvoice(deps, "x")).code).toBe("not_found");
    expect(errValue(await setBf(deps, "x", "a")).code).toBe("not_found");
    expect(errValue(await setPaymentStatus(deps, "x", "Plaćena")).code).toBe("not_found");
    expect(errValue(await markReviewed(deps, "x")).code).toBe("not_found");
    expect(errValue(await regeneratePdf(deps, "x")).code).toBe("not_found");
  });
});
