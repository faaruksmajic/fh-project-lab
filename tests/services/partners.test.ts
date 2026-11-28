import { beforeEach, describe, expect, it } from "vitest";
import type { Invoice } from "@/domain/types";
import { setInvoicePartner, stornoInvoice } from "@/services/invoices";
import { partnerLedger, partnersOverview, saveEntry, savePartner, settleSaldo } from "@/services/partners";
import { createMemoryStore, resetMemoryStore } from "@/store/memory";

let ids = 0;
const deps = () => ({ store: createMemoryStore(), newId: () => `id-${++ids}`, now: () => new Date("2026-11-05T10:00:00Z") });

beforeEach(() => {
  resetMemoryStore();
  ids = 0;
});

async function partner(d: ReturnType<typeof deps>, name: string) {
  const r = await savePartner(d, { name });
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

describe("savePartner", () => {
  it("adds a partner with a trimmed name and renames it by id", async () => {
    const d = deps();
    const berina = await partner(d, "  Berina ");
    expect(berina).toEqual({ id: "id-1", name: "Berina" });
    const renamed = await savePartner(d, { name: "Berina S." }, berina.id);
    expect(renamed.ok && renamed.value).toEqual({ id: "id-1", name: "Berina S." });
    expect(await d.store.listPartners()).toHaveLength(1);
  });

  it("rejects an empty name and a name already on the list, ignoring case", async () => {
    const d = deps();
    await partner(d, "Berina");
    const empty = await savePartner(d, { name: " " });
    expect(!empty.ok && empty.error.code).toBe("validation");
    const dup = await savePartner(d, { name: "berina" });
    expect(!dup.ok && dup.error.code === "validation" && dup.error.fieldErrors.name).toBe("berina je već na spisku.");
  });
});

describe("saveEntry and balances", () => {
  it("parses the amount with a comma, keeps the note and computes uplate − isplate per partner and in total", async () => {
    const d = deps();
    const berina = await partner(d, "Berina");
    const faruk = await partner(d, "Faruk");
    await saveEntry(d, berina.id, { date: "2026-10-01", kind: "uplata", amount: "1500,50", note: " faktura 058 " });
    await saveEntry(d, berina.id, { date: "2026-10-15", kind: "isplata", amount: "500" });
    await saveEntry(d, faruk.id, { date: "2026-10-02", kind: "isplata", amount: "100.25" });

    const ledger = await partnerLedger(d.store, berina.id);
    expect(ledger?.balance).toEqual({ uplate: 150050, isplate: 50000, poravnanja: 0, saldo: 100050, entries: 2, lastDate: "2026-10-15" });
    expect(ledger?.entries.map((e) => e.date)).toEqual(["2026-10-15", "2026-10-01"]);
    expect(ledger?.entries[1].note).toBe("faktura 058");

    const overview = await partnersOverview(d.store);
    expect(overview.partners.map((p) => [p.name, p.balance.saldo])).toEqual([
      ["Berina", 100050],
      ["Faruk", -10025],
    ]);
  });

  it("rejects a zero or malformed amount and an unknown partner", async () => {
    const d = deps();
    const berina = await partner(d, "Berina");
    const zero = await saveEntry(d, berina.id, { date: "2026-10-01", kind: "uplata", amount: "0" });
    expect(!zero.ok && zero.error.code === "validation" && zero.error.fieldErrors.amount).toBe("Iznos mora biti veći od nule.");
    const bad = await saveEntry(d, berina.id, { date: "2026-10-01", kind: "uplata", amount: "1.000,00" });
    expect(!bad.ok && bad.error.code).toBe("validation");
    const missing = await saveEntry(d, "nope", { date: "2026-10-01", kind: "uplata", amount: "10" });
    expect(!missing.ok && missing.error.code).toBe("not_found");
  });

  it("edits an entry in place, keeping when it was added", async () => {
    const d = deps();
    const berina = await partner(d, "Berina");
    const first = await saveEntry(d, berina.id, { date: "2026-10-01", kind: "uplata", amount: "10" });
    if (!first.ok) throw new Error();
    const edited = await saveEntry(
      { ...d, now: () => new Date("2027-01-01T00:00:00Z") },
      berina.id,
      { date: "2026-10-02", kind: "isplata", amount: "20" },
      first.value.id,
    );
    expect(edited.ok && edited.value).toMatchObject({ id: first.value.id, kind: "isplata", amountMinor: 2000, createdAt: "2026-11-05T10:00:00.000Z" });
    expect(await d.store.listEntries(berina.id)).toHaveLength(1);
  });

  it("deleting a partner removes their entries", async () => {
    const d = deps();
    const berina = await partner(d, "Berina");
    await saveEntry(d, berina.id, { date: "2026-10-01", kind: "uplata", amount: "10" });
    await d.store.deletePartner(berina.id);
    expect(await d.store.listEntries()).toEqual([]);
    expect(await partnerLedger(d.store, berina.id)).toBeUndefined();
  });
});

describe("poravnanje", () => {
  it("settles the whole saldo to zero, either way, and refuses when there is nothing to settle", async () => {
    const d = deps();
    const faruk = await partner(d, "Faruk");
    await saveEntry(d, faruk.id, { date: "2026-10-01", kind: "uplata", amount: "100" });
    await saveEntry(d, faruk.id, { date: "2026-10-02", kind: "isplata", amount: "350,50" });

    const noReason = await settleSaldo(d, faruk.id, { date: "2026-11-05", note: " " });
    expect(!noReason.ok && noReason.error).toMatchObject({ fieldErrors: { note: expect.any(String) } });

    const settled = await settleSaldo(d, faruk.id, { date: "2026-11-05", note: "Otac oprostio dug" });
    expect(settled.ok && settled.value).toMatchObject({ kind: "poravnanje", amountMinor: 25050, note: "Otac oprostio dug" });
    expect((await partnerLedger(d.store, faruk.id))?.balance).toMatchObject({ uplate: 10000, isplate: 35050, poravnanja: 25050, saldo: 0 });

    const again = await settleSaldo(d, faruk.id, { date: "2026-11-05", note: "još jednom" });
    expect(again.ok).toBe(false);
    expect(!again.ok && again.error.message).toMatch(/već izmiren/);

    // When the firm owes the partner, settling lowers the saldo.
    const berina = await partner(d, "Berina");
    await saveEntry(d, berina.id, { date: "2026-10-01", kind: "uplata", amount: "80" });
    const down = await settleSaldo(d, berina.id, { date: "2026-11-05", note: "Odrekla se" });
    expect(down.ok && down.value.amountMinor).toBe(-8000);
  });

  it("takes a custom amount with a direction and a required reason", async () => {
    const d = deps();
    const faruk = await partner(d, "Faruk");
    const missing = await saveEntry(d, faruk.id, { date: "2026-11-05", kind: "poravnanje", amount: "50" });
    expect(!missing.ok && missing.error).toMatchObject({ fieldErrors: { direction: expect.any(String), note: expect.any(String) } });

    const minus = await saveEntry(d, faruk.id, { date: "2026-11-05", kind: "poravnanje", amount: "50", direction: "minus", note: "dio" });
    expect(minus.ok && minus.value.amountMinor).toBe(-5000);
    const plus = await saveEntry(d, faruk.id, { date: "2026-11-05", kind: "poravnanje", amount: "20", direction: "plus", note: "dio" });
    expect(plus.ok && plus.value.amountMinor).toBe(2000);
    expect((await partnerLedger(d.store, faruk.id))?.balance).toMatchObject({ poravnanja: -3000, saldo: -3000 });

    // Uplata and isplata ignore a direction and stay positive.
    const uplata = await saveEntry(d, faruk.id, { date: "2026-11-05", kind: "isplata", amount: "10", direction: "minus" });
    expect(uplata.ok && uplata.value.amountMinor).toBe(1000);
  });
});

function invoice(over: Partial<Invoice>): Invoice {
  return {
    id: "inv-1",
    seq: 60,
    number: "060-11/26",
    date: "2026-11-10",
    client: { name: "Klijent d.o.o.", address: "Sarajevo" },
    kind: "domaca",
    currency: "BAM",
    items: [],
    paymentTermDays: 15,
    totals: { netMinor: 100_000, vatMinor: 17_000, grossMinor: 117_000, whtMinor: 0, payableMinor: 117_000, bamMinor: 117_000 },
    amountBamMinor: 117_000,
    state: "Izdata",
    paymentStatus: "Nije plaćena",
    imported: false,
    reviewed: false,
    createdAt: "2026-11-10T09:00:00Z",
    ...over,
  };
}

describe("invoices assigned to a partner", () => {
  it("count as an uplata of the invoice's BAM amount on the partner's card, and leave it when taken off or stornirana", async () => {
    const d = deps();
    const berina = await partner(d, "Berina");
    const other = await partner(d, "Amar");
    await d.store.appendInvoice(invoice({}));
    await d.store.appendInvoice(invoice({ id: "inv-2", seq: 61, number: "061-11/26", amountBamMinor: 50_000 }));
    await saveEntry(d, berina.id, { date: "2026-11-01", kind: "isplata", amount: "200" });

    expect((await setInvoicePartner(d, "inv-1", berina.id)).ok).toBe(true);
    const ledger = await partnerLedger(d.store, berina.id);
    const fromInvoice = ledger?.entries.find((e) => e.invoice);
    expect(fromInvoice).toMatchObject({ kind: "uplata", amountMinor: 117_000, date: "2026-11-10", invoice: { id: "inv-1", number: "060-11/26" } });
    expect(fromInvoice?.note).toBe("Faktura 060-11/26 · Klijent d.o.o.");
    expect(ledger?.balance).toMatchObject({ uplate: 117_000, isplate: 20_000, saldo: 97_000 });

    const overview = await partnersOverview(d.store);
    expect(overview.partners.find((p) => p.id === berina.id)?.balance.saldo).toBe(97_000);
    expect(overview.partners.find((p) => p.id === other.id)?.balance.saldo).toBe(0);

    await stornoInvoice(d, "inv-1");
    expect((await partnerLedger(d.store, berina.id))?.balance.uplate).toBe(0);

    await setInvoicePartner(d, "inv-2", berina.id);
    await setInvoicePartner(d, "inv-2", undefined);
    expect((await partnerLedger(d.store, berina.id))?.balance.uplate).toBe(0);
  });

  it("refuses a partner that does not exist", async () => {
    const d = deps();
    await d.store.appendInvoice(invoice({}));
    const r = await setInvoicePartner(d, "inv-1", "nema");
    expect(!r.ok && r.error.code).toBe("not_found");
  });
});
