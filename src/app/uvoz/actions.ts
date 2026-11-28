"use server";

import { z } from "zod";
import type { ImportRow, ImportRowError, SourceRow } from "@/import/normalize";
import { MAX_UPLOAD_BYTES, commitImport, previewImport } from "@/services/import";
import { logActivity } from "@/services/activity";
import { storeForRequest } from "../withStore";

export type UvozState =
  | { phase: "idle" }
  | {
      phase: "preview";
      fileName: string;
      rows: ImportRow[];
      errors: ImportRowError[];
      /** The parsed source rows, serialized so the commit form can post them back. */
      rowsJson: string;
      registerEmpty: boolean;
    }
  | { phase: "done"; invoices: number; clients: number }
  | { phase: "error"; message: string };

const cell = z.union([z.string(), z.number(), z.null()]);
const sourceRowsSchema = z.array(
  z.object({ year: z.number().int(), row: z.number().int(), client: cell, number: cell, amount: cell }),
);

export async function previewAction(_prev: UvozState, formData: FormData): Promise<UvozState> {
  const store = await storeForRequest();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { phase: "error", message: "Odaberite datoteku Brojevi faktura.xlsx." };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { phase: "error", message: `Datoteka je veća od ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.` };
  }

  const result = previewImport(new Uint8Array(await file.arrayBuffer()));
  if (!result.ok) return { phase: "error", message: result.error.message };

  const registerEmpty = (await store.listInvoices()).length === 0;
  return {
    phase: "preview",
    fileName: file.name,
    rows: result.value.rows,
    errors: result.value.errors,
    rowsJson: JSON.stringify(result.value.source),
    registerEmpty,
  };
}

export async function commitAction(_prev: UvozState, formData: FormData): Promise<UvozState> {
  const store = await storeForRequest();

  let source: SourceRow[];
  try {
    source = sourceRowsSchema.parse(JSON.parse(String(formData.get("rows") ?? "")));
  } catch {
    return { phase: "error", message: "Pregled uvoza nije ispravan. Učitajte datoteku ponovo." };
  }

  const result = await commitImport(store, source);
  if (!result.ok) return { phase: "error", message: result.error.message };
  await logActivity(
    { store },
    { area: "uvoz", action: "Uvezena historija faktura", detail: `${result.value.invoices} faktura, ${result.value.clients} novih klijenata` },
  );
  return { phase: "done", invoices: result.value.invoices, clients: result.value.clients };
}
