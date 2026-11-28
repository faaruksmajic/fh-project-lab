/**
 * Pure normalization of the historical register rows (one row per invoice in
 * the `<godina> godina` sheets of the old workbook) into invoices for the new
 * register. Nothing here reads files or touches the store.
 *
 * Rules:
 * - header, blank and total rows ("Ukupno", lone SUM cells) are skipped;
 * - the number is kept exactly as written; its running number comes from the
 *   prefix; the invoice date is the first day of the month/year in the number;
 * - the STORNO row becomes Stornirana with amount 0; every other row Poslana;
 * - imported rows default to paid and unreviewed;
 * - duplicated numbers, a running number reused with another number and
 *   numbers without leading zeros are flagged for review, never changed.
 */
import { computeTotals, decimalToMinor, parseDecimalInput } from "@/domain/money";
import { CANONICAL_CLIENTS } from "@/config/clients";
import { parseNumber } from "@/domain/numbering";
import type { Invoice, InvoiceState, IsoDate } from "@/domain/types";

/** One sheet row as read from the workbook; cells are untyped. */
export interface SourceRow {
  /** Year from the sheet name. */
  year: number;
  /** 1-based row number inside the sheet. */
  row: number;
  client: unknown;
  number: unknown;
  amount: unknown;
}

export interface ImportRow {
  year: number;
  row: number;
  /** Exactly as written in the sheet (e.g. `40-12/25` stays unpadded). */
  number: string;
  seq: number;
  date: IsoDate;
  clientName: string;
  originalClientName: string;
  amountBamMinor: number;
  state: Extract<InvoiceState, "Poslana" | "Stornirana">;
  /** Human-readable review flags; empty when nothing is suspicious. */
  flags: string[];
}

export interface ImportRowError {
  year: number;
  row: number;
  number: string;
  clientName: string;
  message: string;
}

export interface NormalizedImport {
  rows: ImportRow[];
  errors: ImportRowError[];
}

export const IMPORT_LINE_DESCRIPTION = "Uvezeno iz evidencije";

const STORNO = "storno";
const HEADER_NUMBER = "broj fakture";
const TOTAL_NUMBER = "ukupno";

const text = (cell: unknown): string => (cell === null || cell === undefined ? "" : String(cell).trim());

/** Case- and whitespace-insensitive key used to match names to each other and to aliases. */
export function clientNameKey(name: string): string {
  return name.toLowerCase().replace(/\s+/g, "");
}

const ALIASES: Map<string, string> = new Map(
  CANONICAL_CLIENTS.flatMap((c) => [c.name, ...c.aliases].map((a) => [clientNameKey(a), c.name] as const)),
);

/** Collapses inner whitespace, then maps known spellings to the canonical client name. */
export function normalizeClientName(raw: string): string {
  const collapsed = raw.trim().replace(/\s+/g, " ");
  return ALIASES.get(clientNameKey(collapsed)) ?? collapsed;
}

function parseAmount(cell: unknown): { ok: true; minor: number; storno: boolean } | { ok: false } {
  if (typeof cell === "number") {
    if (!Number.isFinite(cell) || cell < 0) return { ok: false };
    return { ok: true, minor: decimalToMinor(String(cell)), storno: false };
  }
  const s = text(cell);
  if (s.toLowerCase() === STORNO) return { ok: true, minor: 0, storno: true };
  const parsed = parseDecimalInput(s);
  if (!parsed.ok) return { ok: false };
  return { ok: true, minor: decimalToMinor(parsed.value), storno: false };
}

function isSkippable(client: string, number: string): boolean {
  const n = number.toLowerCase();
  if (n === HEADER_NUMBER || n === TOTAL_NUMBER) return true;
  return client === "" && number === "";
}

const firstOfMonth = (month: number, yy: number): IsoDate =>
  `${2000 + yy}-${String(month).padStart(2, "0")}-01`;

/** Placeholder client for a historical row whose client cell was empty. */
export const UNKNOWN_CLIENT = "(nepoznat klijent)";

export function normalizeRows(source: SourceRow[]): NormalizedImport {
  const rows: ImportRow[] = [];
  const errors: ImportRowError[] = [];

  for (const src of source) {
    const client = text(src.client);
    const number = text(src.number);
    if (isSkippable(client, number)) continue;

    const fail = (message: string) =>
      errors.push({ year: src.year, row: src.row, number, clientName: client, message });

    const parsedNumber = parseNumber(number);
    if (!parsedNumber.ok) {
      fail(`Red ${src.row}: ${parsedNumber.error.message}`);
      continue;
    }

    // From here the number is valid, so the row is always imported: dropping it would
    // let the app hand out that number again. Problems become review flags instead.
    const flags: string[] = [];
    if (!/^\d{3,}-/.test(number)) flags.push("Broj bez vodećih nula");
    if (client === "") flags.push("Nedostaje naziv klijenta");
    const parsedAmount = parseAmount(src.amount);
    if (!parsedAmount.ok) flags.push(`Neispravan iznos "${text(src.amount)}", uvezeno kao 0`);
    const amount = parsedAmount.ok ? parsedAmount : { ok: true as const, storno: false, minor: 0 };

    rows.push({
      year: src.year,
      row: src.row,
      number,
      seq: parsedNumber.value.seq,
      date: firstOfMonth(parsedNumber.value.month, parsedNumber.value.year),
      clientName: client === "" ? UNKNOWN_CLIENT : normalizeClientName(client),
      originalClientName: client,
      amountBamMinor: amount.storno ? 0 : amount.minor,
      state: amount.storno ? "Stornirana" : "Poslana",
      flags,
    });
  }

  flagDuplicates(rows);
  return { rows, errors };
}

/** Adds the duplicate-number and shared-running-number flags across all rows. */
function flagDuplicates(rows: ImportRow[]): void {
  const byNumber = new Map<string, number>();
  const bySeq = new Map<number, Set<string>>();
  for (const r of rows) {
    byNumber.set(r.number, (byNumber.get(r.number) ?? 0) + 1);
    const numbers = bySeq.get(r.seq) ?? new Set<string>();
    numbers.add(r.number);
    bySeq.set(r.seq, numbers);
  }
  for (const r of rows) {
    if ((byNumber.get(r.number) ?? 0) > 1) r.flags.unshift(`Duplikat broja ${r.number}`);
    const others = [...(bySeq.get(r.seq) ?? [])].filter((n) => n !== r.number);
    for (const other of others) r.flags.push(`Isti redni broj kao ${other}`);
  }
}

export interface ToInvoiceOptions {
  id: string;
  clientId?: string;
  /** ISO timestamp. */
  createdAt: string;
}

/** Builds the register row; the single line item keeps totals consistent with the amount. */
export function toInvoice(row: ImportRow, { id, clientId, createdAt }: ToInvoiceOptions): Invoice {
  const items = [{ description: IMPORT_LINE_DESCRIPTION, quantity: 1, unitPriceMinor: row.amountBamMinor }];
  const invoice: Invoice = {
    id,
    seq: row.seq,
    number: row.number,
    date: row.date,
    client: { name: row.clientName, address: "" },
    kind: "domaca",
    currency: "BAM",
    items,
    paymentTermDays: 0,
    totals: computeTotals("domaca", items),
    amountBamMinor: row.amountBamMinor,
    state: row.state,
    paymentStatus: "Plaćena",
    idempotencyKey: `import:${row.year}:${row.row}`,
    imported: true,
    reviewed: false,
    createdAt,
  };
  if (clientId !== undefined) invoice.clientId = clientId;
  if (row.flags.length > 0) invoice.importNote = row.flags.join("; ");
  return invoice;
}
