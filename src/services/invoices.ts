/**
 * Invoice use cases on top of a `Store`. Pure of Next.js: the store, the PDF
 * renderer, the clock and the id generator are injected so tests run against
 * the in-memory store with a fake renderer.
 *
 * Number assignment reserves the number by appending the row before the PDF
 * exists: idempotency lookup -> append the row with the computed Seq and an
 * empty PDF id -> re-read -> if the store refused the Seq (`conflict`) or an
 * earlier row holds the same Seq, back out (same key: return the earlier row;
 * other key: retry once with a fresh maximum) -> render and upload the PDF ->
 * write the file id into the row. The PDF is uploaded only after the number
 * is secured, so a collision never leaves an orphan file. Creation is refused
 * while the register is empty so numbering always continues from the imported
 * history.
 *
 * The running number may be typed by the user. A typed number that another row
 * already holds is refused; one out of order is accepted (the form warns first).
 * Without one, the next number is max + 1. Deleting an invoice frees its number.
 */
import { canEdit, canSend, canSetBf, canSetPayment, canStorno, validateEditDate } from "@/domain/lifecycle";
import { formatNumber, nextSeq } from "@/domain/numbering";
import type { Invoice, PaymentStatus, Result } from "@/domain/types";
import { err, ok } from "@/domain/types";
import { invoiceInputSchema, type InvoiceInput, type InvoiceInputRaw } from "@/domain/validation";
import { invoicePdfFileName } from "@/pdf/filename";
import { renderInvoicePdf } from "@/pdf/render";
import { invoiceBrand } from "./brand";
import { StoreError, type Store } from "@/store/types";
import { fieldErrorsOf, notFound, validationError, type ServiceError } from "./errors";

export type { FieldErrors, ServiceError } from "./errors";

export interface InvoiceDeps {
  store: Store;
  renderPdf?: (invoice: Invoice) => Promise<Uint8Array>;
  now?: () => Date;
  newId?: () => string;
}

export interface CreateOutcome {
  invoice: Invoice;
  /** Set when the row was written but the PDF upload failed; the row has no PDF id. */
  pdfError?: string;
}

type ServiceResult<T> = Promise<Result<T, ServiceError>>;

const EMPTY_REGISTER: ServiceError = {
  code: "empty_register",
  message: "Prvo uvezi historiju: evidencija je prazna, pa se broj fakture ne može odrediti.",
};

function resolve(deps: InvoiceDeps) {
  return {
    store: deps.store,
    renderPdf: deps.renderPdf ?? (async (invoice) => renderInvoicePdf(invoice, await invoiceBrand(deps.store))),
    now: deps.now ?? (() => new Date()),
    newId: deps.newId ?? (() => crypto.randomUUID()),
  };
}

function parseInput(raw: InvoiceInputRaw): Result<InvoiceInput, ServiceError> {
  const parsed = invoiceInputSchema.safeParse(raw);
  return parsed.success ? ok(parsed.data) : err(validationError(fieldErrorsOf(parsed.error)));
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Applies validated input to an invoice shell; the totals and register amount are taken as entered. */
function applyInput(base: Invoice, input: InvoiceInput): Invoice {
  const foreign = input.kind === "inostrana";
  const t = input.totals;
  // Foreign invoices without WHT print only the amount for payment, so the invoice amount may be left empty.
  const gross = t.gross ?? t.payable ?? 0;
  const totals = {
    netMinor: t.net ?? gross,
    vatMinor: t.vat,
    grossMinor: gross,
    whtMinor: foreign ? (t.wht ?? 0) : 0,
    payableMinor: foreign ? (t.payable ?? gross) : gross,
    bamMinor: foreign ? (t.bam ?? 0) : gross,
  };
  return {
    ...base,
    date: input.date,
    clientId: input.clientId || undefined,
    client: input.client,
    kind: input.kind,
    currency: input.currency.toUpperCase(),
    items: input.items,
    whtPercent: foreign ? input.whtPercent : undefined,
    rate: undefined,
    rateNote: foreign ? input.rateNote : undefined,
    paymentTermDays: input.paymentTermDays,
    deliveryTerms: input.deliveryTerms,
    totals,
    amountBamMinor: base.state === "Stornirana" ? 0 : totals.bamMinor,
  };
}

function newInvoiceShell(id: string, seq: number, date: string, key: string | undefined, createdAt: string): Invoice {
  return {
    id,
    seq,
    number: formatNumber(seq, date),
    date,
    client: { name: "", address: "" },
    kind: "domaca",
    currency: "BAM",
    items: [],
    paymentTermDays: 0,
    totals: { netMinor: 0, vatMinor: 0, grossMinor: 0, whtMinor: 0, payableMinor: 0, bamMinor: 0 },
    amountBamMinor: 0,
    state: "Izdata",
    paymentStatus: "Nije plaćena",
    idempotencyKey: key,
    imported: false,
    reviewed: false,
    createdAt,
  };
}

async function renderAndUpload(
  deps: ReturnType<typeof resolve>,
  invoice: Invoice,
): Promise<Invoice> {
  const bytes = await deps.renderPdf(invoice);
  const { fileId } = await deps.store.uploadPdf({
    invoiceId: invoice.id,
    year: Number(invoice.date.slice(0, 4)),
    fileName: invoicePdfFileName(invoice.client.name, invoice.number),
    bytes,
    existingFileId: invoice.pdfFileId,
  });
  return deps.store.updateInvoice({ ...invoice, pdfFileId: fileId });
}

/** True when the row was written; false when the store refused it because its number is taken. */
async function tryAppend(store: Store, invoice: Invoice): Promise<boolean> {
  try {
    await store.appendInvoice(invoice);
    return true;
  } catch (e) {
    if (e instanceof StoreError && e.code === "conflict") return false;
    throw e;
  }
}

/** The row for `invoice` plus whether an earlier row already holds its Seq. */
function earlierRowWithSameSeq(rows: Invoice[], invoice: Invoice): Invoice | undefined {
  for (const row of rows) {
    if (row.id === invoice.id) return undefined;
    if (row.seq === invoice.seq) return row;
  }
  return undefined;
}

export async function createInvoice(depsIn: InvoiceDeps, raw: InvoiceInputRaw): ServiceResult<CreateOutcome> {
  const deps = resolve(depsIn);
  const parsed = parseInput(raw);
  if (!parsed.ok) return parsed;
  const input = parsed.value;

  let rows = await deps.store.listInvoices();
  if (rows.length === 0) return err(EMPTY_REGISTER);

  const key = input.idempotencyKey?.trim() || undefined;
  if (key) {
    const existing = rows.find((r) => r.idempotencyKey === key);
    if (existing) return ok({ invoice: existing });
  }

  const chosen = input.seq;
  const holder = (seq: number) => rows.find((r) => r.seq === seq);
  const taken = (seq: number, row: Invoice): ServiceError =>
    validationError({ seq: `Broj ${formatNumber(seq, input.date)} je zauzet: već postoji faktura ${row.number}.` });
  if (chosen !== undefined) {
    const row = holder(chosen);
    if (row) return err(taken(chosen, row));
  }

  let reserved: Invoice | undefined;
  for (let attempt = 0; attempt < 2 && !reserved; attempt++) {
    const seq = chosen ?? nextSeq(rows);
    const candidate = applyInput(
      newInvoiceShell(deps.newId(), seq, input.date, key, deps.now().toISOString()),
      input,
    );
    // A store that enforces unique numbers refuses the append outright; one that
    // does not (memory) accepts it and the re-read below finds the earlier holder.
    const appended = await tryAppend(deps.store, candidate);
    rows = await deps.store.listInvoices();
    const earlier = appended
      ? earlierRowWithSameSeq(rows, candidate)
      : rows.find((row) => row.seq === candidate.seq);
    if (appended && !earlier) {
      reserved = candidate;
      break;
    }
    if (appended) {
      try {
        await deps.store.deleteInvoiceRow(candidate.id);
      } catch (e) {
        // The row could not be removed, so cancel it instead: a live duplicate number is worse.
        await deps.store
          .updateInvoice({ ...candidate, state: "Stornirana", amountBamMinor: 0, importNote: "Poništeno: broj je u međuvremenu zauzet" })
          .catch(() => undefined);
        return err({ code: "conflict", message: `Broj fakture je zauzet, a red nije uklonjen: ${errorMessage(e)}. Pokušajte ponovo.` });
      }
    }
    if (key && earlier?.idempotencyKey === key) return ok({ invoice: earlier });
    rows = await deps.store.listInvoices();
    if (chosen !== undefined) {
      const row = holder(chosen);
      return err(row ? taken(chosen, row) : { code: "conflict", message: "Broj fakture je u međuvremenu zauzet. Pokušajte ponovo." });
    }
  }
  if (!reserved) {
    return err({
      code: "conflict",
      message: "Broj fakture je u međuvremenu zauzet. Pokušajte ponovo.",
    });
  }

  try {
    return ok({ invoice: await renderAndUpload(deps, reserved) });
  } catch (e) {
    return ok({ invoice: reserved, pdfError: errorMessage(e) });
  }
}

/** Renders the invoice exactly as it would be created, with the predicted number, without writing anything. */
export async function previewInvoice(depsIn: InvoiceDeps, raw: InvoiceInputRaw): ServiceResult<Uint8Array> {
  const deps = resolve(depsIn);
  const parsed = parseInput(raw);
  if (!parsed.ok) return parsed;
  const seq = parsed.value.seq ?? nextSeq(await deps.store.listInvoices());
  const invoice = applyInput(newInvoiceShell("preview", seq, parsed.value.date, undefined, deps.now().toISOString()), parsed.value);
  return ok(await deps.renderPdf(invoice));
}

/** Content edit while Izdata: same Seq and number, date only within the same month and year, PDF replaced in place. */
export async function editInvoice(depsIn: InvoiceDeps, id: string, raw: InvoiceInputRaw): ServiceResult<CreateOutcome> {
  const deps = resolve(depsIn);
  const current = await deps.store.getInvoice(id);
  if (!current) return err(notFound());
  const editable = canEdit(current.state);
  if (!editable.ok) return err(editable.error);

  const parsed = parseInput(raw);
  if (!parsed.ok) return parsed;
  const dateOk = validateEditDate(current.date, parsed.value.date);
  if (!dateOk.ok) return err(validationError({ date: dateOk.error.message }));

  const updated = applyInput(current, parsed.value);
  updated.number = formatNumber(updated.seq, updated.date);
  await deps.store.updateInvoice(updated);
  try {
    return ok({ invoice: await renderAndUpload(deps, updated) });
  } catch (e) {
    return ok({ invoice: updated, pdfError: errorMessage(e) });
  }
}

/** Re-renders and uploads the PDF under the invoice's existing number (after a failed upload or to replace the file). */
export async function regeneratePdf(depsIn: InvoiceDeps, id: string): ServiceResult<Invoice> {
  const deps = resolve(depsIn);
  const current = await deps.store.getInvoice(id);
  if (!current) return err(notFound());
  if (current.imported) {
    return err({
      code: "imported",
      message: "Uvezena faktura iz stare evidencije nema PDF u aplikaciji; original je u staroj arhivi.",
    });
  }
  try {
    return ok(await renderAndUpload(deps, current));
  } catch (e) {
    return err({ code: "conflict", message: `PDF nije spremljen: ${errorMessage(e)}` });
  }
}

async function transition(
  deps: InvoiceDeps,
  id: string,
  guard: (invoice: Invoice) => Result<true, { message: string; code: ServiceError["code"] }>,
  change: (invoice: Invoice) => Invoice,
): ServiceResult<Invoice> {
  const current = await deps.store.getInvoice(id);
  if (!current) return err(notFound());
  const allowed = guard(current);
  if (!allowed.ok) return err({ code: allowed.error.code, message: allowed.error.message } as ServiceError);
  return ok(await deps.store.updateInvoice(change(current)));
}

export function markSent(deps: InvoiceDeps, id: string): ServiceResult<Invoice> {
  return transition(deps, id, (i) => canSend(i.state), (i) => ({ ...i, state: "Poslana" }));
}

/** Keeps the row and its number; the amount leaves the register totals. */
export function stornoInvoice(deps: InvoiceDeps, id: string): ServiceResult<Invoice> {
  return transition(
    deps,
    id,
    (i) => canStorno(i.state),
    (i) => ({ ...i, state: "Stornirana", amountBamMinor: 0 }),
  );
}

export function setPaymentStatus(deps: InvoiceDeps, id: string, status: PaymentStatus): ServiceResult<Invoice> {
  return transition(deps, id, (i) => canSetPayment(i.state), (i) => ({ ...i, paymentStatus: status }));
}

/** BF is register-only data: no PDF is rendered. */
export function setBf(deps: InvoiceDeps, id: string, bf: string): ServiceResult<Invoice> {
  const value = bf.trim() || undefined;
  return transition(deps, id, (i) => canSetBf(i.state), (i) => ({ ...i, bf: value }));
}

/** Marks whether the scan with the fiscal receipt is on Google Drive; register-only, no PDF is rendered. */
export function setFiscalScan(deps: InvoiceDeps, id: string, value: boolean): ServiceResult<Invoice> {
  return transition(deps, id, () => ok(true), (i) => ({ ...i, fiscalScan: value || undefined }));
}

/** Marks whether the invoice was handed over to the client with the fiscal receipt; register-only, no PDF is rendered. */
export function setHandedOver(deps: InvoiceDeps, id: string, value: boolean): ServiceResult<Invoice> {
  return transition(deps, id, () => ok(true), (i) => ({ ...i, handedOver: value || undefined }));
}

/**
 * Assigns the invoice to an Obračun partner, whose card then shows its BAM
 * amount as an uplata; `undefined` takes it off. Register-only, no PDF is rendered.
 */
export async function setInvoicePartner(deps: InvoiceDeps, id: string, partnerId: string | undefined): ServiceResult<Invoice> {
  if (partnerId && !(await deps.store.listPartners()).some((p) => p.id === partnerId)) {
    return err({ code: "not_found", message: "Partner nije pronađen." });
  }
  return transition(deps, id, () => ok(true), (i) => ({ ...i, partnerId }));
}

/** Removes the invoice and its PDF from the register; its number becomes free again. */
export async function deleteInvoice(deps: InvoiceDeps, id: string): ServiceResult<{ number: string }> {
  const current = await deps.store.getInvoice(id);
  if (!current) return err(notFound());
  await deps.store.deleteInvoiceRow(id);
  return ok({ number: current.number });
}

/** "Provjereno" on an imported row that the import flagged; the note stays for reference. */
export function markReviewed(deps: InvoiceDeps, id: string): ServiceResult<Invoice> {
  return transition(deps, id, () => ok(true), (i) => ({ ...i, reviewed: true }));
}
