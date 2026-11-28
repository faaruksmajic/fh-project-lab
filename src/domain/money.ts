/**
 * Money arithmetic in integer minor units with half-up rounding to 2 decimals.
 * Quantities, WHT percent and exchange rates are converted to scaled BigInts
 * from their decimal representation, so no floating-point drift enters totals.
 * Display format: comma decimal separator, no thousands separator ("9779,00").
 */
import {
  type DomainError,
  type InvoiceKind,
  type LineItem,
  type Result,
  type Totals,
  err,
  ok,
} from "./types";

export const MAX_RATE_DECIMALS = 6;
const QUANTITY_SCALE = 6;
const PERCENT_SCALE = 6;

export type DecimalInputError = DomainError<"invalid_decimal">;

/** Thrown when totals are requested with inputs the caller should have validated. */
export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

const DECIMAL_RE = /^\d+(?:[.,]\d+)?$/;

/**
 * Parses user input with either "," or "." as the decimal separator into a
 * canonical decimal string using ".". Thousands separators ("1.000,50"),
 * signs, empty and non-numeric input are rejected.
 */
export function parseDecimalInput(input: string): Result<string, DecimalInputError> {
  const s = input.trim();
  if (!DECIMAL_RE.test(s)) {
    return err({
      code: "invalid_decimal",
      message: "Unesite broj, npr. 1234,56 (bez razdjelnika hiljada).",
    });
  }
  return ok(s.replace(",", "."));
}

/** Number of digits after the decimal point in a canonical decimal string. */
export function decimalPlaces(decimal: string): number {
  const i = decimal.indexOf(".");
  return i === -1 ? 0 : decimal.length - i - 1;
}

/** Integer division of BigInts rounding half away from zero. */
function divRound(n: bigint, d: bigint): bigint {
  const neg = n < BigInt(0) !== d < BigInt(0);
  const an = n < BigInt(0) ? -n : n;
  const ad = d < BigInt(0) ? -d : d;
  const q = (an * BigInt(2) + ad) / (ad * BigInt(2));
  return neg ? -q : q;
}

const pow10 = (n: number): bigint => BigInt(10) ** BigInt(n);

/** Canonical decimal string -> BigInt scaled by 10^scale, rounding half-up beyond scale. */
function toScaled(decimal: string, scale: number): bigint {
  const neg = decimal.startsWith("-");
  const body = neg ? decimal.slice(1) : decimal;
  const [intPart, frac = ""] = body.split(".");
  const digits = BigInt(intPart + frac);
  const places = frac.length;
  const scaled =
    places <= scale ? digits * pow10(scale - places) : divRound(digits, pow10(places - scale));
  return neg ? -scaled : scaled;
}

/** JS number -> plain decimal string (no exponent notation). */
function numberToDecimal(n: number): string {
  if (!Number.isFinite(n)) throw new MoneyError(`Neispravan broj: ${n}`);
  const s = String(n);
  if (!/e/i.test(s)) return s;
  return n.toFixed(20).replace(/\.?0+$/, "");
}

/** Canonical decimal string in major units -> integer minor units, half-up. */
export function decimalToMinor(decimal: string): number {
  return Number(toScaled(decimal, 2));
}

/** Line total = quantity x unit price, rounded half-up to minor units. */
export function lineTotalMinor(item: LineItem): number {
  const q = toScaled(numberToDecimal(item.quantity), QUANTITY_SCALE);
  return Number(divRound(q * BigInt(item.unitPriceMinor), pow10(QUANTITY_SCALE)));
}

/** Line amounts as entered; rows saved before manual entry fall back to quantity x price with 0 PDV. */
export function lineAmounts(item: LineItem): { netMinor: number; vatMinor: number; totalMinor: number } {
  const fallback = lineTotalMinor(item);
  const netMinor = item.netMinor ?? fallback;
  const vatMinor = item.vatMinor ?? 0;
  return { netMinor, vatMinor, totalMinor: item.totalMinor ?? netMinor + vatMinor };
}

/**
 * Computes invoice totals (used only for imported history rows). PDV is always 0 (exempt).
 * Domestic: BAM = gross; WHT and rate are ignored.
 * Foreign: WHT = gross x whtPercent / 100; payable = gross - WHT;
 * BAM = payable x rate, where rate is BAM per 1 unit of the invoice currency.
 */
export function computeTotals(
  kind: InvoiceKind,
  items: LineItem[],
  whtPercent?: number,
  rate?: string,
): Totals {
  const netMinor = items.reduce((sum, item) => sum + lineTotalMinor(item), 0);
  const grossMinor = netMinor;

  if (kind === "domaca") {
    return { netMinor, vatMinor: 0, grossMinor, whtMinor: 0, payableMinor: grossMinor, bamMinor: grossMinor };
  }

  if (rate === undefined) throw new MoneyError("Inostrana faktura zahtijeva kurs.");
  const parsedRate = parseDecimalInput(rate);
  if (!parsedRate.ok || decimalPlaces(parsedRate.value) > MAX_RATE_DECIMALS) {
    throw new MoneyError(`Neispravan kurs: ${rate}`);
  }

  const pct = toScaled(numberToDecimal(whtPercent ?? 0), PERCENT_SCALE);
  const whtMinor = Number(divRound(BigInt(grossMinor) * pct, BigInt(100) * pow10(PERCENT_SCALE)));
  const payableMinor = grossMinor - whtMinor;
  const rateScaled = toScaled(parsedRate.value, MAX_RATE_DECIMALS);
  const bamMinor = Number(divRound(BigInt(payableMinor) * rateScaled, pow10(MAX_RATE_DECIMALS)));

  return { netMinor, vatMinor: 0, grossMinor, whtMinor, payableMinor, bamMinor };
}

/** 977900 -> "9779,00"; -270000 -> "-2700,00". */
export function formatMoney(minor: number): string {
  if (!Number.isInteger(minor)) throw new MoneyError(`Iznos nije cijeli broj: ${minor}`);
  const abs = Math.abs(minor);
  const major = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  return `${minor < 0 ? "-" : ""}${major},${cents}`;
}
