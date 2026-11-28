import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextSeq, nextNumber } from "@/domain/numbering";
import type { Client, Invoice } from "@/domain/types";
import * as parseXlsx from "@/import/parseXlsx";

vi.mock("@/import/parseXlsx", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/import/parseXlsx")>();
  return { ...mod, parseWorkbook: vi.fn(mod.parseWorkbook) };
});
import { MAX_UPLOAD_BYTES, commitImport, previewImport } from "@/services/import";
import { createMemoryStore, resetMemoryStore, seedMemoryStore } from "@/store/memory";

const FIXTURE = path.join(__dirname, "..", "import", "fixtures", "brojevi-sample.xlsx");
const fixture = () => new Uint8Array(readFileSync(FIXTURE));

function existingInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: "inv-x",
    seq: 1,
    number: "001-01/24",
    date: "2024-01-01",
    client: { name: "Neko", address: "" },
    kind: "domaca",
    currency: "BAM",
    items: [{ description: "x", quantity: 1, unitPriceMinor: 100 }],
    paymentTermDays: 7,
    totals: { netMinor: 100, vatMinor: 0, grossMinor: 100, whtMinor: 0, payableMinor: 100, bamMinor: 100 },
    amountBamMinor: 100,
    state: "Izdata",
    paymentStatus: "Nije plaćena",
    imported: false,
    reviewed: false,
    createdAt: "2024-01-01T00:00:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  resetMemoryStore();
  vi.clearAllMocks();
});

describe("previewImport", () => {
  it("reads every year sheet of the fixture and ignores the Uplate sheet and total rows", () => {
    const result = previewImport(fixture());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { rows, errors } = result.value;
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(15);
    expect(rows.map((r) => r.year)).toEqual([
      2024, 2024, 2024, 2024, 2024, 2024, 2024, 2024,
      2025, 2025, 2025, 2025, 2025,
      2026, 2026,
    ]);
    expect(rows.map((r) => r.number)).toEqual([
      "001-05/24", "002-05/24", "007-07/24", "007-07/24", "011-09/24", "011-10/24", "015-11/24", "021-12/24",
      "022-01/25", "030-06/25", "035-09/25", "036-10/25", "40-12/25",
      "050-03/26", "058-11/26",
    ]);
    expect(rows.some((r) => r.clientName === "Ukupno" || r.originalClientName === "Ukupno")).toBe(false);
    expect(rows.every((r) => r.amountBamMinor < 4_000_000)).toBe(true);
  });

  it("carries the flags, the storno state and the normalized names through from the sheet", () => {
    const result = previewImport(fixture());
    if (!result.ok) throw new Error(result.error.message);
    const byNumber = (n: string) => result.value.rows.filter((r) => r.number === n);

    expect(byNumber("007-07/24").map((r) => r.flags)).toEqual([
      ["Duplikat broja 007-07/24"],
      ["Duplikat broja 007-07/24"],
    ]);
    expect(byNumber("011-09/24")[0].flags).toEqual(["Isti redni broj kao 011-10/24"]);
    expect(byNumber("011-10/24")[0].flags).toEqual(["Isti redni broj kao 011-09/24"]);
    expect(byNumber("40-12/25")[0]).toMatchObject({ seq: 40, flags: ["Broj bez vodećih nula"] });
    expect(byNumber("021-12/24")[0]).toMatchObject({ state: "Stornirana", amountBamMinor: 0 });
    expect(byNumber("015-11/24")[0]).toMatchObject({
      clientName: "Horvath Saudi Arabia LLC",
      originalClientName: "Horvat",
    });
    expect(new Set(result.value.rows.map((r) => r.clientName))).toEqual(
      new Set(["Lupon Ventures d.o.o.", "PCMC Engineering d.o.o.", "Effective Digital", "Finrelay", "Horvath Saudi Arabia LLC", "Lupon Technologies d.o.o."]),
    );
  });

  it("rejects an upload over 5 MB before parsing it", () => {
    const result = previewImport(new Uint8Array(MAX_UPLOAD_BYTES + 1));
    expect(result).toMatchObject({ ok: false, error: { code: "too_large" } });
    expect(vi.mocked(parseXlsx.parseWorkbook)).not.toHaveBeenCalled();
  });

  it("reports a file that is not a readable workbook", () => {
    const result = previewImport(fixture().subarray(0, 300));
    expect(result).toMatchObject({ ok: false, error: { code: "unreadable" } });
  });

  it("reports a file without year sheets", () => {
    const result = previewImport(new TextEncoder().encode("a,b,c\n1,2,3\n"));
    expect(result).toMatchObject({ ok: false, error: { code: "no_year_sheets" } });
  });
});

describe("commitImport", () => {
  it("writes every normalized row into the empty register and creates the clients", async () => {
    const store = createMemoryStore();
    const result = await commitImport(store, fixture());
    expect(result).toEqual({ ok: true, value: { invoices: 15, clients: 6 } });

    const invoices = await store.listInvoices();
    expect(invoices).toHaveLength(15);
    expect(new Set(invoices.map((i) => i.id)).size).toBe(15);
    expect(new Set(invoices.map((i) => i.idempotencyKey)).size).toBe(15);
    expect(invoices.every((i) => i.imported && !i.reviewed && i.paymentStatus === "Plaćena")).toBe(true);
    expect(invoices.every((i) => i.kind === "domaca" && i.currency === "BAM")).toBe(true);

    const dupes = invoices.filter((i) => i.number === "007-07/24");
    expect(dupes).toHaveLength(2);
    expect(dupes.map((i) => i.importNote)).toEqual(["Duplikat broja 007-07/24", "Duplikat broja 007-07/24"]);

    const unpadded = invoices.find((i) => i.number === "40-12/25");
    expect(unpadded).toMatchObject({ seq: 40, importNote: "Broj bez vodećih nula", date: "2025-12-01" });

    const storno = invoices.find((i) => i.number === "021-12/24");
    expect(storno).toMatchObject({ state: "Stornirana", amountBamMinor: 0 });
    expect(invoices.filter((i) => i.state === "Poslana")).toHaveLength(14);

    const clients = await store.listClients();
    expect(clients.map((c) => c.name).sort()).toEqual(
      ["Effective Digital", "Finrelay", "Horvath Saudi Arabia LLC", "Lupon Technologies d.o.o.", "Lupon Ventures d.o.o.", "PCMC Engineering d.o.o."],
    );
    const luponTech = clients.find((c) => c.name === "Lupon Technologies d.o.o.")!;
    expect(invoices.filter((i) => i.clientId === luponTech.id).map((i) => i.number)).toEqual([
      "022-01/25", "030-06/25", "035-09/25", "40-12/25",
    ]);
    expect(invoices.find((i) => i.number === "036-10/25")?.clientId).not.toBe(luponTech.id);
  });

  it("links imported rows to an already saved client with the same name instead of creating a second one", async () => {
    const existing: Client = {
      id: "cl-finrelay",
      name: "finrelay",
      address: "Sarajevo",
      kind: "domaca",
      currency: "BAM",
      paymentTermDays: 7,
      language: "bs",
    };
    seedMemoryStore({ clients: [existing] });
    const store = createMemoryStore();
    const result = await commitImport(store, fixture());
    expect(result).toEqual({ ok: true, value: { invoices: 15, clients: 5 } });
    const clients = await store.listClients();
    expect(clients.filter((c) => c.name.toLowerCase() === "finrelay")).toEqual([existing]);
    const invoices = await store.listInvoices();
    expect(invoices.filter((i) => i.clientId === "cl-finrelay").map((i) => i.number)).toEqual(["011-09/24", "058-11/26"]);
  });

  it("continues the numbering from the imported history", async () => {
    const store = createMemoryStore();
    await commitImport(store, fixture());
    const invoices = await store.listInvoices();
    expect(nextSeq(invoices)).toBe(59);
    expect(nextNumber(invoices, "2026-11-03")).toEqual({ seq: 59, number: "059-11/26" });
  });

  it("refuses to commit when the register already holds any row", async () => {
    seedMemoryStore({ invoices: [existingInvoice()] });
    const store = createMemoryStore();
    const bulk = vi.spyOn(store, "importHistory");
    const result = await commitImport(store, fixture());
    expect(result).toMatchObject({ ok: false, error: { code: "register_not_empty" } });
    expect(bulk).not.toHaveBeenCalled();
    expect(await store.listInvoices()).toHaveLength(1);
  });

  it("refuses a second commit after a successful import", async () => {
    const store = createMemoryStore();
    expect((await commitImport(store, fixture())).ok).toBe(true);
    const second = await commitImport(store, fixture());
    expect(second).toMatchObject({ ok: false, error: { code: "register_not_empty" } });
    expect(await store.listInvoices()).toHaveLength(15);
  });

  it("rejects an upload over 5 MB before parsing and before touching the store", async () => {
    const store = createMemoryStore();
    const list = vi.spyOn(store, "listInvoices");
    const result = await commitImport(store, new Uint8Array(MAX_UPLOAD_BYTES + 1));
    expect(result).toMatchObject({ ok: false, error: { code: "too_large" } });
    expect(vi.mocked(parseXlsx.parseWorkbook)).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
  });

  it("accepts already parsed source rows, so a previewed upload can be committed without the file", async () => {
    const preview = previewImport(fixture());
    if (!preview.ok) throw new Error(preview.error.message);
    const store = createMemoryStore();
    const result = await commitImport(store, preview.value.source);
    expect(result).toEqual({ ok: true, value: { invoices: 15, clients: 6 } });
  });

  it("refuses the commit while any row has an unreadable number, since it could be the highest one", async () => {
    const store = createMemoryStore();
    const result = await commitImport(store, [
      { year: 2026, row: 2, client: "Pcmc", number: "058-11:26", amount: 100 },
      { year: 2026, row: 3, client: "Pcmc", number: "057-10/26", amount: 1500 },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("rows_with_errors");
    expect(await store.listInvoices()).toEqual([]);
    expect(await store.listClients()).toEqual([]);
  });
});
