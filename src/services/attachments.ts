/**
 * Attaching the company's earlier invoice PDFs to imported register rows
 * (run once from `scripts/attach-pdfs.ts`).
 * The invoice number is read from the PDF's own text ("Broj računa" /
 * "INVOICE-No"), never from the file name, which often differs. A file is
 * attached only when exactly one row fits; otherwise it is skipped with the
 * reason, so nothing lands on the wrong invoice.
 */
import { company } from "@/config/company";
import { formatMoney } from "@/domain/money";
import type { Invoice, IsoDate } from "@/domain/types";
import { extractPdfText } from "@/pdf/text";
import type { Store } from "@/store/types";

/** Vercel rejects request bodies above 4.5 MB; the largest earlier invoice is about 3.5 MB. */
export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;

export interface AttachmentInput {
  fileName: string;
  bytes: Uint8Array;
}

export type AttachmentOutcome =
  | { status: "attached"; fileName: string; invoiceId: string; number: string; client: string }
  | { status: "skipped"; fileName: string; reason: string; number?: string };

export interface AttachmentDeps {
  store: Store;
  extractText?: (bytes: Uint8Array) => Promise<string>;
}

/** Running number, month and two-digit year; leading zeros and separators do not matter. */
export interface NumberKey {
  seq: number;
  month: number;
  year: number;
}

const keyString = (k: NumberKey) => `${k.seq}-${k.month}-${k.year}`;

/** "057-10/26", "40-12/25", "058-11:26" -> key; anything else -> undefined. */
export function numberKey(number: string): NumberKey | undefined {
  const m = number.trim().match(/^(\d{1,4})\s*-\s*(\d{1,2})\s*[/:.\-]\s*(\d{2,4})$/);
  if (!m) return undefined;
  return { seq: Number(m[1]), month: Number(m[2]), year: Number(m[3].slice(-2)) };
}

/**
 * The number printed after "Broj računa" or "INVOICE-No" (the earlier layout),
 * or after the "#" under INVOICE / RAČUN (the current one); the label and value
 * may be apart in the text.
 */
export function findInvoiceNumber(text: string): string | undefined {
  const m =
    text.match(/(?:Broj ra[čc]una|INVOICE-No)\D{0,60}?(\d{1,4}\s*-\s*\d{1,2}\s*[/:.\-]\s*\d{2,4})/i) ??
    text.match(/(?:INVOICE|RA[ČC]UN)\s*#\s*(\d{1,4}\s*-\s*\d{1,2}\s*[/:.\-]\s*\d{2,4})/);
  return m ? m[1].replace(/\s+/g, "") : undefined;
}

const EN_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function isoOf(year: number, month: number, day: number): IsoDate | undefined {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  return date.toISOString().slice(0, 10);
}

/**
 * The invoice date as an ISO date: after "Datum računa" / "INVOICE-Date" in the
 * earlier layout ("29.10.2026", "02.12.2024."), or after "Datum:" / "Date:" in
 * the current one ("29.10.2026.", "Jun 19, 2026").
 */
export function findInvoiceDate(text: string): IsoDate | undefined {
  const numeric = text.match(/(?:Datum ra[čc]una|INVOICE-Date|Datum:)[\s\S]{0,100}?\b(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})/i);
  if (numeric) return isoOf(Number(numeric[3]), Number(numeric[2]), Number(numeric[1]));
  const english = text.match(/Date:\s*([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})/);
  if (!english) return undefined;
  const month = EN_MONTHS.indexOf(english[1].toLowerCase()) + 1;
  return month ? isoOf(Number(english[3]), month, Number(english[2])) : undefined;
}

/**
 * The real date of an imported row, read from its PDF. The history only knew
 * the month, so imported rows sit on the 1st. A date is trusted only when its
 * year is the year in the invoice number, so a misread cannot move a row
 * into another year of the register.
 */
export function importedDateFromText(invoice: Invoice, text: string): IsoDate | undefined {
  const date = findInvoiceDate(text);
  const key = numberKey(invoice.number);
  if (!date || !key || Number(date.slice(2, 4)) !== key.year) return undefined;
  return date;
}

const isPdf = (bytes: Uint8Array) =>
  bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;

/** First word of the client name ("lupon", "finrelay"), used to tell apart two rows with one number. */
function clientWord(name: string): string {
  return name.toLowerCase().match(/[a-zčćđšž]{3,}/)?.[0] ?? "";
}

/** Among rows with the same number, the one whose amount, then client, appears in the PDF. */
function pickRow(rows: Invoice[], text: string): Invoice | undefined {
  if (rows.length <= 1) return rows[0];
  const lower = text.toLowerCase();
  const byAmount = rows.filter((r) => r.amountBamMinor > 0 && text.includes(formatMoney(r.amountBamMinor)));
  if (byAmount.length === 1) return byAmount[0];
  const pool = byAmount.length > 1 ? byAmount : rows;
  const byClient = pool.filter((r) => clientWord(r.client.name) && lower.includes(clientWord(r.client.name)));
  return byClient.length === 1 ? byClient[0] : undefined;
}

async function savePdf(deps: AttachmentDeps, invoice: Invoice, input: AttachmentInput, date?: IsoDate): Promise<Invoice> {
  const { fileId } = await deps.store.uploadPdf({
    invoiceId: invoice.id,
    year: Number(invoice.date.slice(0, 4)),
    fileName: input.fileName,
    bytes: input.bytes,
    existingFileId: invoice.pdfFileId,
  });
  return deps.store.updateInvoice({ ...invoice, pdfFileId: fileId, ...(date && { date }) });
}

function checkFile(input: AttachmentInput): string | undefined {
  if (input.bytes.length > MAX_ATTACHMENT_BYTES) return "Fajl je veći od 4 MB.";
  if (!isPdf(input.bytes)) return "Nije PDF.";
  return undefined;
}

/** Reads the number from an earlier invoice PDF and attaches the file to the matching imported row. */
export async function attachByNumber(deps: AttachmentDeps, input: AttachmentInput): Promise<AttachmentOutcome> {
  const skip = (reason: string, number?: string): AttachmentOutcome => ({ status: "skipped", fileName: input.fileName, reason, number });
  const invalid = checkFile(input);
  if (invalid) return skip(invalid);

  const text = await (deps.extractText ?? extractPdfText)(input.bytes).catch(() => "");
  if (!text) return skip("PDF nema teksta (sken).");
  if (!text.toLowerCase().includes(company.legalName.toLowerCase())) return skip("Nije izlazna faktura firme.");
  const number = findInvoiceNumber(text);
  const key = number && numberKey(number);
  if (!key) return skip("Broj fakture nije pronađen u PDF-u.");

  const rows = (await deps.store.listInvoices()).filter((r) => {
    const k = numberKey(r.number);
    return k && keyString(k) === keyString(key);
  });
  if (rows.length === 0) return skip(`U evidenciji nema fakture ${number}.`, number);
  const row = pickRow(rows, text);
  if (!row) return skip(`Više faktura ima broj ${number}, a PDF ne pokazuje koja je prava.`, number);
  if (!row.imported) return skip(`Faktura ${row.number} je napravljena u aplikaciji i ima svoj PDF.`, number);
  if (row.pdfFileId) return skip(`Faktura ${row.number} već ima PDF.`, number);

  const updated = await savePdf(deps, row, input, importedDateFromText(row, text));
  return { status: "attached", fileName: input.fileName, invoiceId: updated.id, number: updated.number, client: updated.client.name };
}

export interface DateFix {
  number: string;
  client: string;
  from: IsoDate;
  to: IsoDate;
}

/**
 * Puts the real date from each imported row's attached PDF in place of the
 * month-only date from the history. Rows whose PDF shows no trusted date keep
 * theirs. Running it again changes nothing.
 */
export async function fixImportedDates(deps: AttachmentDeps): Promise<DateFix[]> {
  const fixes: DateFix[] = [];
  for (const invoice of await deps.store.listInvoices()) {
    if (!invoice.imported || !invoice.pdfFileId) continue;
    const text = await deps.store
      .getPdf(invoice.pdfFileId)
      .then((bytes) => (deps.extractText ?? extractPdfText)(bytes))
      .catch(() => "");
    const date = importedDateFromText(invoice, text);
    if (!date || date === invoice.date) continue;
    await deps.store.updateInvoice({ ...invoice, date });
    fixes.push({ number: invoice.number, client: invoice.client.name, from: invoice.date, to: date });
  }
  return fixes;
}
