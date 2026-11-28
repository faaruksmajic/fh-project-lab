/**
 * Obračun sa partnerima: the partners who share in the firm's invoice income. For each
 * partner the user records by hand the amounts credited to them ("uplata") and
 * the amounts paid out to them ("isplata"); the saldo is what the firm still
 * owes them. A "poravnanje" is a hand-made settlement that moves the saldo
 * without any money changing hands, e.g. a debt that was forgiven.
 */

import type { Invoice } from "./types";

export interface Partner {
  id: string;
  name: string;
}

export type EntryKind = "uplata" | "isplata" | "poravnanje";

export const ENTRY_KIND_LABEL: Record<EntryKind, string> = { uplata: "Uplata", isplata: "Isplata", poravnanje: "Poravnanje" };

export interface PartnerEntry {
  id: string;
  partnerId: string;
  /** `YYYY-MM-DD` */
  date: string;
  kind: EntryKind;
  /**
   * Uplata and isplata: always positive, the kind says which way it counts.
   * Poravnanje: signed; positive is in the partner's favour (raises the saldo).
   */
  amountMinor: number;
  note?: string;
  createdAt: string;
  /**
   * Set on the uplata that stands for an invoice assigned to the partner. Such
   * an entry is not stored: it follows the invoice and is changed there.
   */
  invoice?: { id: string; number: string };
}

/**
 * The invoices assigned to partners, as the uplate they stand for: the BAM
 * amount of the invoice, on its date. Stornirana invoices drop out.
 */
export function invoiceEntries(invoices: Invoice[], partnerId?: string): PartnerEntry[] {
  return invoices
    .filter((i) => i.partnerId && (!partnerId || i.partnerId === partnerId) && i.state !== "Stornirana" && i.amountBamMinor > 0)
    .map((i) => ({
      id: `faktura-${i.id}`,
      partnerId: i.partnerId!,
      date: i.date,
      kind: "uplata" as const,
      amountMinor: i.amountBamMinor,
      note: `Faktura ${i.number} · ${i.client.name}`,
      createdAt: i.createdAt,
      invoice: { id: i.id, number: i.number },
    }));
}

/** Kinds stored before the uplata/isplata rename. */
const LEGACY_KIND: Record<string, EntryKind> = { leglo: "uplata", uzeto: "isplata" };

/** Reads an entry stored under either naming. */
export function normalizeEntry(entry: PartnerEntry): PartnerEntry {
  const kind = LEGACY_KIND[entry.kind as string];
  return kind ? { ...entry, kind } : entry;
}

export interface Balance {
  uplate: number;
  isplate: number;
  /** Sum of the signed poravnanja. */
  poravnanja: number;
  /** uplate − isplate + poravnanja: positive means the firm still owes the partner. */
  saldo: number;
  entries: number;
  /** Date of the newest entry, `YYYY-MM-DD`. */
  lastDate?: string;
}

export function balanceOf(entries: PartnerEntry[]): Balance {
  let uplate = 0;
  let isplate = 0;
  let poravnanja = 0;
  let lastDate: string | undefined;
  for (const e of entries) {
    if (e.kind === "uplata") uplate += e.amountMinor;
    else if (e.kind === "isplata") isplate += e.amountMinor;
    else poravnanja += e.amountMinor;
    if (!lastDate || e.date > lastDate) lastDate = e.date;
  }
  return { uplate, isplate, poravnanja, saldo: uplate - isplate + poravnanja, entries: entries.length, ...(lastDate && { lastDate }) };
}

/** Newest first; same-day entries by when they were added. */
export function sortEntries(entries: PartnerEntry[]): PartnerEntry[] {
  return [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

/** The effect of an entry on the saldo: + raises it, − lowers it. */
export function signedAmount(entry: PartnerEntry): number {
  return entry.kind === "isplata" ? -entry.amountMinor : entry.amountMinor;
}
