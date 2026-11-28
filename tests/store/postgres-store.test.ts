/**
 * The Postgres store runs here against PGlite, a real Postgres in process,
 * through the same `SqlClient` surface the Neon driver provides in production.
 */
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Client, Invoice } from "@/domain/types";
import { createPostgresStore } from "@/store/postgres/store";
import type { SqlClient, SqlRow } from "@/store/postgres/sql";
import { StoreError, type Store } from "@/store/types";

function pgliteSql(db: PGlite): SqlClient {
  return {
    async query(text, params = []) {
      return (await db.query<SqlRow>(text, params)).rows;
    },
    async transaction(statements) {
      await db.transaction(async (tx) => {
        for (const s of statements) await tx.query(s.text, s.params ?? []);
      });
    },
  };
}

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
    items: [{ description: "Consulting č ć š", quantity: 2.5, unitPriceMinor: 100000 }],
    whtPercent: 5,
    rate: "1.95583",
    rateNote: "CBBH srednji kurs",
    paymentTermDays: 30,
    totals: { netMinor: 250000, vatMinor: 0, grossMinor: 250000, whtMinor: 12500, payableMinor: 237500, bamMinor: 464510 },
    amountBamMinor: 464510,
    state: "Izdata",
    paymentStatus: "Nije plaćena",
    bf: "BF-77",
    idempotencyKey: "key-1",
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

let db: PGlite;
let sql: SqlClient;
let store: Store;

beforeAll(async () => {
  db = new PGlite();
  sql = pgliteSql(db);
  store = createPostgresStore(sql);
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  // Touch the store first so the schema exists, then start every test from empty tables.
  await store.listInvoices();
  await db.exec("DELETE FROM pdfs; DELETE FROM invoices; DELETE FROM clients; DELETE FROM settings; DELETE FROM partner_entries; DELETE FROM partners; DELETE FROM contract_files; DELETE FROM contracts; DELETE FROM person_document_files; DELETE FROM person_documents; DELETE FROM contract_people; DELETE FROM activity_log; DELETE FROM time_entries; DELETE FROM timesheet_settings; DELETE FROM agent_tokens; DELETE FROM users; DELETE FROM brand_images;");
});

describe("postgres store schema", () => {
  it("creates the tables on first use and tolerates running the setup again", async () => {
    const tables = await sql.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`,
    );
    expect(tables.map((t) => t.table_name)).toEqual(["activity_log", "agent_tokens", "brand_images", "clients", "contract_files", "contract_people", "contracts", "invoices", "partner_entries", "partners", "pdfs", "person_document_files", "person_documents", "settings", "time_entries", "timesheet_settings", "users"]);

    const second = createPostgresStore(sql);
    await expect(second.listInvoices()).resolves.toEqual([]);
    await expect(createPostgresStore(sql).listClients()).resolves.toEqual([]);
  });
});

describe("postgres store invoices", () => {
  it("round-trips an invoice with every optional field and reads it back by id", async () => {
    const inv = invoice();
    expect(await store.appendInvoice(inv)).toEqual(inv);
    expect(await store.getInvoice("inv-1")).toEqual(inv);
    expect(await store.listInvoices()).toEqual([inv]);
    expect(await store.getInvoice("missing")).toBeUndefined();
  });

  it("lists rows in insertion order", async () => {
    await store.appendInvoice(invoice({ id: "a", seq: 1, createdAt: "2026-01-01T00:00:00.000Z" }));
    await store.appendInvoice(invoice({ id: "b", seq: 2, createdAt: "2026-01-02T00:00:00.000Z" }));
    await store.appendInvoice(invoice({ id: "c", seq: 3, createdAt: "2026-01-03T00:00:00.000Z" }));
    expect((await store.listInvoices()).map((i) => i.id)).toEqual(["a", "b", "c"]);
  });

  it("rejects a second non-imported row with the same Seq as a conflict", async () => {
    await store.appendInvoice(invoice({ id: "a", seq: 59 }));
    await expect(store.appendInvoice(invoice({ id: "b", seq: 59 }))).rejects.toMatchObject({
      name: "StoreError",
      code: "conflict",
    });
    expect((await store.listInvoices()).map((i) => i.id)).toEqual(["a"]);
  });

  it("rejects a duplicate id as a conflict", async () => {
    await store.appendInvoice(invoice({ id: "a", seq: 1 }));
    await expect(store.appendInvoice(invoice({ id: "a", seq: 2 }))).rejects.toBeInstanceOf(StoreError);
  });

  it("accepts imported rows that repeat a Seq, as the old register did", async () => {
    await store.appendInvoice(invoice({ id: "h1", seq: 7, number: "007-07/24", imported: true }));
    await store.appendInvoice(invoice({ id: "h2", seq: 7, number: "007-07/24", imported: true }));
    await store.appendInvoice(invoice({ id: "h3", seq: 11, number: "011-09/24", imported: true }));
    await store.appendInvoice(invoice({ id: "h4", seq: 11, number: "011-10/24", imported: true }));
    expect(await store.listInvoices()).toHaveLength(4);
    // A row the app numbers itself is still unique among non-imported rows only.
    await store.appendInvoice(invoice({ id: "n1", seq: 11 }));
    await expect(store.appendInvoice(invoice({ id: "n2", seq: 11 }))).rejects.toMatchObject({ code: "conflict" });
  });

  it("updates the row in place and fails with not_found for an unknown id", async () => {
    await store.appendInvoice(invoice());
    const changed = invoice({ state: "Poslana", paymentStatus: "Plaćena", bf: "BF-99", pdfFileId: "inv-1" });
    await store.updateInvoice(changed);
    expect(await store.getInvoice("inv-1")).toEqual(changed);
    const columns = await sql.query(`SELECT state, payment_status FROM invoices WHERE id = 'inv-1'`);
    expect(columns[0]).toEqual({ state: "Poslana", payment_status: "Plaćena" });
    await expect(store.updateInvoice(invoice({ id: "nope" }))).rejects.toMatchObject({ code: "not_found" });
  });

  it("deletes only the named row and ignores unknown ids", async () => {
    await store.appendInvoice(invoice({ id: "a", seq: 1 }));
    await store.appendInvoice(invoice({ id: "b", seq: 2 }));
    await store.deleteInvoiceRow("a");
    await store.deleteInvoiceRow("missing");
    expect((await store.listInvoices()).map((i) => i.id)).toEqual(["b"]);
  });
});

describe("postgres store history import", () => {
  const history = [
    invoice({ id: "h1", seq: 7, number: "007-07/24", imported: true, state: "Poslana" }),
    invoice({ id: "h2", seq: 7, number: "007-07/24", imported: true, state: "Poslana" }),
    invoice({ id: "h3", seq: 8, number: "008-08/24", imported: true, state: "Stornirana", amountBamMinor: 0 }),
  ];

  it("writes the clients and the rows, duplicate Seqs included", async () => {
    await store.importHistory({ clients: [client], invoices: history });
    expect((await store.listInvoices()).map((i) => i.number)).toEqual(["007-07/24", "007-07/24", "008-08/24"]);
    expect(await store.listClients()).toEqual([client]);
  });

  it("refuses to write into a register that already holds a row, and writes nothing at all", async () => {
    await store.appendInvoice(invoice({ id: "existing", seq: 1 }));
    await expect(store.importHistory({ clients: [client], invoices: history })).rejects.toMatchObject({
      name: "StoreError",
      code: "conflict",
    });
    expect((await store.listInvoices()).map((i) => i.id)).toEqual(["existing"]);
    expect(await store.listClients()).toEqual([]);
  });

  it("rolls everything back when one row cannot be written", async () => {
    const broken = [...history, invoice({ id: "h1", seq: 9, imported: true })];
    await expect(store.importHistory({ clients: [client], invoices: broken })).rejects.toThrow();
    expect(await store.listInvoices()).toEqual([]);
    expect(await store.listClients()).toEqual([]);
  });

  it("lets only one of two concurrent commits land", async () => {
    const results = await Promise.allSettled([
      store.importHistory({ clients: [client], invoices: history }),
      store.importHistory({ clients: [{ ...client, id: "cl-2" }], invoices: history.map((h) => ({ ...h, id: `${h.id}-b` })) }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected");
    expect(failed && (failed.reason as StoreError).code).toBe("conflict");
    expect(await store.listInvoices()).toHaveLength(3);
    expect(await store.listClients()).toHaveLength(1);
  });
});

describe("postgres store clients", () => {
  it("inserts then updates a client by id", async () => {
    await store.upsertClient(client);
    await store.upsertClient({ ...client, paymentTermDays: 45, name: "Horvath Group" });
    const all = await store.listClients();
    expect(all).toEqual([{ ...client, paymentTermDays: 45, name: "Horvath Group" }]);
  });
});

describe("postgres store PDFs", () => {
  const bytes = () => new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x00, 0xff, 0x10]);

  it("stores the bytes under the invoice id and reads them back intact", async () => {
    await store.appendInvoice(invoice());
    const up = await store.uploadPdf({ invoiceId: "inv-1", year: 2026, fileName: "Horvath 058-10-26.pdf", bytes: bytes() });
    expect(up).toEqual({ fileId: "inv-1", url: "/api/pdf/inv-1" });
    expect(await store.getPdf("inv-1")).toEqual(bytes());
  });

  it("replaces the content in place on a second upload for the same invoice", async () => {
    await store.appendInvoice(invoice());
    await store.uploadPdf({ invoiceId: "inv-1", year: 2026, fileName: "a.pdf", bytes: new TextEncoder().encode("v1") });
    const second = await store.uploadPdf({
      invoiceId: "inv-1",
      year: 2026,
      fileName: "b.pdf",
      bytes: new TextEncoder().encode("v2"),
      existingFileId: "inv-1",
    });
    expect(second.fileId).toBe("inv-1");
    expect(new TextDecoder().decode(await store.getPdf("inv-1"))).toBe("v2");
    expect(await sql.query(`SELECT count(*)::int AS n FROM pdfs`)).toEqual([{ n: 1 }]);
  });

  it("fails with not_found for an unknown PDF and drops the PDF with its invoice", async () => {
    await expect(store.getPdf("nope")).rejects.toMatchObject({ code: "not_found" });
    await store.appendInvoice(invoice());
    await store.uploadPdf({ invoiceId: "inv-1", year: 2026, fileName: "a.pdf", bytes: bytes() });
    await store.deleteInvoiceRow("inv-1");
    await expect(store.getPdf("inv-1")).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("postgres store settings", () => {
  it("returns defaults until something is saved, then overwrites the one row", async () => {
    await expect(store.getSettings()).resolves.toEqual({ showPayment: true, showHandedOver: true });
    await store.saveSettings({ showPayment: false, showHandedOver: true });
    await expect(store.getSettings()).resolves.toEqual({ showPayment: false, showHandedOver: true });
    await store.saveSettings({ showPayment: true, showHandedOver: true });
    await expect(store.getSettings()).resolves.toEqual({ showPayment: true, showHandedOver: true });
    await expect(sql.query(`SELECT count(*)::int AS n FROM settings`)).resolves.toEqual([{ n: 1 }]);
  });
});

describe("postgres store setup and brand images", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

  it("keeps the setup steps next to the settings", async () => {
    await expect(store.getSetup()).resolves.toEqual({ steps: {} });
    await store.saveSetup({ steps: { podaci: "done", logo: "skipped" } });
    await expect(store.getSetup()).resolves.toEqual({ steps: { podaci: "done", logo: "skipped" } });
  });

  it("stores, replaces and lists uploaded images", async () => {
    await expect(store.getBrandImage("logo")).resolves.toBeUndefined();
    await expect(store.listBrandImages()).resolves.toEqual({});
    await store.saveBrandImage("logo", { bytes: png, contentType: "image/png", updatedAt: "2026-11-28T10:00:00.000Z" });
    await store.saveBrandImage("logo", { bytes: png.slice(0, 9), contentType: "image/png", updatedAt: "2026-11-28T11:00:00.000Z" });
    const logo = await store.getBrandImage("logo");
    expect(Array.from(logo!.bytes)).toEqual(Array.from(png.slice(0, 9)));
    expect(logo!.contentType).toBe("image/png");
    await expect(store.listBrandImages()).resolves.toEqual({ logo: "2026-11-28T11:00:00.000Z" });
  });
});

describe("postgres store activity log", () => {
  it("lists one area newest first and pages with before", async () => {
    const ev = (id: string, at: string, area: "fakture" | "klijenti") => ({ id, at, area, action: `a-${id}` });
    await store.appendActivity(ev("1", "2026-11-05T08:00:00.000Z", "fakture"));
    await store.appendActivity(ev("2", "2026-11-05T09:00:00.000Z", "klijenti"));
    await store.appendActivity(ev("3", "2026-11-05T10:00:00.000Z", "fakture"));
    expect((await store.listActivity("fakture", { limit: 10 })).map((e) => e.id)).toEqual(["3", "1"]);
    expect((await store.listActivity("fakture", { limit: 1 })).map((e) => e.id)).toEqual(["3"]);
    expect((await store.listActivity("fakture", { limit: 10, before: "2026-11-05T10:00:00.000Z" })).map((e) => e.id)).toEqual(["1"]);
    expect(await store.listActivity("klijenti", { limit: 10 })).toEqual([ev("2", "2026-11-05T09:00:00.000Z", "klijenti")]);
  });

  it("lists every area together and filters by who made the change", async () => {
    const actor = (id: string) => ({ id, name: `User ${id}` });
    await store.appendActivity({ id: "1", at: "2026-11-05T08:00:00.000Z", area: "fakture", action: "a", actor: actor("u1") });
    await store.appendActivity({ id: "2", at: "2026-11-05T09:00:00.000Z", area: "klijenti", action: "b", actor: actor("u2") });
    await store.appendActivity({ id: "3", at: "2026-11-05T10:00:00.000Z", area: "dokumenti", action: "c", actor: actor("u1") });
    expect((await store.listActivity(undefined, { limit: 10 })).map((e) => e.id)).toEqual(["3", "2", "1"]);
    expect((await store.listActivity(undefined, { limit: 10, actorId: "u1" })).map((e) => e.id)).toEqual(["3", "1"]);
    expect((await store.listActivity(undefined, { limit: 10, actorId: "u1", before: "2026-11-05T10:00:00.000Z" })).map((e) => e.id)).toEqual(["1"]);
    expect((await store.listActivity("klijenti", { limit: 10, actorId: "u1" }))).toEqual([]);
  });
});

describe("postgres store person documents", () => {
  const doc = (id: string, personId: string) => ({
    id,
    personId,
    title: `Dokument ${id}`,
    file: { name: `${id}.pdf`, type: "application/pdf", size: 3 },
    createdAt: `2026-11-0${id}T10:00:00.000Z`,
  });

  it("keeps the record and the file together, and blocks removing a person who still has documents", async () => {
    await store.upsertContractPerson({ id: "p1", name: "Berina Smajić" });
    await store.savePersonDocument(doc("1", "p1"), new Uint8Array([1, 2, 3]));
    await store.savePersonDocument(doc("2", "p1"), new Uint8Array([4, 5, 6]));
    expect((await store.listPersonDocuments("p1")).map((d) => d.id)).toEqual(["2", "1"]);
    expect([...(await store.getPersonDocumentFile("1"))]).toEqual([1, 2, 3]);

    // Saving without bytes keeps the file.
    await store.savePersonDocument({ ...doc("1", "p1"), title: "Novo" });
    expect((await store.getPersonDocument("1"))?.title).toBe("Novo");
    expect([...(await store.getPersonDocumentFile("1"))]).toEqual([1, 2, 3]);

    await expect(store.deleteContractPerson("p1")).rejects.toMatchObject({ code: "conflict" });
    await store.deletePersonDocument("1");
    await expect(store.getPersonDocumentFile("1")).rejects.toMatchObject({ code: "not_found" });
    await expect(store.savePersonDocument(doc("3", "nobody"), new Uint8Array([1]))).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("postgres store partners", () => {
  const entry = (overrides = {}) => ({
    id: "e-1",
    partnerId: "p-1",
    date: "2026-10-01",
    kind: "uplata" as const,
    amountMinor: 150050,
    note: "faktura 058",
    createdAt: "2026-11-05T10:00:00.000Z",
    ...overrides,
  });

  it("round-trips partners and entries, filters entries by partner and updates both in place", async () => {
    await store.upsertPartner({ id: "p-1", name: "Berina" });
    await store.upsertPartner({ id: "p-2", name: "Ahmed" });
    await store.upsertEntry(entry());
    await store.upsertEntry(entry({ id: "e-2", partnerId: "p-2", kind: "isplata", amountMinor: 100, note: undefined }));
    expect((await store.listPartners()).map((p) => p.name)).toEqual(["Ahmed", "Berina"]);
    expect(await store.listEntries("p-1")).toEqual([entry()]);
    expect(await store.listEntries()).toHaveLength(2);

    await store.upsertPartner({ id: "p-1", name: "Berina S." });
    await store.upsertEntry(entry({ amountMinor: 200 }));
    expect((await store.listPartners()).find((p) => p.id === "p-1")?.name).toBe("Berina S.");
    expect((await store.listEntries("p-1"))[0].amountMinor).toBe(200);

    await store.deleteEntry("e-2");
    expect(await store.listEntries("p-2")).toEqual([]);
  });

  it("renames entries stored as leglo/uzeto to uplata/isplata when the schema is set up", async () => {
    await store.upsertPartner({ id: "p-1", name: "Berina" });
    for (const [id, kind] of [["e-1", "leglo"], ["e-2", "uzeto"]]) {
      await sql.query(
        `INSERT INTO partner_entries (id, partner_id, date, kind, amount_minor, data) VALUES ($1, 'p-1', '2026-10-01', $2, 100, $3::jsonb)`,
        [id, kind, JSON.stringify(entry({ id, kind }))],
      );
    }
    const fresh = createPostgresStore(sql);
    expect((await fresh.listEntries("p-1")).map((e) => [e.id, e.kind])).toEqual([["e-1", "uplata"], ["e-2", "isplata"]]);
    expect(await sql.query(`SELECT kind FROM partner_entries ORDER BY id`)).toEqual([{ kind: "uplata" }, { kind: "isplata" }]);
  });

  it("deleting a partner deletes their entries, and an entry for an unknown partner is not_found", async () => {
    await store.upsertPartner({ id: "p-1", name: "Berina" });
    await store.upsertEntry(entry());
    await store.deletePartner("p-1");
    expect(await store.listEntries()).toEqual([]);
    await expect(store.upsertEntry(entry())).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("postgres store contracts", () => {
  const person = { id: "os-1", name: "Amra Hodžić", role: "Saradnica" };
  const contract = {
    id: "ug-1",
    title: "Ugovor o djelu č ć",
    personId: "os-1",
    startDate: "2026-01-01",
    endDate: "2026-12-31",
    createdAt: "2026-01-01T09:00:00.000Z",
    file: { name: "ugovor.pdf", type: "application/pdf", size: 3 },
  };

  it("round-trips people, contracts and the attached file", async () => {
    await store.upsertContractPerson(person);
    await store.upsertContract(contract);
    await store.saveContractFile("ug-1", new Uint8Array([1, 2, 3]));
    expect(await store.listContractPeople()).toEqual([person]);
    expect(await store.listContracts()).toEqual([contract]);
    expect(await store.getContract("ug-1")).toEqual(contract);
    expect([...(await store.getContractFile("ug-1"))]).toEqual([1, 2, 3]);
    await store.saveContractFile("ug-1", new Uint8Array([9]));
    expect([...(await store.getContractFile("ug-1"))]).toEqual([9]);
  });

  it("refuses a contract for an unknown person and a person who still holds contracts", async () => {
    await expect(store.upsertContract(contract)).rejects.toMatchObject({ code: "not_found" });
    await store.upsertContractPerson(person);
    await store.upsertContract(contract);
    await expect(store.deleteContractPerson("os-1")).rejects.toMatchObject({ code: "conflict" });
  });

  it("deletes the file together with its contract", async () => {
    await store.upsertContractPerson(person);
    await store.upsertContract(contract);
    await store.saveContractFile("ug-1", new Uint8Array([1]));
    await store.deleteContract("ug-1");
    await expect(store.getContractFile("ug-1")).rejects.toMatchObject({ code: "not_found" });
    await store.deleteContractPerson("os-1");
    expect(await store.listContractPeople()).toEqual([]);
  });
});

describe("postgres store users", () => {
  const user = (id: string, email: string, name: string) => ({
    id,
    email,
    name,
    role: "user" as const,
    access: ["timesheet" as const],
    passwordHash: "scrypt$a$b",
    sessionVersion: 1,
    active: true,
    createdAt: "2026-11-27T10:00:00.000Z",
  });

  it("round-trips users sorted by name and finds them by e-mail regardless of case", async () => {
    await store.saveUser(user("u-2", "zlatan@newfin.ba", "Zlatan"));
    await store.saveUser(user("u-1", "Amra@newfin.ba", "Amra"));
    expect((await store.listUsers()).map((u) => u.id)).toEqual(["u-1", "u-2"]);
    expect((await store.getUserByEmail("amra@NEWFIN.ba"))?.id).toBe("u-1");
    expect(await store.getUser("u-1")).toEqual(user("u-1", "Amra@newfin.ba", "Amra"));
  });

  it("refuses a second user with the same e-mail in another case, and deletes", async () => {
    await store.saveUser(user("u-1", "amra@newfin.ba", "Amra"));
    await expect(store.saveUser(user("u-2", "AMRA@newfin.ba", "Druga"))).rejects.toMatchObject({ code: "conflict" });
    await store.deleteUser("u-1");
    expect(await store.listUsers()).toEqual([]);
  });
});

describe("postgres store sihterica", () => {
  const owner = {
    id: "u-1",
    email: "amra@newfin.ba",
    name: "Amra",
    role: "user" as const,
    access: ["timesheet" as const],
    passwordHash: "scrypt$a$b",
    sessionVersion: 1,
    active: true,
    createdAt: "2026-11-27T10:00:00.000Z",
  };
  const entry = (id: string, date: string, createdAt = `${date}T09:00:00.000Z`) => ({
    id,
    userId: "u-1",
    date,
    hours: 4.5,
    activity: `Rad ${id}`,
    source: "web" as const,
    createdAt,
    updatedAt: createdAt,
  });

  beforeEach(async () => {
    await store.saveUser(owner);
  });

  it("lists a user's rows by date, per month, and the months newest first", async () => {
    await store.saveTimeEntry(entry("b", "2026-11-03"));
    await store.saveTimeEntry(entry("a", "2026-10-30"));
    await store.saveTimeEntry(entry("c", "2026-11-02"));
    expect((await store.listTimeEntries("u-1")).map((e) => e.id)).toEqual(["a", "c", "b"]);
    expect((await store.listTimeEntries("u-1", "2026-11")).map((e) => e.id)).toEqual(["c", "b"]);
    expect(await store.listTimeEntries("u-1", "2026-12")).toEqual([]);
    expect(await store.listTimeEntryMonths("u-1")).toEqual(["2026-11", "2026-10"]);
    expect(await store.getTimeEntry("a")).toEqual(entry("a", "2026-10-30"));
  });

  it("replaces only the imported months, atomically", async () => {
    await store.saveTimeEntry(entry("old-oct", "2026-10-30"));
    await store.saveTimeEntry(entry("old-nov", "2026-11-03"));
    await store.replaceTimeEntries("u-1", ["2026-11"], [entry("new-nov", "2026-11-05")]);
    expect((await store.listTimeEntries("u-1")).map((e) => e.id)).toEqual(["old-oct", "new-nov"]);
  });

  it("keeps the satnica and tokens, and removes everything with the user", async () => {
    await store.saveTimesheetSettings({ userId: "u-1", rates: [{ from: "2026-10-01", rateMinor: 2500, currency: "EUR" }] });
    expect((await store.getTimesheetSettings("u-1")).rates).toHaveLength(1);
    expect(await store.getTimesheetSettings("nobody")).toEqual({ userId: "nobody", rates: [] });
    const token = { id: "t-1", userId: "u-1", name: "Mac", hash: "h1", prefix: "nfd_abc", createdAt: "2026-11-27T10:00:00.000Z" };
    await store.saveAgentToken(token);
    expect(await store.findAgentToken("h1")).toEqual(token);
    expect(await store.listAgentTokens("u-1")).toEqual([token]);
    await store.saveTimeEntry(entry("a", "2026-11-02"));

    await store.deleteUser("u-1");
    expect(await store.listTimeEntries("u-1")).toEqual([]);
    expect(await store.findAgentToken("h1")).toBeUndefined();
    expect((await store.getTimesheetSettings("u-1")).rates).toEqual([]);
  });

  it("refuses a row for a user that does not exist", async () => {
    await expect(store.saveTimeEntry({ ...entry("x", "2026-11-02"), userId: "nobody" })).rejects.toMatchObject({ code: "not_found" });
  });
});
