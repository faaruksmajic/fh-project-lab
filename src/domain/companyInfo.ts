/**
 * Info firme: the company's internal reference data (registration, tax
 * numbers, bank), edited on the Info firme page and kept for looking up or
 * printing. Invoices do not read it; they print from `config/company.ts`.
 * Every value is free text, and missing keys fall back to the defaults, so
 * adding a field never needs a migration.
 */
import { company } from "@/config/company";

export interface CompanyInfoField {
  key: string;
  label: string;
  /** Long text: a textarea in the form, wrapped lines in the view. */
  multiline?: boolean;
  placeholder?: string;
}

export const COMPANY_INFO_GROUPS = [
  {
    title: "Osnovni podaci",
    fields: [
      { key: "legalName", label: "Puni naziv" },
      { key: "shortName", label: "Skraćeni naziv" },
      { key: "legalForm", label: "Pravni oblik" },
      { key: "address", label: "Sjedište", multiline: true, placeholder: "Ulica i broj, grad\nDržava" },
      { key: "director", label: "Direktor / odgovorna osoba" },
      { key: "owners", label: "Osnivači / vlasnici", multiline: true, placeholder: "Ime, udio" },
    ],
  },
  {
    title: "Registracija i porezi",
    fields: [
      { key: "idNumber", label: "ID broj (JIB)" },
      { key: "vatNumber", label: "PDV broj" },
      { key: "vatStatus", label: "PDV status" },
      { key: "taxOffice", label: "Poreska ispostava" },
      { key: "court", label: "Registarski sud" },
      { key: "registrationNumber", label: "Broj upisa (MBS)" },
      { key: "registrationDate", label: "Datum registracije", placeholder: "dd.mm.gggg." },
      { key: "activityCode", label: "Šifra djelatnosti" },
      { key: "activityName", label: "Djelatnost" },
      { key: "capital", label: "Osnovni kapital" },
    ],
  },
  {
    title: "Kontakt",
    fields: [
      { key: "phone", label: "Telefon" },
      { key: "email", label: "E-mail" },
      { key: "website", label: "Web stranica" },
    ],
  },
  {
    title: "Banka",
    fields: [
      { key: "bankName", label: "Banka" },
      { key: "bankAccount", label: "Žiro račun" },
      { key: "iban", label: "IBAN" },
      { key: "swift", label: "SWIFT / BIC" },
      { key: "bankAddress", label: "Adresa banke" },
      { key: "bankCity", label: "Grad i država banke" },
      { key: "bankAccountHolder", label: "Vlasnik računa" },
    ],
  },
  {
    title: "Napomena",
    fields: [{ key: "note", label: "Napomena", multiline: true }],
  },
] as const satisfies readonly { title: string; fields: readonly CompanyInfoField[] }[];

export type CompanyInfoKey = (typeof COMPANY_INFO_GROUPS)[number]["fields"][number]["key"];
export type CompanyInfo = Record<CompanyInfoKey, string>;

export const COMPANY_INFO_FIELDS: readonly (CompanyInfoField & { key: CompanyInfoKey })[] = COMPANY_INFO_GROUPS.flatMap(
  (g): readonly (CompanyInfoField & { key: CompanyInfoKey })[] => g.fields,
);

/** What is already known from the invoices; the rest starts empty. */
export const DEFAULT_COMPANY_INFO: CompanyInfo = {
  legalName: company.legalName,
  shortName: company.shortName,
  legalForm: "Društvo s ograničenom odgovornošću (d.o.o.)",
  address: company.address,
  director: company.responsiblePerson,
  owners: "",
  idNumber: company.idNumber,
  vatNumber: "",
  vatStatus: "Nije u sistemu PDV-a",
  taxOffice: "",
  court: "",
  registrationNumber: "",
  registrationDate: "",
  activityCode: "",
  activityName: "",
  capital: "",
  phone: company.phone,
  email: company.email,
  website: "",
  bankName: company.bankName,
  bankAccount: company.bankAccount,
  iban: company.iban,
  swift: company.swift,
  bankAddress: company.bankAddress,
  bankCity: company.bankCity,
  bankAccountHolder: company.bankAccountHolder,
  note: "",
};

/** Fills in defaults, trims values and drops unknown keys from a stored value. */
export function normalizeCompanyInfo(value: unknown): CompanyInfo {
  const stored = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const result = { ...DEFAULT_COMPANY_INFO };
  for (const { key } of COMPANY_INFO_FIELDS) {
    const v = stored[key];
    if (typeof v === "string") result[key] = v.trim();
  }
  return result;
}
