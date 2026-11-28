import { describe, expect, it } from "vitest";
import {
  canEdit,
  canSend,
  canSetBf,
  canSetPayment,
  canStorno,
  validateEditDate,
} from "@/domain/lifecycle";

describe("lifecycle guards", () => {
  it("allows editing only an Izdata invoice", () => {
    expect(canEdit("Izdata").ok).toBe(true);
    const r = canEdit("Poslana");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("not_editable");
    expect(canEdit("Stornirana").ok).toBe(false);
  });

  it("allows storno from Izdata and Poslana", () => {
    expect(canStorno("Izdata").ok).toBe(true);
    expect(canStorno("Poslana").ok).toBe(true);
  });

  it("allows sending only from Izdata", () => {
    expect(canSend("Izdata").ok).toBe(true);
    expect(canSend("Poslana").ok).toBe(false);
  });

  it("rejects every transition from Stornirana", () => {
    for (const r of [canEdit("Stornirana"), canSend("Stornirana"), canStorno("Stornirana")]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("stornirana");
    }
  });

  it("BF can be set in every state, including Stornirana and Poslana", () => {
    expect(canSetBf("Izdata").ok).toBe(true);
    expect(canSetBf("Poslana").ok).toBe(true);
    expect(canSetBf("Stornirana").ok).toBe(true);
  });

  it("payment status can be set on Izdata and Poslana but not Stornirana", () => {
    expect(canSetPayment("Izdata").ok).toBe(true);
    expect(canSetPayment("Poslana").ok).toBe(true);
    const r = canSetPayment("Stornirana");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("stornirana");
  });
});

describe("validateEditDate", () => {
  it("allows a date change within the same month and year", () => {
    expect(validateEditDate("2026-11-05", "2026-11-20").ok).toBe(true);
  });

  it.each(["2026-12-01", "2027-11-05"])("rejects %s with a storno-and-recreate error", (d) => {
    const r = validateEditDate("2026-11-05", d);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe("date_month_changed");
      expect(r.error.message).toMatch(/storn/i);
    }
  });
});
