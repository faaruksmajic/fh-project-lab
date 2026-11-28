/**
 * History import: preview the old register workbook and write it into the
 * new register exactly once. The commit is allowed only while the register
 * is completely empty, so a second commit can never double the history.
 * Uploads over 5 MB are rejected before any parsing.
 */
import type { Client, DomainError, Result } from "@/domain/types";
import { err, ok } from "@/domain/types";
import {
  type ImportRow,
  type ImportRowError,
  type SourceRow,
  clientNameKey,
  normalizeRows,
  toInvoice,
} from "@/import/normalize";
import { WorkbookReadError, parseWorkbook } from "@/import/parseXlsx";
import { StoreError, type Store } from "@/store/types";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export type ImportErrorCode = "too_large" | "unreadable" | "no_year_sheets" | "register_not_empty" | "rows_with_errors";
export type ImportError = DomainError<ImportErrorCode>;

export interface ImportPreview {
  rows: ImportRow[];
  errors: ImportRowError[];
  /** The raw rows the preview was built from; `commitImport` accepts them back. */
  source: SourceRow[];
}

export interface ImportSummary {
  invoices: number;
  /** Client records created because no saved client had that name. */
  clients: number;
}

const tooLarge = (): ImportError => ({
  code: "too_large",
  message: `Datoteka je veća od ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`,
});

const registerNotEmpty = (): ImportError => ({
  code: "register_not_empty",
  message: "Evidencija već sadrži fakture; uvoz historije je moguć samo u praznu evidenciju.",
});

function readSource(bytes: Uint8Array): Result<SourceRow[], ImportError> {
  if (bytes.byteLength > MAX_UPLOAD_BYTES) return err(tooLarge());
  let parsed;
  try {
    parsed = parseWorkbook(bytes);
  } catch (e) {
    const message = e instanceof WorkbookReadError ? e.message : "Datoteku nije moguće pročitati.";
    return err({ code: "unreadable", message });
  }
  if (parsed.sheets.length === 0) {
    return err({ code: "no_year_sheets", message: 'U datoteci nema listova nazvanih "<godina> godina".' });
  }
  return ok(parsed.rows);
}

export function previewImport(bytes: Uint8Array): Result<ImportPreview, ImportError> {
  const source = readSource(bytes);
  if (!source.ok) return source;
  const { rows, errors } = normalizeRows(source.value);
  return ok({ rows, errors, source: source.value });
}

function newClient(name: string): Client {
  return {
    id: crypto.randomUUID(),
    name,
    address: "",
    kind: "domaca",
    currency: "BAM",
    paymentTermDays: 7,
    language: "bs",
  };
}

export async function commitImport(
  store: Store,
  input: Uint8Array | SourceRow[],
): Promise<Result<ImportSummary, ImportError>> {
  let source: SourceRow[];
  if (input instanceof Uint8Array) {
    const read = readSource(input);
    if (!read.ok) return read;
    source = read.value;
  } else {
    source = input;
  }

  const existing = await store.listInvoices();
  if (existing.length > 0) return err(registerNotEmpty());

  const { rows, errors } = normalizeRows(source);
  if (errors.length > 0) {
    // A row whose number cannot be read might hold the highest number used so far;
    // importing without it would let the next invoice reuse that number.
    return err({
      code: "rows_with_errors",
      message: `Uvoz nije moguć dok ${errors.length === 1 ? "jedan red ima" : `${errors.length} redova ima`} neispravan broj fakture. Ispravi ih u Excelu i ponovo učitaj datoteku.`,
    });
  }

  const clientsByKey = new Map<string, Client>();
  for (const c of await store.listClients()) clientsByKey.set(clientNameKey(c.name), c);
  const newClients: Client[] = [];
  for (const name of new Set(rows.map((r) => r.clientName))) {
    const key = clientNameKey(name);
    if (clientsByKey.has(key)) continue;
    const client = newClient(name);
    clientsByKey.set(key, client);
    newClients.push(client);
  }

  const createdAt = new Date().toISOString();
  const invoices = rows.map((row) =>
    toInvoice(row, {
      id: crypto.randomUUID(),
      clientId: clientsByKey.get(clientNameKey(row.clientName))?.id,
      createdAt,
    }),
  );
  // The store writes clients and rows in one transaction and checks the register
  // again inside it, so two commits racing past the check above cannot both land.
  try {
    await store.importHistory({ clients: newClients, invoices });
  } catch (e) {
    if (e instanceof StoreError && e.code === "conflict") return err(registerNotEmpty());
    throw e;
  }
  return ok({ invoices: invoices.length, clients: newClients.length });
}
