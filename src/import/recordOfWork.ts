/**
 * The "Record of work" workbook, both ways. Each sheet is one month: a title,
 * a "Period : dd.mm.yyyy - dd.mm.yyyy" line, then the table No. / Name and
 * Surname / Date / Hours / Activity with a Total row under it.
 *
 * Reading is forgiving about where the table sits and how the headers are
 * spelled (English or Bosnian, and the sheet's own "Acitivity"); writing
 * gives back exactly the layout the client gets.
 */
import * as XLSX from "xlsx";
import { formatDate, isValidDate, MAX_HOURS_PER_ENTRY, monthLabel, monthOf, monthRange, type TimeEntry } from "@/domain/timesheet";

export class RecordOfWorkError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "RecordOfWorkError";
  }
}

export interface ParsedRow {
  date: string;
  hours: number;
  activity: string;
}

export interface ParsedRecordOfWork {
  rows: ParsedRow[];
  /** Months the file covers, `YYYY-MM`, oldest first. */
  months: string[];
  /** Sheets read, and the ones skipped because they hold no table. */
  sheets: { name: string; rows: number }[];
  skippedSheets: string[];
}

const DATE_HEADER = /^(date|datum)$/i;
const HOURS_HEADER = /^(hours?|sati|sat|broj sati)$/i;
const ACTIVITY_HEADER = /^(ac(t|i)i?vity|acitivity|activities|aktivnost|aktivnosti|opis|description|rad|posao)$/i;
const TOTAL_ROW = /^(total|ukupno|svega|suma)\b/i;
const HEADER_SCAN_ROWS = 30;
const MAX_ROWS = 500;

const pad = (n: number) => String(n).padStart(2, "0");

const cellText = (c: XLSX.CellObject | undefined): string => (c?.v === undefined || c.v === null ? "" : String(c.w ?? c.v).replace(/\s+/g, " ").trim());

/** A date cell as `YYYY-MM-DD`: an Excel date number, or text "dd/mm/yyyy", "dd.mm.yyyy" or "yyyy-mm-dd". */
function readDate(c: XLSX.CellObject | undefined): string | undefined {
  if (!c || c.v === undefined || c.v === null || c.v === "") return undefined;
  if (c.v instanceof Date) return `${c.v.getFullYear()}-${pad(c.v.getMonth() + 1)}-${pad(c.v.getDate())}`;
  if (typeof c.v === "number") {
    const d = XLSX.SSF.parse_date_code(c.v);
    return d ? `${d.y}-${pad(d.m)}-${pad(d.d)}` : undefined;
  }
  const text = String(c.v).trim();
  const dmy = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})\.?$/.exec(text);
  if (dmy) return `${dmy[3]}-${pad(Number(dmy[2]))}-${pad(Number(dmy[1]))}`;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  return iso ? text : undefined;
}

/** Hours as a number: 4, "4", "4,5", "7:30". */
function readHours(c: XLSX.CellObject | undefined): number | undefined {
  if (!c || c.v === undefined || c.v === null || c.v === "") return undefined;
  if (typeof c.v === "number") {
    // A time-formatted cell holds a fraction of a day.
    const format = typeof c.z === "string" ? c.z : "";
    return format && XLSX.SSF.is_date(format) && c.v < 1 ? Math.round(c.v * 24 * 100) / 100 : c.v;
  }
  const text = String(c.v).trim();
  const time = /^(\d{1,2}):([0-5]\d)$/.exec(text);
  if (time) return Number(time[1]) + Number(time[2]) / 60;
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) ? n : undefined;
}

function parseSheet(name: string, ws: XLSX.WorkSheet): ParsedRow[] | undefined {
  if (!ws["!ref"]) return undefined;
  const range = XLSX.utils.decode_range(ws["!ref"]);
  const at = (r: number, c: number) => ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;

  let header: { row: number; date: number; hours: number; activity?: number } | undefined;
  for (let r = range.s.r; r <= Math.min(range.e.r, range.s.r + HEADER_SCAN_ROWS) && !header; r++) {
    let date = -1;
    let hours = -1;
    let activity: number | undefined;
    for (let c = range.s.c; c <= range.e.c; c++) {
      const text = cellText(at(r, c));
      if (DATE_HEADER.test(text)) date = c;
      else if (HOURS_HEADER.test(text)) hours = c;
      else if (ACTIVITY_HEADER.test(text)) activity = c;
    }
    if (date >= 0 && hours >= 0) header = { row: r, date, hours, activity };
  }
  if (!header) return undefined;

  const rows: ParsedRow[] = [];
  for (let r = header.row + 1; r <= Math.min(range.e.r, header.row + MAX_ROWS); r++) {
    const first = [...Array(range.e.c - range.s.c + 1).keys()].map((i) => cellText(at(r, range.s.c + i))).find(Boolean) ?? "";
    if (TOTAL_ROW.test(first)) break;
    const dateCell = at(r, header.date);
    const hoursCell = at(r, header.hours);
    const activity = header.activity === undefined ? "" : cellText(at(r, header.activity));
    const date = readDate(dateCell);
    const hours = readHours(hoursCell);
    // Numbered rows the template leaves empty.
    if (!date && hours === undefined && !activity) continue;
    const where = `List „${name}“, red ${r + 1}`;
    if (!date || !isValidDate(date)) throw new RecordOfWorkError(`${where}: datum „${cellText(dateCell)}“ nije ispravan.`);
    if (hours === undefined || !(hours > 0) || hours > MAX_HOURS_PER_ENTRY) {
      throw new RecordOfWorkError(`${where}: sati „${cellText(hoursCell)}“ moraju biti između 0 i ${MAX_HOURS_PER_ENTRY}.`);
    }
    rows.push({ date, hours: Math.round(hours * 100) / 100, activity });
  }
  return rows;
}

/** Throws `RecordOfWorkError` when the file is not a workbook or no sheet holds the table. */
export function parseRecordOfWork(bytes: Uint8Array): ParsedRecordOfWork {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(bytes, { type: "array", cellNF: true, cellFormula: false, cellDates: false });
  } catch (cause) {
    throw new RecordOfWorkError("Fajl nije moguće pročitati kao Excel tabelu.", { cause });
  }
  const result: ParsedRecordOfWork = { rows: [], months: [], sheets: [], skippedSheets: [] };
  for (const name of wb.SheetNames) {
    const hidden = wb.Workbook?.Sheets?.find((s) => s.name === name)?.Hidden;
    const rows = hidden ? undefined : parseSheet(name, wb.Sheets[name]);
    if (!rows) {
      result.skippedSheets.push(name);
      continue;
    }
    result.sheets.push({ name, rows: rows.length });
    result.rows.push(...rows);
  }
  if (result.sheets.length === 0) {
    throw new RecordOfWorkError("U fajlu nije pronađena tabela sa kolonama Date i Hours (Datum i Sati).");
  }
  result.months = [...new Set(result.rows.map((r) => monthOf(r.date)))].sort();
  return result;
}

/** Rows the template has per sheet; a busier month gets more. */
const TEMPLATE_ROWS = 25;

/**
 * One sheet per month, in the client's layout. A month's period starts on its
 * first day, except the person's first month, which starts on their first
 * day of work (as in the original file).
 */
export function buildRecordOfWork(input: { name: string; entries: TimeEntry[]; months: string[]; firstWorkDay?: string }): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const month of [...input.months].sort()) {
    const entries = input.entries.filter((e) => monthOf(e.date) === month);
    const { from, to } = monthRange(month);
    const start = input.firstWorkDay && monthOf(input.firstWorkDay) === month && input.firstWorkDay > from ? input.firstWorkDay : from;
    const count = Math.max(TEMPLATE_ROWS, entries.length);

    const aoa: (string | number | null)[][] = [
      [],
      ["Record of work "],
      [],
      [`Period : ${formatDate(start)} - ${formatDate(to)}`],
      [],
      [],
      ["No.", "Name and Surname", "Date", "Hours", "Acitivity"],
    ];
    for (let i = 0; i < count; i++) {
      const e = entries[i];
      aoa.push(e ? [i + 1, input.name, null, e.hours, e.activity] : [i + 1]);
    }
    const totalRow = aoa.length;
    aoa.push(["Total", null, null, entries.reduce((s, e) => s + e.hours, 0)]);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    // Real date cells, shown the way the template shows them.
    entries.forEach((e, i) => {
      const [y, m, d] = e.date.split("-").map(Number);
      ws[XLSX.utils.encode_cell({ r: 7 + i, c: 2 })] = { t: "n", v: (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000, z: "dd/mm/yyyy" };
    });
    ws[XLSX.utils.encode_cell({ r: totalRow, c: 3 })].f = `SUM(D8:D${totalRow})`;
    ws["!merges"] = [XLSX.utils.decode_range("A2:E2"), XLSX.utils.decode_range("A4:E4"), XLSX.utils.decode_range(`A${totalRow + 1}:C${totalRow + 1}`)];
    ws["!cols"] = [{ wch: 6 }, { wch: 18 }, { wch: 12 }, { wch: 8 }, { wch: 110 }];
    XLSX.utils.book_append_sheet(wb, ws, monthLabel(month));
  }
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}
