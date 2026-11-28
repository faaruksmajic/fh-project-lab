/**
 * Core invoice domain types. Pure data shapes shared by the store, services,
 * PDF templates and UI. Money is always integer minor units (cents/halalas);
 * exchange rates are canonical decimal strings ("0.466841").
 */

/** `domaca` = Bosnian/BAM invoice; `inostrana` = English invoice in the client's currency. */
export type InvoiceKind = "domaca" | "inostrana";

/**
 * Lifecycle: Izdata -> Poslana, Izdata -> Stornirana, Poslana -> Stornirana.
 * Content edits are only possible while Izdata.
 */
export type InvoiceState = "Izdata" | "Poslana" | "Stornirana";

/** Manual payment flag; the app records no payment amounts or dates. */
export type PaymentStatus = "Nije plaćena" | "Plaćena";

export type Language = "bs" | "en";

/** ISO-4217 code, e.g. "BAM", "SAR", "EUR". */
export type CurrencyCode = string;

/** ISO calendar date, `yyyy-mm-dd`. */
export type IsoDate = string;

export interface LineItem {
  description: string;
  /** May be fractional (e.g. 2.5 hours); up to 6 decimals are honoured. */
  quantity: number;
  /** Unit price in integer minor units of the invoice currency, as entered. */
  unitPriceMinor: number;
  /** Line amounts as entered by the user; the app does not compute them. Older rows may lack them. */
  netMinor?: number;
  vatMinor?: number;
  totalMinor?: number;
}

export interface Client {
  id: string;
  name: string;
  /** Multi-line postal address as printed. */
  address: string;
  idNumber?: string;
  vatNumber?: string;
  kind: InvoiceKind;
  currency: CurrencyCode;
  paymentTermDays: number;
  language: Language;
}

/** Client data as printed on a specific invoice; may differ from the saved client. */
export type ClientSnapshot = Pick<Client, "name" | "address" | "idNumber" | "vatNumber">;

/** Invoice amounts as entered by the user, all in integer minor units; nothing is computed. */
export interface Totals {
  /** Total without PDV. */
  netMinor: number;
  vatMinor: number;
  /** Total with PDV (domestic) / invoice amount (foreign). */
  grossMinor: number;
  /** Withholding tax on foreign invoices (positive number; printed negative). */
  whtMinor: number;
  /** Amount for payment. */
  payableMinor: number;
  /** BAM amount: entered for foreign invoices, the total with PDV for domestic. */
  bamMinor: number;
}

export interface Invoice {
  id: string;
  /** Global running number; never reused, never reset per year. */
  seq: number;
  /** `NNN-MM/GG` derived from seq and date. */
  number: string;
  date: IsoDate;
  clientId?: string;
  client: ClientSnapshot;
  kind: InvoiceKind;
  currency: CurrencyCode;
  items: LineItem[];
  /** WHT percent for foreign invoices, printed in the WHT label only. */
  whtPercent?: number;
  /** Legacy: exchange rate of invoices created before amounts were entered by hand. */
  rate?: string;
  /** Free-text exchange-rate note, printed on the PDF as entered. */
  rateNote?: string;
  paymentTermDays: number;
  deliveryTerms?: string;
  totals: Totals;
  /** Register amount in BAM minor units (0 for a stornirana invoice). */
  amountBamMinor: number;
  state: InvoiceState;
  paymentStatus: PaymentStatus;
  /** BF reference; register-only, never printed on the PDF. */
  bf?: string;
  /** The scan with the fiscal receipt is on Google Drive; register-only. */
  fiscalScan?: boolean;
  /** Handed over to the client together with the fiscal receipt; register-only. */
  handedOver?: boolean;
  /**
   * Obračun partner whose money this invoice is: its BAM amount counts as an
   * uplata on that partner's card for as long as the invoice is not stornirana.
   */
  partnerId?: string;
  pdfFileId?: string;
  idempotencyKey?: string;
  /** Row came from the history import. */
  imported: boolean;
  importNote?: string;
  /** "Provjereno": user has reviewed a flagged imported row. */
  reviewed: boolean;
  /** ISO timestamp. */
  createdAt: string;
}

/** Typed success/failure result used by parsers and guards. */
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export interface DomainError<C extends string = string> {
  code: C;
  /** User-facing message in Bosnian. */
  message: string;
}

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });
