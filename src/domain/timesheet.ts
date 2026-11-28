/**
 * Sihterica ("Record of work"): each user keeps their own rows, one per day of
 * work, with the hours and what was done. A month is one sheet, the way the
 * Excel file has one tab per month. Amounts come from the user's satnica: a
 * rate applies from its start date on, so a new rate never changes months
 * that were already worked at the old one.
 */

export type EntrySource = "web" | "claude" | "import";

export interface TimeEntry {
  id: string;
  userId: string;
  /** `YYYY-MM-DD`. */
  date: string;
  hours: number;
  activity: string;
  source: EntrySource;
  createdAt: string;
  updatedAt: string;
}

export const CURRENCIES = ["KM", "EUR"] as const;
export type Currency = (typeof CURRENCIES)[number];

export interface HourlyRate {
  /** `YYYY-MM-DD`: the rate applies to work on this day and after, until the next rate. */
  from: string;
  /** Per hour, in hundredths (feninga / cents). */
  rateMinor: number;
  currency: Currency;
}

export interface TimesheetSettings {
  userId: string;
  /** Sorted by `from`, oldest first. */
  rates: HourlyRate[];
}

export interface AgentToken {
  id: string;
  userId: string;
  /** What the user called it, e.g. "MacBook". */
  name: string;
  /** SHA-256 of the token, base64url. */
  hash: string;
  /** The token's first characters, so the user can tell tokens apart. */
  prefix: string;
  createdAt: string;
  lastUsedAt?: string;
}

/** Hours in one row: a quarter of an hour up to a full day. */
export const MAX_HOURS_PER_ENTRY = 24;

export const MONTH_NAMES = ["Januar", "Februar", "Mart", "April", "Maj", "Juni", "Juli", "August", "Septembar", "Oktobar", "Novembar", "Decembar"];

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** "2026-11" → "Novembar 2026", also the Excel sheet's name. */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export const monthOf = (date: string): string => date.slice(0, 7);

/** Whether the string is a real calendar day (not 2026-02-30). */
export function isValidDate(date: string): boolean {
  if (!DATE_RE.test(date)) return false;
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** First and last day of the month, `YYYY-MM-DD`. */
export function monthRange(month: string): { from: string; to: string } {
  return { from: `${month}-01`, to: `${month}-${String(daysInMonth(month)).padStart(2, "0")}` };
}

/** "2026-11-02" → "02.11.2026". */
export function formatDate(date: string): string {
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y}`;
}

/** Day of the week in Bosnian, short: "pon", "uto", … */
export function weekdayShort(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return ["ned", "pon", "uto", "sri", "čet", "pet", "sub"][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

export function isWeekend(date: string): boolean {
  const [y, m, d] = date.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 || day === 6;
}

/** 4 → "4", 7.5 → "7,5". */
export function formatHours(hours: number): string {
  return hours.toLocaleString("bs-BA", { maximumFractionDigits: 2 });
}

/** The rate in force on the day, if any. */
export function rateOn(rates: HourlyRate[], date: string): HourlyRate | undefined {
  let found: HourlyRate | undefined;
  for (const r of rates) if (r.from <= date && (!found || r.from >= found.from)) found = r;
  return found;
}

export function entryAmountMinor(entry: Pick<TimeEntry, "date" | "hours">, rates: HourlyRate[]): { minor: number; currency: Currency } | undefined {
  const rate = rateOn(rates, entry.date);
  if (!rate) return undefined;
  return { minor: Math.round(entry.hours * rate.rateMinor), currency: rate.currency };
}

export interface MonthTotals {
  hours: number;
  /** Per currency; usually one. */
  amounts: Partial<Record<Currency, number>>;
}

export function monthTotals(entries: Pick<TimeEntry, "date" | "hours">[], rates: HourlyRate[]): MonthTotals {
  const totals: MonthTotals = { hours: 0, amounts: {} };
  for (const e of entries) {
    totals.hours += e.hours;
    const amount = entryAmountMinor(e, rates);
    if (amount) totals.amounts[amount.currency] = (totals.amounts[amount.currency] ?? 0) + amount.minor;
  }
  totals.hours = Math.round(totals.hours * 100) / 100;
  return totals;
}

/** Rows in date order; rows on the same day keep the order they were added in. */
export function sortEntries<T extends Pick<TimeEntry, "date" | "createdAt" | "id">>(entries: T[]): T[] {
  return [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export const timesheetExportUrl = (userId: string, month?: string): string =>
  `/api/timesheet/excel?korisnik=${encodeURIComponent(userId)}${month ? `&mjesec=${month}` : ""}`;
