/**
 * Dokumenti: one folder per person (the people on the Ugovori list). A folder
 * holds the files added to it by hand (lična karta, diplome, dokumentacija…)
 * and gathers what other sections already keep about the person: their
 * contracts, their sihterice (through the user account linked to them) and
 * the invoices assigned to them (through the Obračun partner linked to them).
 */
import type { ContractFile, ContractPerson } from "./contracts";

export interface PersonDocument {
  id: string;
  personId: string;
  title: string;
  /** Free text with suggestions, e.g. "Lični dokumenti". */
  category?: string;
  /** `YYYY-MM-DD`: the document's own date (issued, signed), when it has one. */
  date?: string;
  note?: string;
  file: ContractFile;
  createdAt: string;
}

export const DOCUMENT_CATEGORIES = ["Dokumentacija", "Lični dokumenti", "Diplome i certifikati", "Fakture", "Sihterice", "Ugovori", "Ostalo"];

/** Newest first: by the document's date, else when it was added; then by title. */
export function sortDocuments(documents: PersonDocument[]): PersonDocument[] {
  const key = (d: PersonDocument) => d.date ?? d.createdAt.slice(0, 10);
  return [...documents].sort((a, b) => key(b).localeCompare(key(a)) || a.title.localeCompare(b.title, "bs"));
}

export const documentFileUrl = (documentId: string): string => `/api/dokumenti/${encodeURIComponent(documentId)}/fajl`;

export const personFolderHref = (personId: string): string => `/dokumenti/${encodeURIComponent(personId)}`;

/** "1 dokument", "3 dokumenta", "5 dokumenata", "21 dokument". */
export function dokumenataLabel(n: number): string {
  const ten = n % 10;
  const hundred = n % 100;
  if (ten === 1 && hundred !== 11) return `${n} dokument`;
  if (ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14)) return `${n} dokumenta`;
  return `${n} dokumenata`;
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/đ/g, "dj")
    .replace(/Đ/g, "Dj")
    .trim()
    .toLocaleLowerCase("bs")
    .replace(/\s+/g, " ");

/**
 * The record the person is linked to: the one chosen by hand (`null` when
 * "nije povezano" was chosen), otherwise the only record whose name is the
 * person's full name or first name, ignoring case and diacritics.
 */
export function linkedRecord<T extends { id: string; name: string }>(
  person: Pick<ContractPerson, "name">,
  chosen: string | null | undefined,
  records: T[],
): T | undefined {
  if (chosen === null) return undefined;
  if (chosen !== undefined) return records.find((r) => r.id === chosen);
  const full = fold(person.name);
  const first = full.split(" ")[0];
  const exact = records.filter((r) => fold(r.name) === full);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return undefined;
  const byFirst = records.filter((r) => fold(r.name) === first);
  return byFirst.length === 1 ? byFirst[0] : undefined;
}
