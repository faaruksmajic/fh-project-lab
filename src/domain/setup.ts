/**
 * Podešavanje firme: the one-time checklist shown in the sidebar until every
 * step is either done or skipped. The company details go into Info firme
 * (which invoices print from); the three images are kept in the database and
 * replace the placeholder logo, stamp and signature.
 */
import { company, type InvoiceCompany } from "@/config/company";
import type { CompanyInfo, CompanyInfoKey } from "./companyInfo";

export const BRAND_IMAGE_KEYS = ["logo", "pecat", "potpis"] as const;
export type BrandImageKey = (typeof BRAND_IMAGE_KEYS)[number];

export function isBrandImageKey(value: unknown): value is BrandImageKey {
  return typeof value === "string" && (BRAND_IMAGE_KEYS as readonly string[]).includes(value);
}

export interface BrandImage {
  bytes: Uint8Array;
  contentType: BrandImageType;
  updatedAt: string;
}

export const BRAND_IMAGE_TYPES = ["image/png", "image/jpeg"] as const;
export type BrandImageType = (typeof BRAND_IMAGE_TYPES)[number];

/** Large enough for a scanned stamp, small enough for one database row and a server action body. */
export const MAX_BRAND_IMAGE_BYTES = 2 * 1024 * 1024;

export type SetupStepKey = "podaci" | BrandImageKey;

export const SETUP_STEPS: readonly { key: SetupStepKey; title: string; description: string }[] = [
  { key: "podaci", title: "Podaci firme", description: "Naziv, adresa, ID broj, kontakt i banka. Ovo se štampa na svakoj fakturi." },
  { key: "logo", title: "Logo", description: "Ide u lijevi meni i u zaglavlje fakture." },
  { key: "pecat", title: "Pečat", description: "Za potpisivanje dokumenata. PNG s prozirnom pozadinom." },
  { key: "potpis", title: "Potpis", description: "Potpis direktora, za potpisivanje dokumenata. PNG s prozirnom pozadinom." },
];

/** Company fields asked for in the first step: what an invoice prints. */
export const SETUP_FIELDS: readonly { key: CompanyInfoKey; label: string; placeholder?: string; wide?: boolean; multiline?: boolean }[] = [
  { key: "legalName", label: "Puni naziv", placeholder: "FH Project Lab d.o.o.", wide: true },
  { key: "shortName", label: "Skraćeni naziv", placeholder: "FH Project Lab" },
  { key: "director", label: "Direktor / odgovorna osoba" },
  { key: "address", label: "Adresa (sjedište)", placeholder: "Ulica i broj, grad\nDržava", wide: true, multiline: true },
  { key: "idNumber", label: "ID broj (JIB)" },
  { key: "vatNumber", label: "PDV broj", placeholder: "Prazno ako niste u PDV sistemu" },
  { key: "phone", label: "Telefon" },
  { key: "email", label: "E-mail" },
  { key: "bankName", label: "Banka", placeholder: "npr. Raiffeisen Bank d.d. BiH" },
  { key: "bankAccount", label: "Žiro račun" },
  { key: "iban", label: "IBAN" },
  { key: "swift", label: "SWIFT / BIC" },
  { key: "bankAddress", label: "Adresa banke", placeholder: "Ulica i broj" },
  { key: "bankCity", label: "Grad i država banke", placeholder: "Sarajevo, Bosnia and Herzegovina" },
  { key: "bankAccountHolder", label: "Vlasnik računa (velikim slovima)", placeholder: "FH PROJECT LAB DOO" },
];

/** Required to call the first step done; the rest may stay empty. */
export const REQUIRED_SETUP_FIELDS: readonly CompanyInfoKey[] = ["legalName", "address", "idNumber", "bankAccount"];

export type StepStatus = "done" | "skipped" | "todo";

export interface SetupState {
  /** Steps marked done or skipped; a missing step is still to do. */
  steps: Partial<Record<SetupStepKey, "done" | "skipped">>;
}

export function normalizeSetup(value: unknown): SetupState {
  const stored = typeof value === "object" && value !== null ? (value as { steps?: unknown }).steps : undefined;
  const steps: SetupState["steps"] = {};
  if (typeof stored === "object" && stored !== null) {
    for (const { key } of SETUP_STEPS) {
      const v = (stored as Record<string, unknown>)[key];
      if (v === "done" || v === "skipped") steps[key] = v;
    }
  }
  return { steps };
}

/** An uploaded image counts as done even if the step was skipped before. */
export function stepStatus(state: SetupState, key: SetupStepKey, uploaded: ReadonlySet<BrandImageKey>): StepStatus {
  if (key !== "podaci" && uploaded.has(key)) return "done";
  return state.steps[key] ?? "todo";
}

export interface SetupProgress {
  /** Steps done or skipped. */
  finished: number;
  total: number;
  /** True while any step is still to do: the sidebar shows the checklist. */
  open: boolean;
}

export function setupProgress(state: SetupState, uploaded: ReadonlySet<BrandImageKey>): SetupProgress {
  const finished = SETUP_STEPS.filter((s) => stepStatus(state, s.key, uploaded) !== "todo").length;
  return { finished, total: SETUP_STEPS.length, open: finished < SETUP_STEPS.length };
}

/** Sniffs the bytes rather than trusting the browser's type; undefined when it is neither PNG nor JPEG. */
export function sniffImageType(bytes: Uint8Array): BrandImageType | undefined {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((b, i) => bytes[i] === b)) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  return undefined;
}

/** Checks an upload; the message is shown under the file input. */
export function checkBrandImage(bytes: Uint8Array): { ok: true; type: BrandImageType } | { ok: false; message: string } {
  if (bytes.length === 0) return { ok: false, message: "Izaberi sliku." };
  if (bytes.length > MAX_BRAND_IMAGE_BYTES) return { ok: false, message: "Slika je veća od 2 MB." };
  const type = sniffImageType(bytes);
  if (!type) return { ok: false, message: "Samo PNG ili JPG slike." };
  return { ok: true, type };
}

/** What an invoice prints: the saved Info firme values, falling back to `config/company`. */
export function invoiceCompany(info: CompanyInfo): InvoiceCompany {
  const pick = (v: string, fallback: string) => v.trim() || fallback;
  return {
    legalName: pick(info.legalName, company.legalName),
    shortName: pick(info.shortName, company.shortName),
    bankAccountHolder: pick(info.bankAccountHolder, company.bankAccountHolder),
    address: pick(info.address, company.address),
    phone: pick(info.phone, company.phone),
    email: pick(info.email, company.email),
    idNumber: pick(info.idNumber, company.idNumber),
    bankAccount: pick(info.bankAccount, company.bankAccount),
    bankName: pick(info.bankName, company.bankName),
    bankAddress: pick(info.bankAddress, company.bankAddress),
    bankCity: pick(info.bankCity, company.bankCity),
    swift: pick(info.swift, company.swift),
    iban: pick(info.iban, company.iban),
    responsiblePerson: pick(info.director, company.responsiblePerson),
    complaintDays: company.complaintDays,
  };
}
