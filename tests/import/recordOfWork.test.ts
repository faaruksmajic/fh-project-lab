import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import type { TimeEntry } from "@/domain/timesheet";
import { buildRecordOfWork, parseRecordOfWork, RecordOfWorkError } from "@/import/recordOfWork";

/** A workbook in the client's template: title, period, header on row 7, numbered rows, Total. */
function template(sheets: Record<string, (string | number | null)[][]>, dateAsText = false): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    const aoa: (string | number | null)[][] = [[], ["Record of work "], [], ["Period : 01.11.2026 - 30.11.2026"], [], [], ["No.", "Name and Surname", "Date", "Hours", "Acitivity"]];
    rows.forEach((r, i) => aoa.push([i + 1, null, ...r]));
    for (let i = rows.length; i < 25; i++) aoa.push([i + 1]);
    aoa.push(["Total", null, null, 0]);
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    if (!dateAsText) {
      rows.forEach((r, i) => {
        const [d, m, y] = String(r[0]).split("/").map(Number);
        ws[XLSX.utils.encode_cell({ r: 7 + i, c: 2 })] = { t: "n", v: (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000, z: "dd/mm/yyyy" };
      });
    }
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

describe("reading the Record of work", () => {
  it("reads every sheet's rows, skips the template's empty numbered rows and stops at Total", () => {
    const parsed = parseRecordOfWork(
      template({
        "Oktobar 2026": [["26/10/2026", 4, "Intro call (10:00)"]],
        "Novembar 2026": [
          ["02/11/2026", 6, "Daily Standup (11:30); Sign up testing"],
          ["03/11/2026", 4.5, "Onboarding testing"],
        ],
      }),
    );
    expect(parsed.months).toEqual(["2026-10", "2026-11"]);
    expect(parsed.sheets).toEqual([
      { name: "Oktobar 2026", rows: 1 },
      { name: "Novembar 2026", rows: 2 },
    ]);
    expect(parsed.rows).toEqual([
      { date: "2026-10-26", hours: 4, activity: "Intro call (10:00)" },
      { date: "2026-11-02", hours: 6, activity: "Daily Standup (11:30); Sign up testing" },
      { date: "2026-11-03", hours: 4.5, activity: "Onboarding testing" },
    ]);
  });

  it("accepts dates typed as text and hours typed the local way", () => {
    const parsed = parseRecordOfWork(template({ List: [["05/11/2026", "7,5", "Rad"]] }, true));
    expect(parsed.rows).toEqual([{ date: "2026-11-05", hours: 7.5, activity: "Rad" }]);
  });

  it("names the sheet and row of a bad cell", () => {
    expect(() => parseRecordOfWork(template({ Nov: [["31/11/2026", 4, "x"]] }, true))).toThrow(/Nov.*red 8.*datum/);
    expect(() => parseRecordOfWork(template({ Nov: [["02/11/2026", 30, "x"]] }))).toThrow(/sati/);
  });

  it("refuses a file without the table, and bytes that are not a workbook", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["nešto"], ["drugo"]]), "A");
    expect(() => parseRecordOfWork(new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer))).toThrow(RecordOfWorkError);
    expect(() => parseRecordOfWork(new Uint8Array([1, 2, 3]))).toThrow(RecordOfWorkError);
  });
});

describe("writing the Record of work", () => {
  const entry = (date: string, hours: number, activity: string): TimeEntry => ({
    id: date,
    userId: "u",
    date,
    hours,
    activity,
    source: "web",
    createdAt: "",
    updatedAt: "",
  });

  it("writes one sheet per month in the template's layout and reads back the same rows", () => {
    const entries = [entry("2026-10-26", 4, "Intro call"), entry("2026-11-02", 6, "Daily"), entry("2026-11-03", 5.5, "Testing")];
    const bytes = buildRecordOfWork({ name: "Amra Hodžić", entries, months: ["2026-11", "2026-10"], firstWorkDay: "2026-10-26" });

    const wb = XLSX.read(bytes, { type: "array" });
    expect(wb.SheetNames).toEqual(["Oktobar 2026", "Novembar 2026"]);
    const nov = wb.Sheets["Novembar 2026"];
    expect(nov.A2.v).toBe("Record of work ");
    expect(nov.A4.v).toBe("Period : 01.11.2026 - 30.11.2026");
    expect(wb.Sheets["Oktobar 2026"].A4.v).toBe("Period : 26.10.2026 - 31.10.2026");
    expect([nov.A7.v, nov.B7.v, nov.C7.v, nov.D7.v, nov.E7.v]).toEqual(["No.", "Name and Surname", "Date", "Hours", "Acitivity"]);
    expect(nov.B8.v).toBe("Amra Hodžić");
    expect(nov.A33.v).toBe("Total");
    expect(nov.D33).toMatchObject({ v: 11.5, f: "SUM(D8:D32)" });

    expect(parseRecordOfWork(bytes).rows).toEqual(entries.map(({ date, hours, activity }) => ({ date, hours, activity })));
  });

  it("grows past 25 rows for a busy month", () => {
    const entries = Array.from({ length: 30 }, (_, i) => entry(`2026-11-${String((i % 30) + 1).padStart(2, "0")}`, 1, `r${i}`));
    const ws = XLSX.read(buildRecordOfWork({ name: "X", entries, months: ["2026-11"] }), { type: "array" }).Sheets["Novembar 2026"];
    expect(ws.A38.v).toBe("Total");
    expect(ws.D38.f).toBe("SUM(D8:D37)");
  });
});
