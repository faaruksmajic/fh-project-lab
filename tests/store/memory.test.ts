import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_COMPANY_INFO } from "@/domain/companyInfo";
import type { Client, Invoice } from "@/domain/types";
import { createMemoryStore, resetMemoryStore, seedMemoryStore } from "@/store/memory";
import { StoreError } from "@/store/types";

function invoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: "inv-1",
    seq: 58,
    number: "058-10/26",
    date: "2026-10-05",
    clientId: "cl-1",
    client: { name: "Horvath GmbH", address: "Wien 1\nAustria", vatNumber: "ATU123" },
    kind: "inostrana",
    currency: "EUR",
    items: [
      { description: "Consulting", quantity: 2.5, unitPriceMinor: 100000 },
      { description: "Travel", quantity: 1, unitPriceMinor: 12345 },
    ],
    whtPercent: 5,
    rate: "1.95583",
    rateNote: "CBBH srednji kurs",
    paymentTermDays: 30,
    deliveryTerms: "Services rendered remotely",
    totals: {
      netMinor: 262345,
      vatMinor: 0,
      grossMinor: 262345,
      whtMinor: 13117,
      payableMinor: 249228,
      bamMinor: 487447,
    },
    amountBamMinor: 487447,
    state: "Izdata",
    paymentStatus: "Nije plaćena",
    bf: "BF-77",
    idempotencyKey: "4b4f2b3e-1",
    imported: false,
    reviewed: false,
    createdAt: "2026-10-05T10:00:00.000Z",
    ...overrides,
  };
}

const client: Client = {
  id: "cl-1",
  name: "Horvath GmbH",
  address: "Wien 1\nAustria",
  vatNumber: "ATU123",
  kind: "inostrana",
  currency: "EUR",
  paymentTermDays: 30,
  language: "en",
};

beforeEach(() => resetMemoryStore());

describe("memory store invoices", () => {
  it("round-trips an invoice with its items intact", async () => {
    const store = createMemoryStore();
    const stored = await store.appendInvoice(invoice());
    expect(stored).toEqual(invoice());
    expect(await store.getInvoice("inv-1")).toEqual(invoice());
    expect(await store.listInvoices()).toEqual([invoice()]);
  });

  it("isolates stored data from later mutation of the caller's object", async () => {
    const store = createMemoryStore();
    const input = invoice();
    await store.appendInvoice(input);
    input.items.push({ description: "late", quantity: 1, unitPriceMinor: 1 });
    const read = await store.getInvoice("inv-1");
    expect(read?.items).toHaveLength(2);
    read!.bf = "changed";
    expect((await store.getInvoice("inv-1"))?.bf).toBe("BF-77");
  });

  it("keeps data across store instances within the process", async () => {
    await createMemoryStore().appendInvoice(invoice());
    expect(await createMemoryStore().listInvoices()).toHaveLength(1);
  });

  it("lists invoices in append order", async () => {
    const store = createMemoryStore();
    await store.appendInvoice(invoice({ id: "a", seq: 1 }));
    await store.appendInvoice(invoice({ id: "b", seq: 2 }));
    expect((await store.listInvoices()).map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("refuses to append an invoice whose id already exists", async () => {
    const store = createMemoryStore();
    await store.appendInvoice(invoice());
    await expect(store.appendInvoice(invoice())).rejects.toBeInstanceOf(StoreError);
  });

  it("updates an invoice in place, keeping its position", async () => {
    const store = createMemoryStore();
    await store.appendInvoice(invoice({ id: "a", seq: 1 }));
    await store.appendInvoice(invoice({ id: "b", seq: 2 }));
    await store.updateInvoice(invoice({ id: "a", seq: 1, paymentStatus: "Plaćena", pdfFileId: "f1" }));
    const all = await store.listInvoices();
    expect(all.map((i) => i.id)).toEqual(["a", "b"]);
    expect(all[0].paymentStatus).toBe("Plaćena");
    expect(all[0].pdfFileId).toBe("f1");
  });

  it("fails with a typed not_found error when updating an unknown invoice", async () => {
    const store = createMemoryStore();
    await expect(store.updateInvoice(invoice())).rejects.toMatchObject({ code: "not_found" });
  });

  it("deletes only the named row", async () => {
    const store = createMemoryStore();
    await store.appendInvoice(invoice({ id: "a", seq: 1 }));
    await store.appendInvoice(invoice({ id: "b", seq: 2 }));
    await store.deleteInvoiceRow("a");
    expect((await store.listInvoices()).map((i) => i.id)).toEqual(["b"]);
    expect(await store.getInvoice("a")).toBeUndefined();
  });

  it("imports history in order, clients included", async () => {
    const store = createMemoryStore();
    await store.importHistory({
      clients: [client],
      invoices: [
        invoice({ id: "h1", seq: 1, imported: true }),
        invoice({ id: "h2", seq: 2, imported: true, importNote: "Duplikat broja" }),
      ],
    });
    const all = await store.listInvoices();
    expect(all.map((i) => i.seq)).toEqual([1, 2]);
    expect(all[1].importNote).toBe("Duplikat broja");
    expect(await store.listClients()).toEqual([client]);
  });

  it("refuses to import into a register that already holds a row", async () => {
    const store = createMemoryStore();
    await store.appendInvoice(invoice({ id: "a", seq: 1 }));
    await expect(
      store.importHistory({ clients: [client], invoices: [invoice({ id: "h1", seq: 1, imported: true })] }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(await store.listInvoices()).toHaveLength(1);
    expect(await store.listClients()).toEqual([]);
  });

  it("can be seeded for tests and dev", async () => {
    seedMemoryStore({ invoices: [invoice()], clients: [client] });
    const store = createMemoryStore();
    expect(await store.listInvoices()).toHaveLength(1);
    expect(await store.listClients()).toEqual([client]);
  });
});

describe("memory store clients", () => {
  it("inserts then updates a client by id", async () => {
    const store = createMemoryStore();
    await store.upsertClient(client);
    await store.upsertClient({ ...client, paymentTermDays: 45 });
    const all = await store.listClients();
    expect(all).toHaveLength(1);
    expect(all[0].paymentTermDays).toBe(45);
  });
});

describe("memory store PDFs", () => {
  it("stores a new PDF and reads it back by file id", async () => {
    const store = createMemoryStore();
    const bytes = new TextEncoder().encode("%PDF-1.4 test");
    const up = await store.uploadPdf({ invoiceId: "inv-1", year: 2026, fileName: "Horvath 058-10-26.pdf", bytes });
    expect(up.fileId).toBe("inv-1");
    expect(up.url).toBe("/api/pdf/inv-1");
    expect(await store.getPdf(up.fileId)).toEqual(bytes);
  });

  it("replaces content in place when an existing file id is given", async () => {
    const store = createMemoryStore();
    const first = await store.uploadPdf({
      invoiceId: "inv-1",
      year: 2026,
      fileName: "a.pdf",
      bytes: new TextEncoder().encode("v1"),
    });
    const second = await store.uploadPdf({
      invoiceId: "inv-1",
      year: 2026,
      fileName: "b.pdf",
      bytes: new TextEncoder().encode("v2"),
      existingFileId: first.fileId,
    });
    expect(second.fileId).toBe(first.fileId);
    expect(new TextDecoder().decode(await store.getPdf(first.fileId))).toBe("v2");
  });

  it("fails with not_found for an unknown PDF", async () => {
    await expect(createMemoryStore().getPdf("nope")).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("memory store settings", () => {
  beforeEach(() => resetMemoryStore());

  it("returns defaults until something is saved, then the saved value", async () => {
    const store = createMemoryStore();
    await expect(store.getSettings()).resolves.toEqual({ showPayment: true, showHandedOver: true });
    await store.saveSettings({ showPayment: false, showHandedOver: true });
    await expect(createMemoryStore().getSettings()).resolves.toEqual({ showPayment: false, showHandedOver: true });
    resetMemoryStore();
    await expect(store.getSettings()).resolves.toEqual({ showPayment: true, showHandedOver: true });
  });
});

describe("memory store company info", () => {
  beforeEach(() => resetMemoryStore());

  it("starts from the invoice details, keeps saved values and drops unknown keys", async () => {
    const store = createMemoryStore();
    const initial = await store.getCompanyInfo();
    expect(initial.idNumber).toBe(DEFAULT_COMPANY_INFO.idNumber);
    expect(initial.vatNumber).toBe("");

    await store.saveCompanyInfo({ ...initial, vatNumber: "  200123456789 ", extra: "x" } as typeof initial);
    const saved = await createMemoryStore().getCompanyInfo();
    expect(saved.vatNumber).toBe("200123456789");
    expect(saved).not.toHaveProperty("extra");

    resetMemoryStore();
    await expect(store.getCompanyInfo()).resolves.toEqual(DEFAULT_COMPANY_INFO);
  });
});
