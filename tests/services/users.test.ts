import { beforeEach, describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/auth/password";
import { homePath, mayOpen, ruleForPath, type User } from "@/domain/users";
import { changeOwnPassword, createUser, removeUser, resetUserPassword, signIn, updateUser } from "@/services/users";
import { guardStore } from "@/store/guard";
import { createMemoryStore, resetMemoryStore } from "@/store/memory";

const APP_PASSWORD = "stara-zajednicka";
let ids = 0;
const deps = () => ({ store: createMemoryStore(), newId: () => `u-${++ids}`, now: () => new Date("2026-11-27T10:00:00Z") });

beforeEach(() => {
  resetMemoryStore();
  ids = 0;
});

async function admin(): Promise<User> {
  const r = await signIn(deps(), { email: "Faruk@Newfin.ba", password: APP_PASSWORD }, APP_PASSWORD);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

async function user(access: User["access"] = ["timesheet"], email = "amra@newfin.ba"): Promise<User> {
  const r = await createUser(deps(), { name: "Amra Hodžić", email, role: "user", access, active: true, password: "tajna-lozinka" });
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

describe("passwords", () => {
  it("hashes with a fresh salt and verifies only the right password", async () => {
    const a = await hashPassword("lozinka-1");
    expect(a).toMatch(/^scrypt\$/);
    expect(a).not.toBe(await hashPassword("lozinka-1"));
    expect(await verifyPassword("lozinka-1", a)).toBe(true);
    expect(await verifyPassword("lozinka-2", a)).toBe(false);
    expect(await verifyPassword("lozinka-1", "garbage")).toBe(false);
  });
});

describe("sign-in", () => {
  it("turns the first sign-in with APP_PASSWORD into the admin, and APP_PASSWORD stops working after that", async () => {
    const a = await admin();
    expect(a).toMatchObject({ email: "faruk@newfin.ba", role: "admin", active: true });
    expect((await signIn(deps(), { email: "faruk@newfin.ba", password: APP_PASSWORD }, APP_PASSWORD)).ok).toBe(true);
    // Someone else cannot become admin with the old shared password.
    expect((await signIn(deps(), { email: "drugi@newfin.ba", password: APP_PASSWORD }, APP_PASSWORD)).ok).toBe(false);
  });

  it("refuses a wrong password, an unknown e-mail and a deactivated user with the same message", async () => {
    const a = await admin();
    const u = await user();
    const wrong = await signIn(deps(), { email: u.email, password: "pogresna-lozinka" }, APP_PASSWORD);
    const unknown = await signIn(deps(), { email: "nema@newfin.ba", password: "tajna-lozinka" }, APP_PASSWORD);
    await updateUser(deps(), a, u.id, { ...u, active: false });
    const inactive = await signIn(deps(), { email: u.email, password: "tajna-lozinka" }, APP_PASSWORD);
    for (const r of [wrong, unknown, inactive]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.message).toBe("Pogrešan e-mail ili lozinka.");
    }
  });

  it("signs in a user by e-mail regardless of case", async () => {
    await admin();
    await user();
    expect((await signIn(deps(), { email: " AMRA@newfin.ba ", password: "tajna-lozinka" }, APP_PASSWORD)).ok).toBe(true);
  });
});

describe("user management", () => {
  it("rejects a duplicate e-mail and a short password", async () => {
    await admin();
    await user();
    const dup = await createUser(deps(), { name: "X", email: "AMRA@newfin.ba", role: "user", access: [], active: true, password: "tajna-lozinka" });
    expect(dup.ok).toBe(false);
    if (!dup.ok && dup.error.code === "validation") expect(dup.error.fieldErrors.email).toMatch(/već postoji/);
    const short = await createUser(deps(), { name: "X", email: "x@newfin.ba", role: "user", access: [], active: true, password: "kratka" });
    expect(short.ok).toBe(false);
    if (!short.ok && short.error.code === "validation") expect(short.error.fieldErrors.password).toBeDefined();
  });

  it("keeps at least one admin: no self-demotion, self-deletion or removing the last admin", async () => {
    const a = await admin();
    expect((await updateUser(deps(), a, a.id, { ...a, role: "user" })).ok).toBe(false);
    expect((await updateUser(deps(), a, a.id, { ...a, active: false })).ok).toBe(false);
    expect((await removeUser(deps(), a, a.id)).ok).toBe(false);
  });

  it("ends a user's sessions on deactivation and on a new password", async () => {
    const a = await admin();
    const u = await user();
    const off = await updateUser(deps(), a, u.id, { ...u, active: false });
    expect(off.ok && off.value.sessionVersion).toBe(u.sessionVersion + 1);
    const reset = await resetUserPassword(deps(), u.id, "nova-lozinka-1");
    expect(reset.ok && reset.value.sessionVersion).toBe(u.sessionVersion + 2);
  });

  it("lets a user change their own password only with the current one", async () => {
    await admin();
    const u = await user();
    const bad = await changeOwnPassword(deps(), u, { current: "pogresna", next: "nova-lozinka-1" });
    expect(bad.ok).toBe(false);
    const good = await changeOwnPassword(deps(), u, { current: "tajna-lozinka", next: "nova-lozinka-1" });
    expect(good.ok).toBe(true);
    expect((await signIn(deps(), { email: u.email, password: "nova-lozinka-1" }, APP_PASSWORD)).ok).toBe(true);
  });
});

describe("what a user may open", () => {
  const timesheetOnly = { role: "user" as const, access: ["timesheet" as const] };

  it("maps pages and file routes to their section; unknown paths are admin-only", () => {
    expect(ruleForPath("/")).toBe("fakture");
    expect(ruleForPath("/fakture/abc/uredi")).toBe("fakture");
    expect(ruleForPath("/api/pdf/abc")).toBe("fakture");
    expect(ruleForPath("/timesheet")).toBe("timesheet");
    expect(ruleForPath("/api/timesheet/2026-11/fajl")).toBe("timesheet");
    expect(ruleForPath("/api/pecati/pecat")).toBe("potpisivanje");
    expect(ruleForPath("/profil")).toBe("any");
    expect(ruleForPath("/korisnici")).toBe("admin");
    expect(ruleForPath("/nesto-novo")).toBe("admin");
    // A prefix of a section is not the section.
    expect(ruleForPath("/timesheetx")).toBe("admin");
  });

  it("lets a timesheet-only user open the timesheet and the profile, nothing else", () => {
    expect(mayOpen(timesheetOnly, "timesheet")).toBe(true);
    expect(mayOpen(timesheetOnly, "any")).toBe(true);
    expect(mayOpen(timesheetOnly, "fakture")).toBe(false);
    expect(mayOpen(timesheetOnly, "admin")).toBe(false);
    expect(homePath(timesheetOnly)).toBe("/timesheet");
    expect(homePath({ role: "user", access: [] })).toBe("/profil");
  });

  it("guards the store: a timesheet-only user cannot read invoices, contracts or users", async () => {
    await admin();
    const u = await user();
    const store = guardStore(createMemoryStore(), u);
    await expect(store.listTimeEntries(u.id)).resolves.toEqual([]);
    await expect(store.getSettings()).resolves.toBeDefined();
    await expect(store.listInvoices()).rejects.toMatchObject({ name: "ForbiddenError", home: "/timesheet" });
    await expect(store.listContracts()).rejects.toMatchObject({ name: "ForbiddenError" });
    await expect(store.listUsers()).rejects.toMatchObject({ name: "ForbiddenError" });
  });

  it("keeps the Korisnici log from a non-admin who may open Postavke", async () => {
    await admin();
    const u = await user(["postavke"], "post@newfin.ba");
    const store = guardStore(createMemoryStore(), u);
    await expect(store.listActivity("fakture", { limit: 5 })).resolves.toEqual([]);
    await expect(store.listActivity("korisnici", { limit: 5 })).rejects.toMatchObject({ name: "ForbiddenError" });
  });

  it("gives the admin the store unchanged", async () => {
    const a = await admin();
    const raw = createMemoryStore();
    expect(guardStore(raw, a)).toBe(raw);
  });
});
