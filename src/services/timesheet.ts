/**
 * Sihterica on top of a `Store`. Every operation names whose sheet it is
 * (`ownerId`); `ownerFor` decides that from who is asking, so a non-admin can
 * only ever reach their own rows. The same functions serve the web page and
 * the Claude Code agent.
 */
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import {
  CURRENCIES,
  isValidDate,
  MAX_HOURS_PER_ENTRY,
  monthOf,
  MONTH_RE,
  monthTotals,
  type AgentToken,
  type EntrySource,
  type HourlyRate,
  type MonthTotals,
  type TimeEntry,
  type TimesheetSettings,
} from "@/domain/timesheet";
import { err, ok, type Result } from "@/domain/types";
import { hasAccess, type User } from "@/domain/users";
import { parseRecordOfWork, RecordOfWorkError } from "@/import/recordOfWork";
import type { Store } from "@/store/types";
import { fieldErrorsOf, validationError, type ServiceError } from "./errors";

export interface TimesheetDeps {
  store: Store;
  now?: () => Date;
  newId?: () => string;
}

const nowOf = (deps: TimesheetDeps) => (deps.now ?? (() => new Date()))();
const newIdOf = (deps: TimesheetDeps) => (deps.newId ?? (() => crypto.randomUUID()))();

const notFound: ServiceError = { code: "not_found", message: "Red nije pronađen." };

/** Whose sheet the actor works on: anyone's for the admin, otherwise their own. */
export function ownerFor(actor: Pick<User, "id" | "role">, requested?: string): string {
  return actor.role === "admin" && requested ? requested : actor.id;
}

const entrySchema = z.object({
  date: z.string().trim().refine(isValidDate, "Unesite ispravan datum."),
  hours: z.coerce
    .number({ message: "Unesite broj sati." })
    .gt(0, "Sati moraju biti veći od 0.")
    .max(MAX_HOURS_PER_ENTRY, `Najviše ${MAX_HOURS_PER_ENTRY} sata u jednom redu.`)
    .transform((h) => Math.round(h * 100) / 100),
  activity: z.string().trim().max(4000, "Opis je predug."),
});

export type EntryInput = { date: string; hours: number | string; activity: string };

/** Hours typed the local way, "7,5", are read as 7.5. */
const normalizeHours = (h: number | string) => (typeof h === "string" ? h.trim().replace(",", ".") : h);

/** Adds a row, or changes one when `id` is given; the row must belong to `ownerId`. */
export async function saveEntry(
  deps: TimesheetDeps,
  ownerId: string,
  input: EntryInput,
  options: { id?: string; source: EntrySource },
): Promise<Result<TimeEntry, ServiceError>> {
  const parsed = entrySchema.safeParse({ ...input, hours: normalizeHours(input.hours) });
  if (!parsed.success) return err(validationError(fieldErrorsOf(parsed.error)));
  const at = nowOf(deps).toISOString();
  if (options.id) {
    const before = await deps.store.getTimeEntry(options.id);
    if (!before || before.userId !== ownerId) return err(notFound);
    return ok(await deps.store.saveTimeEntry({ ...before, ...parsed.data, updatedAt: at }));
  }
  const entry: TimeEntry = { id: newIdOf(deps), userId: ownerId, ...parsed.data, source: options.source, createdAt: at, updatedAt: at };
  return ok(await deps.store.saveTimeEntry(entry));
}

export async function deleteEntry(deps: TimesheetDeps, ownerId: string, id: string): Promise<Result<TimeEntry, ServiceError>> {
  const entry = await deps.store.getTimeEntry(id);
  if (!entry || entry.userId !== ownerId) return err(notFound);
  await deps.store.deleteTimeEntry(id);
  return ok(entry);
}

export interface MonthSheet {
  month: string;
  entries: TimeEntry[];
  rates: HourlyRate[];
  totals: MonthTotals;
}

export async function monthSheet(store: Store, ownerId: string, month: string): Promise<MonthSheet> {
  const [entries, settings] = await Promise.all([store.listTimeEntries(ownerId, month), store.getTimesheetSettings(ownerId)]);
  return { month, entries, rates: settings.rates, totals: monthTotals(entries, settings.rates) };
}

export interface AllTimeTotals extends MonthTotals {
  /** First day with a row, if any. */
  from?: string;
}

/** Hours and amounts over every row the person has, each row at the rate of its day. */
export async function allTimeTotals(store: Store, ownerId: string): Promise<AllTimeTotals> {
  const [entries, settings] = await Promise.all([store.listTimeEntries(ownerId), store.getTimesheetSettings(ownerId)]);
  const from = entries.reduce<string | undefined>((min, e) => (!min || e.date < min ? e.date : min), undefined);
  return { ...monthTotals(entries, settings.rates), from };
}

/** Months to show as sheets: those with rows, plus the current month and the one asked for. */
export async function sheetMonths(store: Store, ownerId: string, today: string, requested?: string): Promise<string[]> {
  const months = new Set(await store.listTimeEntryMonths(ownerId));
  months.add(monthOf(today));
  if (requested && MONTH_RE.test(requested)) months.add(requested);
  return [...months].sort();
}

/** Vercel rejects request bodies above 4.5 MB. */
export const MAX_IMPORT_BYTES = 4 * 1024 * 1024;

export interface ImportResult {
  months: string[];
  rows: number;
  skippedSheets: string[];
}

/** Every month in the file replaces that month in the owner's sheet; other months stay as they are. */
export async function importWorkbook(
  deps: TimesheetDeps,
  ownerId: string,
  file: { name: string; bytes: Uint8Array } | undefined,
): Promise<Result<ImportResult, ServiceError>> {
  if (!file || file.bytes.byteLength === 0) return err(validationError({ file: "Odaberite Excel fajl." }));
  if (file.bytes.byteLength > MAX_IMPORT_BYTES) return err(validationError({ file: "Fajl je veći od 4 MB." }));
  if (!/\.(xlsx|xlsm|xls|ods)$/i.test(file.name)) return err(validationError({ file: "Dozvoljeni su Excel fajlovi (.xlsx, .xls)." }));
  let parsed;
  try {
    parsed = parseRecordOfWork(file.bytes);
  } catch (e) {
    if (e instanceof RecordOfWorkError) return err(validationError({ file: e.message }));
    throw e;
  }
  const base = nowOf(deps).getTime();
  // Rows keep the file's order within a day.
  const entries: TimeEntry[] = parsed.rows.map((r, i) => {
    const at = new Date(base + i).toISOString();
    return { id: newIdOf(deps), userId: ownerId, ...r, source: "import", createdAt: at, updatedAt: at };
  });
  await deps.store.replaceTimeEntries(ownerId, parsed.months, entries);
  return ok({ months: parsed.months, rows: entries.length, skippedSheets: parsed.skippedSheets });
}

const rateSchema = z.object({
  from: z.string().trim().refine(isValidDate, "Unesite ispravan datum."),
  rate: z.coerce
    .number({ message: "Unesite satnicu." })
    .positive("Satnica mora biti veća od 0.")
    .max(100000, "Satnica je prevelika."),
  currency: z.enum(CURRENCIES, { message: "Odaberite valutu." }),
});

/** Sets the satnica from a day on; a rate already starting that day is replaced. */
export async function setRate(
  deps: TimesheetDeps,
  ownerId: string,
  input: { from: string; rate: string | number; currency: string },
): Promise<Result<TimesheetSettings, ServiceError>> {
  const parsed = rateSchema.safeParse({ ...input, rate: normalizeHours(input.rate) });
  if (!parsed.success) return err(validationError(fieldErrorsOf(parsed.error)));
  const settings = await deps.store.getTimesheetSettings(ownerId);
  const rate: HourlyRate = { from: parsed.data.from, rateMinor: Math.round(parsed.data.rate * 100), currency: parsed.data.currency };
  const rates = [...settings.rates.filter((r) => r.from !== rate.from), rate].sort((a, b) => a.from.localeCompare(b.from));
  return ok(await deps.store.saveTimesheetSettings({ userId: ownerId, rates }));
}

export async function removeRate(deps: TimesheetDeps, ownerId: string, from: string): Promise<TimesheetSettings> {
  const settings = await deps.store.getTimesheetSettings(ownerId);
  return deps.store.saveTimesheetSettings({ userId: ownerId, rates: settings.rates.filter((r) => r.from !== from) });
}

// ---- Claude Code tokens ----

const TOKEN_PREFIX = "nfd_";

export const hashToken = (token: string): string => createHash("sha256").update(token, "utf8").digest("base64url");

/** A new token for the user; the plain token is returned once and never stored. */
export async function createAgentToken(
  deps: TimesheetDeps,
  user: User,
  name: string,
): Promise<Result<{ token: string; record: AgentToken }, ServiceError>> {
  if (!hasAccess(user, "timesheet")) return err({ code: "conflict", message: "Claude Code upisuje u Timesheet, a za njega nemate pristup." });
  const label = name.trim().slice(0, 60) || "Claude Code";
  const token = TOKEN_PREFIX + randomBytes(32).toString("base64url");
  const record: AgentToken = {
    id: newIdOf(deps),
    userId: user.id,
    name: label,
    hash: hashToken(token),
    prefix: token.slice(0, TOKEN_PREFIX.length + 6),
    createdAt: nowOf(deps).toISOString(),
  };
  await deps.store.saveAgentToken(record);
  return ok({ token, record });
}

export async function revokeAgentToken(deps: TimesheetDeps, userId: string, id: string): Promise<Result<AgentToken, ServiceError>> {
  const token = (await deps.store.listAgentTokens(userId)).find((t) => t.id === id);
  if (!token) return err({ code: "not_found", message: "Token nije pronađen." });
  await deps.store.deleteAgentToken(id);
  return ok(token);
}

/** How often the last-used time is written; every call would be a write per tool call. */
const TOUCH_EVERY_MS = 60 * 60 * 1000;

/**
 * The user behind a bearer token, or undefined when the token is unknown, the
 * user is gone or deactivated, or no longer has the Timesheet.
 */
export async function authenticateAgent(deps: TimesheetDeps, token: string | undefined): Promise<User | undefined> {
  if (!token || !token.startsWith(TOKEN_PREFIX) || token.length > 200) return undefined;
  const record = await deps.store.findAgentToken(hashToken(token));
  if (!record) return undefined;
  const user = await deps.store.getUser(record.userId);
  if (!user || !user.active || !hasAccess(user, "timesheet")) return undefined;
  const now = nowOf(deps);
  if (!record.lastUsedAt || now.getTime() - Date.parse(record.lastUsedAt) > TOUCH_EVERY_MS) {
    await deps.store.saveAgentToken({ ...record, lastUsedAt: now.toISOString() });
  }
  return user;
}
