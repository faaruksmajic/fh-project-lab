/**
 * Register overview: the invoice list with its filters and the totals strip.
 * Pure of Next.js and of the store; the page hands in the rows it loaded.
 *
 * Filters live in the URL so the page works as a plain GET form:
 * `godina` (a year or `sve`), `klijent` (normalized client name key),
 * `placanje` (`neplacena` | `placena`), `provjera=1` (imported rows the
 * import flagged and the user has not confirmed yet) and `bezbf=1` (invoices
 * made in the app whose fiscal receipt number is not entered yet) and
 * `predaja` (`predate` | `nepredate`: handed over to the client with the fiscal receipt or not).
 *
 * Totals: "fakturisano" is the BAM sum of the selected year(s) without
 * stornirane invoices and ignores the other filters; "nenaplaćeno" is the
 * BAM sum of every non-storno invoice with status Nije plaćena across all
 * years, regardless of any filter.
 */
import type { Invoice, PaymentStatus } from "@/domain/types";
import { clientNameKey } from "@/import/normalize";

export type YearFilter = number | "all";

export interface DashboardFilters {
  year: YearFilter;
  /** `clientNameKey` of the client name; undefined = all clients. */
  client?: string;
  payment?: PaymentStatus;
  /** Only rows that still need the user's review after import. */
  review: boolean;
  /** Only invoices made in the app that still have no BF. */
  missingBf: boolean;
  /** Handed over to the client with the fiscal receipt (true) or not yet (false); undefined = all. */
  handedOver?: boolean;
}

export interface YearTotal {
  year: number;
  invoicedBamMinor: number;
}

/** One bar of the overview chart: a month of the selected year, or a year when all are shown. */
export interface ChartBar {
  key: string;
  /** Short label under the bar, e.g. "Nov" or "2025". */
  label: string;
  /** Long label for the tooltip, e.g. "Novembar 2026". */
  title: string;
  bamMinor: number;
  count: number;
}

export interface ClientOption {
  key: string;
  name: string;
}

export interface DashboardView {
  /** The register holds no row at all (history not imported yet). */
  registerEmpty: boolean;
  /** Filtered rows, highest running number first. */
  rows: Invoice[];
  /** Fakturisano for the selected year(s), stornirane excluded. */
  invoicedBamMinor: number;
  /** Per-year breakdown of `invoicedBamMinor`, newest year first. */
  yearTotals: YearTotal[];
  /** Nije plaćena, non-storno, every year, every client. */
  unpaidBamMinor: number;
  /** Years offered by the year filter, newest first; always contains the current year. */
  years: number[];
  /** Clients offered by the client filter, sorted by name. */
  clients: ClientOption[];
  /** Invoices (any year) for which the BF is still to be entered. */
  missingBfCount: number;
  /** Non-storno invoices in the selected year(s), the ones `invoicedBamMinor` adds up. */
  invoicedCount: number;
  /** Non-storno invoices with status Nije plaćena, every year, the ones `unpaidBamMinor` adds up. */
  unpaidCount: number;
  /** Imported rows (any year) still waiting for the user's review. */
  reviewCount: number;
  /** Fakturisano per month of the selected year (12 bars), or per year oldest first when all years are shown. */
  chart: ChartBar[];
}

export const PAYMENT_PARAM: Record<string, PaymentStatus> = {
  neplacena: "Nije plaćena",
  placena: "Plaćena",
};

export function paymentParamOf(status: PaymentStatus): string {
  return status === "Plaćena" ? "placena" : "neplacena";
}

export function defaultFilters(currentYear: number): DashboardFilters {
  return { year: currentYear, review: false, missingBf: false };
}

type SearchParams = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function parseDashboardFilters(params: SearchParams, currentYear: number): DashboardFilters {
  const filters = defaultFilters(currentYear);

  const godina = single(params.godina);
  if (godina === "sve") filters.year = "all";
  else if (godina && /^\d{4}$/.test(godina)) filters.year = Number(godina);

  const klijent = single(params.klijent)?.trim();
  if (klijent) filters.client = klijent;

  const placanje = single(params.placanje);
  if (placanje && placanje in PAYMENT_PARAM) filters.payment = PAYMENT_PARAM[placanje];

  filters.review = single(params.provjera) === "1";
  filters.missingBf = single(params.bezbf) === "1";

  const predaja = single(params.predaja);
  if (predaja === "predate") filters.handedOver = true;
  else if (predaja === "nepredate") filters.handedOver = false;
  return filters;
}

/** Import flagged this row and the user has not confirmed it yet. */
export function needsReview(invoice: Invoice): boolean {
  return invoice.imported && !!invoice.importNote && !invoice.reviewed;
}

/**
 * A fiscal receipt is issued for every invoice made in the app; its BF is
 * entered afterwards. Imported history never carried a BF, and a stornirana
 * invoice needs none, so neither counts as missing.
 */
export function missingBf(invoice: Invoice): boolean {
  return !invoice.imported && invoice.state !== "Stornirana" && !invoice.bf?.trim();
}

const yearOf = (invoice: Invoice): number => Number(invoice.date.slice(0, 4));
const countsTowardsTotals = (invoice: Invoice): boolean => invoice.state !== "Stornirana";

function inSelectedYears(invoice: Invoice, year: YearFilter): boolean {
  return year === "all" || yearOf(invoice) === year;
}

function matchesFilters(invoice: Invoice, filters: DashboardFilters): boolean {
  if (!inSelectedYears(invoice, filters.year)) return false;
  if (filters.client && clientNameKey(invoice.client.name) !== filters.client) return false;
  if (filters.payment && invoice.paymentStatus !== filters.payment) return false;
  if (filters.review && !needsReview(invoice)) return false;
  if (filters.missingBf && !missingBf(invoice)) return false;
  if (filters.handedOver !== undefined && Boolean(invoice.handedOver) !== filters.handedOver) return false;
  return true;
}

function yearTotalsOf(invoices: Invoice[], year: YearFilter): YearTotal[] {
  const byYear = new Map<number, number>();
  for (const inv of invoices) {
    if (!inSelectedYears(inv, year) || !countsTowardsTotals(inv)) continue;
    byYear.set(yearOf(inv), (byYear.get(yearOf(inv)) ?? 0) + inv.amountBamMinor);
  }
  if (year !== "all") return [{ year, invoicedBamMinor: byYear.get(year) ?? 0 }];
  return [...byYear.entries()]
    .sort(([a], [b]) => b - a)
    .map(([y, invoicedBamMinor]) => ({ year: y, invoicedBamMinor }));
}

export const MONTHS = ["Januar", "Februar", "Mart", "April", "Maj", "Juni", "Juli", "August", "Septembar", "Oktobar", "Novembar", "Decembar"];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "Maj", "Jun", "Jul", "Avg", "Sep", "Okt", "Nov", "Dec"];

function chartOf(invoices: Invoice[], year: YearFilter, yearTotals: YearTotal[]): ChartBar[] {
  const counted = invoices.filter((inv) => countsTowardsTotals(inv) && inSelectedYears(inv, year));
  if (year === "all") {
    return [...yearTotals]
      .sort((a, b) => a.year - b.year)
      .map((t) => ({
        key: String(t.year),
        label: String(t.year),
        title: String(t.year),
        bamMinor: t.invoicedBamMinor,
        count: counted.filter((inv) => yearOf(inv) === t.year).length,
      }));
  }
  return MONTHS.map((name, m) => {
    const inMonth = counted.filter((inv) => Number(inv.date.slice(5, 7)) === m + 1);
    return {
      key: `${year}-${String(m + 1).padStart(2, "0")}`,
      label: MONTHS_SHORT[m],
      title: `${name} ${year}`,
      bamMinor: inMonth.reduce((sum, inv) => sum + inv.amountBamMinor, 0),
      count: inMonth.length,
    };
  });
}

function clientOptionsOf(invoices: Invoice[]): ClientOption[] {
  const byKey = new Map<string, string>();
  for (const inv of invoices) {
    const key = clientNameKey(inv.client.name);
    if (key && !byKey.has(key)) byKey.set(key, inv.client.name.trim().replace(/\s+/g, " "));
  }
  return [...byKey.entries()]
    .map(([key, name]) => ({ key, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "bs", { sensitivity: "base" }));
}

export function buildDashboard(invoices: Invoice[], filters: DashboardFilters, currentYear: number): DashboardView {
  const years = [...new Set([currentYear, ...invoices.map(yearOf)])].sort((a, b) => b - a);
  const yearTotals = yearTotalsOf(invoices, filters.year);
  const unpaid = invoices.filter((inv) => countsTowardsTotals(inv) && inv.paymentStatus === "Nije plaćena");

  return {
    registerEmpty: invoices.length === 0,
    rows: invoices.filter((inv) => matchesFilters(inv, filters)).sort((a, b) => b.seq - a.seq),
    invoicedBamMinor: yearTotals.reduce((sum, t) => sum + t.invoicedBamMinor, 0),
    yearTotals,
    unpaidBamMinor: unpaid.reduce((sum, inv) => sum + inv.amountBamMinor, 0),
    years,
    clients: clientOptionsOf(invoices),
    missingBfCount: invoices.filter(missingBf).length,
    invoicedCount: invoices.filter((inv) => inSelectedYears(inv, filters.year) && countsTowardsTotals(inv)).length,
    unpaidCount: unpaid.length,
    reviewCount: invoices.filter(needsReview).length,
    chart: chartOf(invoices, filters.year, yearTotals),
  };
}
