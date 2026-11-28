import { beforeEach, describe, expect, it } from "vitest";
import { contractStatus, ugovoraLabel } from "@/domain/contracts";
import { contractsOverview, deletePerson, saveContract, savePerson, todayOf } from "@/services/contracts";
import { createMemoryStore, resetMemoryStore } from "@/store/memory";

let ids = 0;
const deps = () => ({ store: createMemoryStore(), newId: () => `id-${++ids}`, now: () => new Date("2026-11-24T10:00:00Z") });

beforeEach(() => {
  resetMemoryStore();
  ids = 0;
});

async function person(d: ReturnType<typeof deps>, name: string) {
  const r = await savePerson(d, { name });
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

const pdf = (size = 10) => ({ name: "ugovor.pdf", type: "application/pdf", bytes: new Uint8Array(size).fill(1) });

describe("contract status", () => {
  it("is aktivan from the start through the last day, then istekao; počinje before the start", () => {
    const c = { startDate: "2026-01-01", endDate: "2026-06-30" };
    expect(contractStatus(c, "2025-12-31")).toBe("buduci");
    expect(contractStatus(c, "2026-01-01")).toBe("aktivan");
    expect(contractStatus(c, "2026-06-30")).toBe("aktivan");
    expect(contractStatus(c, "2026-07-01")).toBe("istekao");
    expect(contractStatus({ startDate: "2020-01-01" }, "2030-01-01")).toBe("aktivan");
  });

  it("takes today in Sarajevo, not UTC", () => {
    expect(todayOf(new Date("2026-11-24T23:30:00Z"))).toBe("2026-11-25");
  });

  it("declines the count", () => {
    expect([1, 2, 5, 11, 21].map(ugovoraLabel)).toEqual(["1 ugovor", "2 ugovora", "5 ugovora", "11 ugovora", "21 ugovor"]);
  });
});

describe("savePerson", () => {
  it("adds a person with optional fields dropped when blank, and rejects duplicates and bad e-mail", async () => {
    const d = deps();
    const r = await savePerson(d, { name: " Amra ", role: "", email: " amra@example.com ", phone: "" });
    expect(r.ok && r.value).toEqual({ id: "id-1", name: "Amra", email: "amra@example.com" });
    const dup = await savePerson(d, { name: "amra" });
    expect(!dup.ok && dup.error.code === "validation" && dup.error.fieldErrors.name).toBe("amra je već na spisku.");
    const bad = await savePerson(d, { name: "Edin", email: "nije-mail" });
    expect(!bad.ok && bad.error.code === "validation" && bad.error.fieldErrors.email).toBeTruthy();
  });
});

describe("saveContract", () => {
  it("assigns a contract to a person with its file, and lists it under them", async () => {
    const d = deps();
    const amra = await person(d, "Amra");
    await person(d, "Edin");
    const r = await saveContract(d, { title: "Ugovor o djelu", personId: amra.id, kind: "Ugovor o djelu", startDate: "2026-01-01", endDate: "" }, { file: pdf(3) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ title: "Ugovor o djelu", personId: amra.id, file: { name: "ugovor.pdf", size: 3 } });
    expect(r.value.endDate).toBeUndefined();
    expect([...(await d.store.getContractFile(r.value.id))]).toEqual([1, 1, 1]);

    const overview = await contractsOverview(d);
    expect(overview.contracts).toHaveLength(1);
    expect(overview.contracts[0]).toMatchObject({ person: { name: "Amra" }, status: "aktivan" });
    expect(overview.people.map((p) => [p.name, p.contracts, p.active])).toEqual([
      ["Amra", 1, 1],
      ["Edin", 0, 0],
    ]);
  });

  it("validates the fields, the end date and the file", async () => {
    const d = deps();
    const amra = await person(d, "Amra");
    const r = await saveContract(
      d,
      { title: " ", personId: "", startDate: "2026-05-01", endDate: "2026-04-01" },
      { file: { name: "x.exe", type: "application/x-msdownload", bytes: new Uint8Array(1) } },
    );
    expect(!r.ok && r.error.code === "validation" && Object.keys(r.error.fieldErrors).sort()).toEqual(["endDate", "file", "personId", "title"]);
    const order = await saveContract(d, { title: "A", personId: amra.id, startDate: "2026-05-01", endDate: "2026-04-01" });
    expect(!order.ok && order.error.code === "validation" && order.error.fieldErrors.endDate).toBe("Kraj ne može biti prije početka.");
    const gone = await saveContract(d, { title: "A", personId: "nema", startDate: "2026-05-01" });
    expect(!gone.ok && gone.error.code === "validation" && gone.error.fieldErrors.personId).toBeTruthy();
  });

  it("reassigns a contract, keeps the file unless it is replaced or removed", async () => {
    const d = deps();
    const amra = await person(d, "Amra");
    const edin = await person(d, "Edin");
    const first = await saveContract(d, { title: "NDA", personId: amra.id, startDate: "2026-01-01" }, { file: pdf(2) });
    if (!first.ok) throw new Error(first.error.message);
    const moved = await saveContract(d, { title: "NDA", personId: edin.id, startDate: "2026-01-01" }, { id: first.value.id });
    expect(moved.ok && moved.value).toMatchObject({ personId: edin.id, createdAt: first.value.createdAt, file: { size: 2 } });
    const removed = await saveContract(d, { title: "NDA", personId: edin.id, startDate: "2026-01-01" }, { id: first.value.id, removeFile: true });
    expect(removed.ok && removed.value.file).toBeUndefined();
    await expect(d.store.getContractFile(first.value.id)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("deletePerson", () => {
  it("refuses while the person holds contracts", async () => {
    const d = deps();
    const amra = await person(d, "Amra");
    const c = await saveContract(d, { title: "NDA", personId: amra.id, startDate: "2026-01-01" });
    const refused = await deletePerson(d, amra.id);
    expect(!refused.ok && refused.error.code).toBe("conflict");
    if (c.ok) await d.store.deleteContract(c.value.id);
    expect((await deletePerson(d, amra.id)).ok).toBe(true);
    expect(await d.store.listContractPeople()).toEqual([]);
  });
});
