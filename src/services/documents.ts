/**
 * Dokumenti on top of a `Store`: each person's folder. The files added here
 * are stored here; the contracts, sihterice and invoices are read from their
 * own sections, and only those the viewer may open there are shown.
 */
import { z } from "zod";
import { contractStatus, sortContracts, type ContractFile, type ContractPerson, type ContractStatus, type Contract } from "@/domain/contracts";
import { linkedRecord, sortDocuments, type PersonDocument } from "@/domain/documents";
import type { Partner } from "@/domain/partners";
import { monthOf, monthTotals, type MonthTotals } from "@/domain/timesheet";
import { err, ok, type Invoice, type Result } from "@/domain/types";
import { hasAccess, type User } from "@/domain/users";
import type { Store } from "@/store/types";
import { todayOf } from "./contracts";
import { fieldErrorsOf, validationError, type ServiceError } from "./errors";

export interface DocumentDeps {
  store: Store;
  newId?: () => string;
  now?: () => Date;
}

const newIdOf = (deps: DocumentDeps) => (deps.newId ?? (() => crypto.randomUUID()))();
const nowOf = (deps: DocumentDeps) => (deps.now ?? (() => new Date()))();

/** Vercel rejects request bodies above 4.5 MB. */
export const MAX_DOCUMENT_FILE_BYTES = 4 * 1024 * 1024;

export const ALLOWED_DOCUMENT_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];

/** What the viewer may see beside the files: each part follows the access of its own section. */
export interface Viewer {
  user: Pick<User, "id" | "name" | "role" | "access">;
}

const canSee = (viewer: Viewer, section: Parameters<typeof hasAccess>[1]) => hasAccess(viewer.user, section);

// ---- Folder list ----

export interface FolderRow extends ContractPerson {
  documents: number;
  /** Undefined when the viewer has no access to Ugovori. */
  contracts?: number;
  /** Newest document's date, `YYYY-MM-DD`. */
  lastDate?: string;
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "bs", { sensitivity: "base" });

export async function documentFolders(store: Store, viewer: Viewer): Promise<FolderRow[]> {
  const [people, documents, contracts] = await Promise.all([
    store.listContractPeople(),
    store.listPersonDocuments(),
    canSee(viewer, "ugovori") ? store.listContracts() : Promise.resolve(undefined),
  ]);
  return people.sort(byName).map((p) => {
    const own = documents.filter((d) => d.personId === p.id);
    const lastDate = own.reduce<string | undefined>((max, d) => {
      const day = d.date ?? d.createdAt.slice(0, 10);
      return !max || day > max ? day : max;
    }, undefined);
    return {
      ...p,
      documents: own.length,
      ...(contracts && { contracts: contracts.filter((c) => c.personId === p.id).length }),
      ...(lastDate && { lastDate }),
    };
  });
}

// ---- One folder ----

export interface FolderContract extends Contract {
  status: ContractStatus;
}

export interface FolderMonth extends MonthTotals {
  month: string;
  days: number;
}

export interface FolderTimesheet {
  user: { id: string; name: string };
  /** Newest first. */
  months: FolderMonth[];
  total: MonthTotals;
}

export type FolderInvoice = Pick<Invoice, "id" | "number" | "date" | "client" | "currency" | "amountBamMinor" | "state" | "paymentStatus" | "pdfFileId"> & {
  payableMinor: number;
};

export interface LinkOption {
  id: string;
  name: string;
}

export interface PersonFolder {
  person: ContractPerson;
  documents: PersonDocument[];
  /** Undefined when the viewer has no access to Ugovori. */
  contracts?: FolderContract[];
  /** The linked user's sihterice; undefined when nobody is linked or the viewer may not see them. */
  timesheet?: FolderTimesheet;
  /** The linked partner and the invoices assigned to them; undefined when nobody is linked or the viewer may not see Fakture. */
  partner?: { id: string; name: string; invoices: FolderInvoice[] };
  /** Who the person can be linked to; only for the admin, who alone manages links. */
  linkOptions?: { users: LinkOption[]; partners: LinkOption[]; userId?: string; partnerId?: string };
}

export async function personFolder(
  deps: { store: Store; rawStore: Store; now?: () => Date },
  viewer: Viewer,
  personId: string,
): Promise<PersonFolder | undefined> {
  const { store, rawStore } = deps;
  const person = (await store.listContractPeople()).find((p) => p.id === personId);
  if (!person) return undefined;
  const isAdmin = viewer.user.role === "admin";
  const today = todayOf((deps.now ?? (() => new Date()))());

  const [documents, contracts, users, partners] = await Promise.all([
    store.listPersonDocuments(person.id),
    canSee(viewer, "ugovori") ? store.listContracts() : Promise.resolve(undefined),
    // Only the admin may list users; anyone else can be linked only to themselves.
    isAdmin ? rawStore.listUsers() : Promise.resolve([viewer.user]),
    canSee(viewer, "fakture") || canSee(viewer, "obracun") ? store.listPartners() : Promise.resolve([] as Partner[]),
  ]);

  const user = linkedRecord(person, person.userId, users);
  const partner = linkedRecord(person, person.partnerId, partners);

  const folder: PersonFolder = {
    person,
    documents: sortDocuments(documents),
    ...(contracts && {
      contracts: sortContracts(contracts.filter((c) => c.personId === person.id)).map((c) => ({ ...c, status: contractStatus(c, today) })),
    }),
  };

  if (user && canSee(viewer, "timesheet") && (isAdmin || user.id === viewer.user.id)) {
    const [entries, settings] = await Promise.all([store.listTimeEntries(user.id), store.getTimesheetSettings(user.id)]);
    const byMonth = new Map<string, typeof entries>();
    for (const e of entries) byMonth.set(monthOf(e.date), [...(byMonth.get(monthOf(e.date)) ?? []), e]);
    folder.timesheet = {
      user: { id: user.id, name: user.name },
      months: [...byMonth.entries()]
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([month, rows]) => ({ month, days: new Set(rows.map((r) => r.date)).size, ...monthTotals(rows, settings.rates) })),
      total: monthTotals(entries, settings.rates),
    };
  }

  if (partner && canSee(viewer, "fakture")) {
    const invoices = (await store.listInvoices())
      .filter((i) => i.partnerId === partner.id)
      .sort((a, b) => b.date.localeCompare(a.date) || b.seq - a.seq)
      .map((i) => ({
        id: i.id,
        number: i.number,
        date: i.date,
        client: i.client,
        currency: i.currency,
        amountBamMinor: i.amountBamMinor,
        state: i.state,
        paymentStatus: i.paymentStatus,
        pdfFileId: i.pdfFileId,
        payableMinor: i.totals.payableMinor,
      }));
    folder.partner = { id: partner.id, name: partner.name, invoices };
  }

  if (isAdmin) {
    folder.linkOptions = {
      users: users.filter((u) => ("active" in u ? u.active : true)).sort(byName).map((u) => ({ id: u.id, name: u.name })),
      partners: [...partners].sort(byName).map((p) => ({ id: p.id, name: p.name })),
      ...(user && { userId: user.id }),
      ...(partner && { partnerId: partner.id }),
    };
  }
  return folder;
}

// ---- Links ----

/** `auto`: match by name; empty: nije povezano; anything else: that record's id. */
export type LinkChoice = string;

const toLink = (choice: LinkChoice): string | null | undefined => (choice === "auto" ? undefined : choice === "" ? null : choice);

/** Sets whose sihterice and invoices are the person's. The admin alone does this. */
export async function savePersonLinks(
  deps: { store: Store; rawStore: Store },
  viewer: Viewer,
  personId: string,
  choice: { userId: LinkChoice; partnerId: LinkChoice },
): Promise<Result<ContractPerson, ServiceError>> {
  if (viewer.user.role !== "admin") return err({ code: "conflict", message: "Veze s korisnikom i partnerom postavlja admin." });
  const person = (await deps.store.listContractPeople()).find((p) => p.id === personId);
  if (!person) return err({ code: "not_found", message: "Osoba nije pronađena." });
  const userId = toLink(choice.userId);
  const partnerId = toLink(choice.partnerId);
  if (userId && !(await deps.rawStore.getUser(userId))) return err(validationError({ userId: "Korisnik više ne postoji." }));
  if (partnerId && !(await deps.store.listPartners()).some((p) => p.id === partnerId)) {
    return err(validationError({ partnerId: "Partner više ne postoji." }));
  }
  const { userId: _u, partnerId: _p, ...rest } = person;
  const next: ContractPerson = { ...rest, ...(userId !== undefined && { userId }), ...(partnerId !== undefined && { partnerId }) };
  return ok(await deps.store.upsertContractPerson(next));
}

// ---- Documents ----

const optionalText = (max: number, message: string) =>
  z
    .string()
    .max(max, message)
    .optional()
    .transform((s) => (s && s.trim() ? s.trim() : undefined));

const documentSchema = z.object({
  personId: z.string().min(1, "Odaberite osobu."),
  title: z.string().trim().min(1, "Naziv je obavezan.").max(160, "Naziv je predug."),
  category: optionalText(80, "Predugo."),
  date: z
    .string()
    .optional()
    .transform((s) => (s && s.trim() ? s.trim() : undefined))
    .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Unesite datum.").optional()),
  note: optionalText(2000, "Napomena je preduga."),
});

export type DocumentInputRaw = z.input<typeof documentSchema>;

export interface DocumentFileInput {
  name: string;
  type: string;
  bytes: Uint8Array;
}

function checkFile(file: DocumentFileInput): string | undefined {
  if (file.bytes.byteLength === 0) return "Fajl je prazan.";
  if (file.bytes.byteLength > MAX_DOCUMENT_FILE_BYTES) return "Fajl je veći od 4 MB.";
  if (!ALLOWED_DOCUMENT_TYPES.includes(file.type)) return "Dozvoljeni su PDF, JPG, PNG, Word i Excel fajlovi.";
  return undefined;
}

/** File names as uploaded, without any folder part a browser may send. */
const baseName = (name: string) => name.split(/[\\/]/).pop()?.trim().slice(0, 200) || "dokument";

/** Adds a document (a file is required), or updates the one with `id` (a new file replaces the old one). */
export async function saveDocument(
  deps: DocumentDeps,
  raw: DocumentInputRaw,
  options: { id?: string; file?: DocumentFileInput } = {},
): Promise<Result<PersonDocument, ServiceError>> {
  const parsed = documentSchema.safeParse(raw);
  const fieldErrors = parsed.success ? {} : fieldErrorsOf(parsed.error);
  const existing = options.id ? await deps.store.getPersonDocument(options.id) : undefined;
  if (options.id && !existing) return err({ code: "not_found", message: "Dokument nije pronađen." });
  const fileError = options.file ? checkFile(options.file) : existing ? undefined : "Odaberite fajl.";
  if (fileError) fieldErrors.file = fileError;
  if (!parsed.success || fileError) return err(validationError(fieldErrors));

  if (!(await deps.store.listContractPeople()).some((p) => p.id === parsed.data.personId)) {
    return err(validationError({ personId: "Odabrana osoba više ne postoji." }));
  }
  const file: ContractFile = options.file
    ? { name: baseName(options.file.name), type: options.file.type, size: options.file.bytes.byteLength }
    : existing!.file;
  const { personId, title, category, date, note } = parsed.data;
  const document: PersonDocument = {
    id: existing?.id ?? newIdOf(deps),
    personId,
    title,
    file,
    createdAt: existing?.createdAt ?? nowOf(deps).toISOString(),
    ...(category && { category }),
    ...(date && { date }),
    ...(note && { note }),
  };
  return ok(await deps.store.savePersonDocument(document, options.file?.bytes));
}
