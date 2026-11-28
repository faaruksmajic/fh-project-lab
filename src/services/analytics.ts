/**
 * Numbers for the Evidencija page: what was invoiced per month or per year,
 * how many invoices, the average, what is still unpaid, and the split by
 * client. Pure of Next.js and of the store. Amounts are the register's BAM
 * amounts. Only invoices with a fiscal receipt (a BF entered) count; the
 * rest of the period is reported in `withoutBf*`, and stornirane invoices
 * only in `stornoCount`.
 */
import type { Invoice } from "@/domain/types";
import { clientNameKey } from "@/import/normalize";
import type { YearFilter } from "./dashboard";

export interface YearRow {
  year: number;
  count: number;
  amountMinor: number;
  averageMinor: number;
  unpaidMinor: number;
}

export interface ClientRow {
  name: string;
  count: number;
  amountMinor: number;
  /** Share of the period's invoiced amount, 0–1. */
  share: number;
}

export interface Analytics {
  registerEmpty: boolean;
  year: YearFilter;
  /** Years offered by the selector, newest first; always contains the current year. */
  years: number[];
  invoicedMinor: number;
  count: number;
  stornoCount: number;
  /** Non-stornirane invoices of the period without a BF, left out of every number above and below. */
  withoutBfCount: number;
  withoutBfMinor: number;
  averageMinor: number;
  unpaidMinor: number;
  unpaidCount: number;
  /** Every year, newest first; independent of the selected year. */
  byYear: YearRow[];
  /** Clients of the selected period, largest amount first. */
  byClient: ClientRow[];
}

const yearOf = (i: Invoice) => Number(i.date.slice(0, 4));
const notStorno = (i: Invoice) => i.state !== "Stornirana";
const hasBf = (i: Invoice) => Boolean(i.bf?.trim());
/** Counted in the Evidencija: not stornirana and fiscalised. */
const live = (i: Invoice) => notStorno(i) && hasBf(i);
const unpaid = (i: Invoice) => live(i) && i.paymentStatus === "Nije plaćena";
const sum = (rows: Invoice[]) => rows.reduce((s, i) => s + i.amountBamMinor, 0);
const average = (total: number, count: number) => (count === 0 ? 0 : Math.round(total / count));

function byClientOf(rows: Invoice[], total: number): ClientRow[] {
  const groups = new Map<string, { name: string; count: number; amountMinor: number }>();
  for (const inv of rows) {
    const key = clientNameKey(inv.client.name);
    const g = groups.get(key) ?? { name: inv.client.name.trim(), count: 0, amountMinor: 0 };
    g.count += 1;
    g.amountMinor += inv.amountBamMinor;
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, share: total === 0 ? 0 : g.amountMinor / total }))
    .sort((a, b) => b.amountMinor - a.amountMinor || a.name.localeCompare(b.name, "bs"));
}

export function buildAnalytics(invoices: Invoice[], year: YearFilter, currentYear: number): Analytics {
  const years = [...new Set([currentYear, ...invoices.map(yearOf)])].sort((a, b) => b - a);
  const inPeriod = invoices.filter((i) => year === "all" || yearOf(i) === year);
  const counted = inPeriod.filter(live);
  const invoicedMinor = sum(counted);

  const byYear: YearRow[] = years.map((y) => {
    const rows = invoices.filter((i) => yearOf(i) === y && live(i));
    const amountMinor = sum(rows);
    return {
      year: y,
      count: rows.length,
      amountMinor,
      averageMinor: average(amountMinor, rows.length),
      unpaidMinor: sum(rows.filter(unpaid)),
    };
  });

  const unpaidRows = counted.filter(unpaid);
  const withoutBf = inPeriod.filter((i) => notStorno(i) && !hasBf(i));
  return {
    registerEmpty: invoices.length === 0,
    year,
    years,
    invoicedMinor,
    count: counted.length,
    stornoCount: inPeriod.filter((i) => !notStorno(i)).length,
    withoutBfCount: withoutBf.length,
    withoutBfMinor: sum(withoutBf),
    averageMinor: average(invoicedMinor, counted.length),
    unpaidMinor: sum(unpaidRows),
    unpaidCount: unpaidRows.length,
    byYear,
    byClient: byClientOf(counted, invoicedMinor),
  };
}
