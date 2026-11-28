import { describe, expect, it } from "vitest";
import { DEFAULT_COMPANY_INFO } from "@/domain/companyInfo";
import { checkBrandImage, invoiceCompany, normalizeSetup, setupProgress, stepStatus } from "@/domain/setup";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

describe("setup progress", () => {
  it("is open until every step is done or skipped", () => {
    expect(setupProgress({ steps: {} }, new Set())).toEqual({ finished: 0, total: 4, open: true });
    expect(setupProgress({ steps: { podaci: "done", logo: "skipped" } }, new Set(["pecat"]))).toEqual({ finished: 3, total: 4, open: true });
    expect(setupProgress({ steps: { podaci: "skipped", logo: "skipped", pecat: "skipped", potpis: "skipped" } }, new Set()).open).toBe(false);
  });

  it("counts an uploaded image as done even when the step was skipped", () => {
    expect(stepStatus({ steps: { logo: "skipped" } }, "logo", new Set(["logo"]))).toBe("done");
    expect(stepStatus({ steps: {} }, "podaci", new Set(["logo"]))).toBe("todo");
  });

  it("drops unknown steps and statuses from a stored value", () => {
    expect(normalizeSetup({ steps: { podaci: "done", logo: "maybe", other: "done" } })).toEqual({ steps: { podaci: "done" } });
    expect(normalizeSetup(null)).toEqual({ steps: {} });
  });
});

describe("brand image upload check", () => {
  it("accepts PNG and JPEG by their bytes and refuses the rest", () => {
    expect(checkBrandImage(png)).toEqual({ ok: true, type: "image/png" });
    expect(checkBrandImage(jpg)).toEqual({ ok: true, type: "image/jpeg" });
    expect(checkBrandImage(new TextEncoder().encode("<svg/>"))).toMatchObject({ ok: false });
    expect(checkBrandImage(new Uint8Array())).toMatchObject({ ok: false });
    expect(checkBrandImage(new Uint8Array(2 * 1024 * 1024 + 1).fill(0x89))).toMatchObject({ ok: false, message: "Slika je veća od 2 MB." });
  });
});

describe("invoice company", () => {
  it("prints the saved Info firme values and falls back where they are empty", () => {
    const c = invoiceCompany({ ...DEFAULT_COMPANY_INFO, legalName: "FH Project Lab d.o.o.", director: "Ime Prezime", iban: "  " });
    expect(c.legalName).toBe("FH Project Lab d.o.o.");
    expect(c.responsiblePerson).toBe("Ime Prezime");
    expect(c.iban).toBe("");
    expect(c.shortName).toBe("FH Project Lab");
  });
});
