import { beforeEach, describe, expect, it } from "vitest";
import type { Client, Invoice } from "@/domain/types";
import { consolidateClients, listClients, saveClient, type ClientInputRaw } from "@/services/clients";
import { createMemoryStore, resetMemoryStore, seedMemoryStore } from "@/store/memory";

function input(overrides: Partial<ClientInputRaw> = {}): ClientInputRaw {
  return {
    name: "Lupon Ventures d.o.o.",
    address: "Trg Solidarnosti 4\n71000 Sarajevo",
    idNumber: "4227619600001",
    vatNumber: "227619600001",
    kind: "domaca",
    currency: "BAM",
    paymentTermDays: "7",
    language: "bs",
    ...overrides,
  };
}

let ids = 0;
const deps = () => ({ store: createMemoryStore(), newId: () => `cl-${++ids}` });

beforeEach(() => {
  resetMemoryStore();
  ids = 0;
});

describe("saveClient", () => {
  it("creates a client with a generated id and trimmed fields", async () => {
    const d = deps();
    const r = await saveClient(d, input({ name: "  Lupon Ventures d.o.o. ", vatNumber: "" }));
    if (!r.ok) throw new Error(JSON.stringify(r.error));

    expect(r.value).toEqual({
      id: "cl-1",
      name: "Lupon Ventures d.o.o.",
      address: "Trg Solidarnosti 4\n71000 Sarajevo",
      idNumber: "4227619600001",
      vatNumber: undefined,
      kind: "domaca",
      currency: "BAM",
      paymentTermDays: 7,
      language: "bs",
    });
    expect(await d.store.listClients()).toHaveLength(1);
  });

  it("updates an existing client in place", async () => {
    const d = deps();
    const created = await saveClient(d, input());
    if (!created.ok) throw new Error("expected ok");

    const updated = await saveClient(d, input({ paymentTermDays: "30", currency: "EUR" }), created.value.id);
    if (!updated.ok) throw new Error("expected ok");

    expect(updated.value.id).toBe(created.value.id);
    expect(updated.value.paymentTermDays).toBe(30);
    expect(updated.value.currency).toBe("EUR");
    expect(await d.store.listClients()).toHaveLength(1);
  });

  it("rejects an unknown id", async () => {
    const r = await saveClient(deps(), input(), "missing");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("not_found");
  });

  it("reports field errors and stores nothing", async () => {
    const d = deps();
    const r = await saveClient(d, input({ name: " ", paymentTermDays: "7,5", currency: "" }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("validation");
    if (r.error.code !== "validation") return;
    expect(r.error.fieldErrors.name).toBe("Naziv je obavezan.");
    expect(r.error.fieldErrors.paymentTermDays).toBeDefined();
    expect(r.error.fieldErrors.currency).toBe("Valuta je obavezna.");
    expect(await d.store.listClients()).toHaveLength(0);
  });

  it("uppercases the currency code", async () => {
    const r = await saveClient(deps(), input({ kind: "inostrana", currency: "sar", language: "en" }));
    if (!r.ok) throw new Error("expected ok");
    expect(r.value.currency).toBe("SAR");
  });
});

describe("listClients", () => {
  it("lists clients sorted by name", async () => {
    seedMemoryStore({
      clients: [
        { id: "b", name: "Zeta", address: "", kind: "domaca", currency: "BAM", paymentTermDays: 7, language: "bs" },
        { id: "a", name: "alfa", address: "", kind: "domaca", currency: "BAM", paymentTermDays: 7, language: "bs" },
      ],
    });
    const names = (await listClients(createMemoryStore())).map((c) => c.name);
    expect(names).toEqual(["alfa", "Zeta"]);
  });
});

describe("consolidateClients", () => {
  const c = (id: string, name: string, extra: Partial<Client> = {}): Client => ({
    id,
    name,
    address: "",
    kind: "domaca",
    currency: "BAM",
    paymentTermDays: 7,
    language: "bs",
    ...extra,
  });
  const inv = (id: string, seq: number, clientId: string | undefined, name: string, extra: Partial<Invoice> = {}): Invoice => ({
    id,
    seq,
    number: `${String(seq).padStart(3, "0")}-01/25`,
    date: "2025-01-01",
    clientId,
    client: { name, address: "" },
    kind: "domaca",
    currency: "BAM",
    items: [],
    paymentTermDays: 7,
    totals: { netMinor: 1, vatMinor: 0, grossMinor: 1, whtMinor: 0, payableMinor: 1, bamMinor: 1 },
    amountBamMinor: 1,
    state: "Poslana",
    paymentStatus: "Plaćena",
    imported: true,
    reviewed: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...extra,
  });

  it("merges every known spelling into one canonical client and rewrites its invoices", async () => {
    seedMemoryStore({
      clients: [
        c("a", "Lupon Tech"),
        c("b", "Lupon Technologies", { address: "Ulica 1", idNumber: "42001" }),
        c("v", "Lupon Ventures"),
        c("s", "Lupon Sarajevo", { vatNumber: "2276" }),
        c("f", "Finrelay"),
      ],
      invoices: [
        inv("1", 1, "a", "Lupon Tech"),
        inv("2", 2, "b", "Lupon Technologies"),
        inv("3", 3, undefined, "LuponTech"),
        inv("4", 4, "v", "Lupon Ventures"),
        inv("5", 5, "s", "Lupon Sarajevo"),
        inv("6", 6, "f", "Finrelay"),
      ],
    });
    const store = createMemoryStore();

    const summary = await consolidateClients(store);

    const clients = await store.listClients();
    expect(clients.map((x) => x.name).sort()).toEqual(["Finrelay", "Lupon Technologies d.o.o.", "Lupon Ventures d.o.o."]);
    const tech = clients.find((x) => x.name === "Lupon Technologies d.o.o.")!;
    const ventures = clients.find((x) => x.name === "Lupon Ventures d.o.o.")!;
    expect(tech).toMatchObject({ address: "Ulica 1", idNumber: "42001" });
    expect(ventures).toMatchObject({ vatNumber: "2276" });

    const byId = new Map((await store.listInvoices()).map((i) => [i.id, i]));
    for (const id of ["1", "2", "3"]) {
      expect(byId.get(id)).toMatchObject({ clientId: tech.id, client: { name: "Lupon Technologies d.o.o." } });
    }
    for (const id of ["4", "5"]) {
      expect(byId.get(id)).toMatchObject({ clientId: ventures.id, client: { name: "Lupon Ventures d.o.o." } });
    }
    expect(byId.get("6")).toMatchObject({ clientId: "f", client: { name: "Finrelay" } });
    expect(summary).toEqual({ clientsRemoved: 2, invoicesUpdated: 5 });
  });

  it("fills an untouched client with the details from the earlier invoices", async () => {
    seedMemoryStore({
      clients: [c("t", "LuponTech"), c("p", "Pcmc"), c("e", "Effective digital")],
      invoices: [inv("1", 1, "t", "LuponTech"), inv("2", 2, "p", "Pcmc"), inv("3", 3, "e", "Effective digital")],
    });
    const store = createMemoryStore();

    await consolidateClients(store);

    const clients = await store.listClients();
    expect(clients.find((x) => x.id === "t")).toEqual({
      id: "t",
      name: "Lupon Technologies d.o.o.",
      address: "Bratstvo I 6, 10410, Velika Gorica, Hrvatska",
      idNumber: "18397783239",
      kind: "inostrana",
      currency: "EUR",
      paymentTermDays: 7,
      language: "en",
    });
    expect(clients.find((x) => x.id === "p")).toMatchObject({
      name: "PCMC Engineering d.o.o.",
      address: "Ul. Branilaca Sarajeva 45, 71103 Sarajevo",
      idNumber: "4202947950009",
      vatNumber: "202947950009",
      kind: "domaca",
    });
    expect(clients.find((x) => x.id === "e")).toMatchObject({ name: "Effective Digital", idNumber: "37884244030", currency: "EUR" });
    expect((await store.listInvoices()).find((i) => i.id === "2")?.client.name).toBe("PCMC Engineering d.o.o.");
  });

  it("keeps what was filled in by hand and only adds the missing fields", async () => {
    seedMemoryStore({
      clients: [c("f", "Finrelay", { address: "Nova adresa 1, Sofia", kind: "domaca", currency: "BAM" })],
      invoices: [],
    });
    const store = createMemoryStore();

    await consolidateClients(store);

    expect((await store.listClients())[0]).toMatchObject({
      address: "Nova adresa 1, Sofia",
      idNumber: "207421776",
      kind: "domaca",
      currency: "BAM",
    });
  });

  it("changes nothing the second time", async () => {
    seedMemoryStore({ clients: [c("a", "Lupon Tech"), c("v", "Lupon Sarajevo")], invoices: [inv("1", 1, "a", "Lupon Tech")] });
    const store = createMemoryStore();
    await consolidateClients(store);
    expect(await consolidateClients(store)).toEqual({ clientsRemoved: 0, invoicesUpdated: 0 });
  });
});
