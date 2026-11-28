import { beforeEach, describe, expect, it } from "vitest";
import { dokumenataLabel, linkedRecord } from "@/domain/documents";
import { savePerson } from "@/services/contracts";
import { documentFolders, personFolder, saveDocument, savePersonLinks } from "@/services/documents";
import { createMemoryStore, resetMemoryStore } from "@/store/memory";
import type { User } from "@/domain/users";

let ids = 0;
const store = createMemoryStore();
const deps = { store, newId: () => `id-${++ids}`, now: () => new Date("2026-11-28T10:00:00Z") };

const user = (id: string, name: string, role: User["role"] = "user", access: User["access"] = ["dokumenti", "timesheet"]): User => ({
  id,
  name,
  email: `${id}@x.ba`,
  role,
  access,
  passwordHash: "",
  sessionVersion: 1,
  active: true,
  createdAt: "2026-01-01T00:00:00.000Z",
});

const pdf = { name: "C:\\fakepath\\lk.pdf", type: "application/pdf", bytes: new Uint8Array([1, 2, 3]) };

beforeEach(() => {
  resetMemoryStore();
  ids = 0;
});

describe("linking a person by name", () => {
  const records = [
    { id: "u1", name: "Berina Smajic" },
    { id: "u2", name: "Faruk" },
  ];
  it("matches the full name ignoring case and diacritics, else the unique first name", () => {
    expect(linkedRecord({ name: "berina smajić" }, undefined, records)?.id).toBe("u1");
    expect(linkedRecord({ name: "Faruk Smajić" }, undefined, records)?.id).toBe("u2");
    expect(linkedRecord({ name: "Sejo" }, undefined, records)).toBeUndefined();
  });
  it("follows a hand-made choice, including none", () => {
    expect(linkedRecord({ name: "Berina Smajic" }, null, records)).toBeUndefined();
    expect(linkedRecord({ name: "Berina Smajic" }, "u2", records)?.id).toBe("u2");
  });
  it("declines the count", () => {
    expect([1, 2, 5, 11, 12, 21, 22].map(dokumenataLabel)).toEqual(["1 dokument", "2 dokumenta", "5 dokumenata", "11 dokumenata", "12 dokumenata", "21 dokument", "22 dokumenta"]);
  });
});

describe("documents", () => {
  it("needs a file for a new document and keeps the old one on edit", async () => {
    const person = await savePerson(deps, { name: "Berina Smajic" });
    if (!person.ok) throw new Error();
    const missing = await saveDocument(deps, { personId: person.value.id, title: "Lična karta" });
    expect(missing.ok).toBe(false);

    const saved = await saveDocument(deps, { personId: person.value.id, title: "Lična karta", category: "Lični dokumenti" }, { file: pdf });
    if (!saved.ok) throw new Error(JSON.stringify(saved.error));
    expect(saved.value.file).toEqual({ name: "lk.pdf", type: "application/pdf", size: 3 });

    const edited = await saveDocument(deps, { personId: person.value.id, title: "LK" }, { id: saved.value.id });
    if (!edited.ok) throw new Error();
    expect(edited.value).toMatchObject({ title: "LK", file: { name: "lk.pdf" } });
    expect(edited.value.category).toBeUndefined();
    expect([...(await store.getPersonDocumentFile(saved.value.id))]).toEqual([1, 2, 3]);
  });

  it("refuses files of other types", async () => {
    const person = await savePerson(deps, { name: "B" });
    if (!person.ok) throw new Error();
    const r = await saveDocument(deps, { personId: person.value.id, title: "x" }, { file: { ...pdf, type: "application/zip" } });
    expect(!r.ok && r.error.code === "validation" && r.error.fieldErrors.file).toBeTruthy();
  });
});

describe("a person's folder", () => {
  it("gathers sihterice through the user matched by name, and only for the admin or that user", async () => {
    const berina = user("u-berina", "Berina Smajic");
    const other = user("u-other", "Neko Drugi");
    await store.saveUser(berina);
    await store.saveUser(other);
    await store.saveTimeEntry({ id: "t1", userId: berina.id, date: "2026-10-03", hours: 4, activity: "", source: "web", createdAt: "x", updatedAt: "x" });
    await store.saveTimeEntry({ id: "t2", userId: berina.id, date: "2026-11-03", hours: 2.5, activity: "", source: "web", createdAt: "x", updatedAt: "x" });
    const person = await savePerson(deps, { name: "Berina Smajić" });
    if (!person.ok) throw new Error();

    const admin = user("admin", "Admin", "admin", []);
    const asAdmin = await personFolder({ store, rawStore: store, now: deps.now }, { user: admin }, person.value.id);
    expect(asAdmin?.timesheet?.months.map((m) => [m.month, m.hours])).toEqual([
      ["2026-11", 2.5],
      ["2026-10", 4],
    ]);
    expect(asAdmin?.timesheet?.total.hours).toBe(6.5);
    expect(asAdmin?.linkOptions?.userId).toBe(berina.id);

    expect((await personFolder({ store, rawStore: store }, { user: berina }, person.value.id))?.timesheet?.user.id).toBe(berina.id);
    expect((await personFolder({ store, rawStore: store }, { user: other }, person.value.id))?.timesheet).toBeUndefined();
    // No Ugovori access: contracts are left out.
    expect((await personFolder({ store, rawStore: store }, { user: other }, person.value.id))?.contracts).toBeUndefined();
  });

  it("lets the admin unlink, and keeps links when the person is edited in Ugovori", async () => {
    await store.saveUser(user("u1", "Berina Smajic"));
    const person = await savePerson(deps, { name: "Berina Smajic" });
    if (!person.ok) throw new Error();
    const admin = { user: user("admin", "Admin", "admin", []) };
    const denied = await savePersonLinks({ store, rawStore: store }, { user: user("u1", "Berina Smajic") }, person.value.id, { userId: "", partnerId: "auto" });
    expect(denied.ok).toBe(false);

    const r = await savePersonLinks({ store, rawStore: store }, admin, person.value.id, { userId: "", partnerId: "auto" });
    if (!r.ok) throw new Error();
    expect(r.value.userId).toBeNull();
    expect("partnerId" in r.value).toBe(false);

    await savePerson(deps, { name: "Berina Smajic", role: "Saradnica" }, person.value.id);
    const folder = await personFolder({ store, rawStore: store }, admin, person.value.id);
    expect(folder?.person).toMatchObject({ role: "Saradnica", userId: null });
    expect(folder?.timesheet).toBeUndefined();
  });

  it("counts documents per folder", async () => {
    const a = await savePerson(deps, { name: "A" });
    if (!a.ok) throw new Error();
    await saveDocument(deps, { personId: a.value.id, title: "x", date: "2026-05-01" }, { file: pdf });
    const folders = await documentFolders(store, { user: user("v", "V") });
    expect(folders).toEqual([expect.objectContaining({ name: "A", documents: 1, lastDate: "2026-05-01" })]);
    expect(folders[0].contracts).toBeUndefined();
  });
});
