/**
 * Reads the old register workbook with SheetJS. Only sheets named
 * `<YYYY> godina` are used; every other sheet (e.g. "Uplate") is ignored.
 * Columns: A client name, B invoice number, C amount. Every row is returned
 * with its sheet row number; deciding what is data is the normalizer's job.
 */
import * as XLSX from "xlsx";
import type { SourceRow } from "./normalize";

const YEAR_SHEET_RE = /^(\d{4}) godina$/;

export class WorkbookReadError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "WorkbookReadError";
  }
}

export interface YearSheet {
  name: string;
  year: number;
}

export interface ParsedWorkbook {
  /** Year sheets found, in workbook order; empty when the file is not the register. */
  sheets: YearSheet[];
  /** Rows of every year sheet, in sheet order, blank rows included so row numbers stay true. */
  rows: SourceRow[];
}

/** Throws `WorkbookReadError` when the bytes are not a readable workbook. */
export function parseWorkbook(bytes: Uint8Array): ParsedWorkbook {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(bytes, { type: "array", cellFormula: false });
  } catch (cause) {
    throw new WorkbookReadError("Datoteku nije moguće pročitati kao Excel radnu knjigu.", { cause });
  }

  const sheets = workbook.SheetNames.flatMap((name) => {
    const m = YEAR_SHEET_RE.exec(name);
    return m ? [{ name, year: Number(m[1]) }] : [];
  });

  const rows: SourceRow[] = [];
  for (const { name, year } of sheets) {
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[name], {
      header: 1,
      blankrows: true,
      defval: null,
      raw: true,
    });
    matrix.forEach((cells, i) => {
      rows.push({ year, row: i + 1, client: cells[0] ?? null, number: cells[1] ?? null, amount: cells[2] ?? null });
    });
  }
  return { sheets, rows };
}
