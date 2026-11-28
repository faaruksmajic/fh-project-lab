/**
 * Invoice numbering. FH Project Lab numbers its invoices plainly, 1, 2, 3 …,
 * as printed ("INVOICE # 7"); the history import still reads the older
 * `NNN-MM/GG` form (running number, month, two-digit year). The running
 * number is one counter across all years; the next one is the maximum over all
 * register rows (stornirane and imported included) plus one. The user may type
 * another number instead; one that a row already holds is refused, and a
 * deleted invoice frees its number.
 */
import { type DomainError, type IsoDate, type Result, err, ok } from "./types";

export interface ParsedNumber {
  seq: number;
  month: number;
  /** Two-digit year, e.g. 25 for 2025. */
  year: number;
}

export type NumberParseError = DomainError<"invalid_number">;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const NUMBER_RE = /^(\d+)-(\d{2})\/(\d{2})$/;

function monthYear(isoDate: IsoDate): { month: string; yy: string } {
  const m = ISO_DATE_RE.exec(isoDate);
  if (!m) throw new Error(`Neispravan datum: ${isoDate}`);
  return { month: m[2], yy: m[1].slice(2) };
}

/** The printed invoice number: the running number itself. The date is checked but not part of it. */
export function formatNumber(seq: number, isoDate: IsoDate): string {
  if (!Number.isInteger(seq) || seq < 1) throw new Error(`Neispravan redni broj: ${seq}`);
  monthYear(isoDate);
  return String(seq);
}

/** Accepts `007-07/24` and unpadded `40-12/25`. */
export function parseNumber(input: string): Result<ParsedNumber, NumberParseError> {
  const m = NUMBER_RE.exec(input.trim());
  const month = m ? Number(m[2]) : 0;
  if (!m || month < 1 || month > 12) {
    return err({ code: "invalid_number", message: `Neispravan broj fakture: "${input}"` });
  }
  return ok({ seq: Number(m[1]), month, year: Number(m[3]) });
}

/** max(seq) + 1 over every row, regardless of state or origin; 1 when empty. */
export function nextSeq(rows: ReadonlyArray<{ seq: number }>): number {
  return rows.reduce((max, r) => Math.max(max, r.seq), 0) + 1;
}

export function nextNumber(
  rows: ReadonlyArray<{ seq: number }>,
  isoDate: IsoDate,
): { seq: number; number: string } {
  const seq = nextSeq(rows);
  return { seq, number: formatNumber(seq, isoDate) };
}
