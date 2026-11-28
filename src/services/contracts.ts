/**
 * Ugovori on top of a `Store`: the people contracts are assigned to, the
 * contracts themselves, and the document attached to each.
 */
import { z } from "zod";
import { contractStatus, sortContracts, type Contract, type ContractFile, type ContractPerson, type ContractStatus } from "@/domain/contracts";
import { err, ok, type Result } from "@/domain/types";
import { StoreError, type Store } from "@/store/types";
import { fieldErrorsOf, validationError, type ServiceError } from "./errors";

export interface ContractDeps {
  store: Store;
  newId?: () => string;
  now?: () => Date;
}

const newIdOf = (deps: ContractDeps) => (deps.newId ?? (() => crypto.randomUUID()))();
const nowOf = (deps: ContractDeps) => (deps.now ?? (() => new Date()))();

const sarajevoDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sarajevo", year: "numeric", month: "2-digit", day: "2-digit" });

/** The calendar day in Sarajevo, `YYYY-MM-DD`; the server itself runs on UTC. */
export function todayOf(now: Date): string {
  return sarajevoDay.format(now);
}

/** Vercel rejects request bodies above 4.5 MB. */
export const MAX_CONTRACT_FILE_BYTES = 4 * 1024 * 1024;

const ALLOWED_FILE_TYPES = ["application/pdf", "image/jpeg", "image/png"];

const byName = (a: ContractPerson, b: ContractPerson) => a.name.localeCompare(b.name, "bs", { sensitivity: "base" });

export interface ContractRow extends Contract {
  person: ContractPerson;
  status: ContractStatus;
}

export interface PersonRow extends ContractPerson {
  contracts: number;
  active: number;
}

export interface ContractsOverview {
  contracts: ContractRow[];
  people: PersonRow[];
}

export async function contractsOverview(deps: ContractDeps): Promise<ContractsOverview> {
  const [people, contracts] = await Promise.all([deps.store.listContractPeople(), deps.store.listContracts()]);
  const today = todayOf(nowOf(deps));
  const personById = new Map(people.map((p) => [p.id, p]));
  const rows: ContractRow[] = sortContracts(contracts).flatMap((c) => {
    const person = personById.get(c.personId);
    return person ? [{ ...c, person, status: contractStatus(c, today) }] : [];
  });
  return {
    contracts: rows,
    people: people.sort(byName).map((p) => {
      const own = rows.filter((c) => c.personId === p.id);
      return { ...p, contracts: own.length, active: own.filter((c) => c.status === "aktivan").length };
    }),
  };
}

const optionalText = (max: number, message: string) =>
  z
    .string()
    .max(max, message)
    .optional()
    .transform((s) => (s && s.trim() ? s.trim() : undefined));

const personSchema = z.object({
  name: z.string().trim().min(1, "Ime je obavezno.").max(80, "Ime je predugo."),
  role: optionalText(80, "Predugo."),
  email: z
    .string()
    .optional()
    .transform((s) => (s && s.trim() ? s.trim() : undefined))
    .pipe(z.email("Unesite ispravnu e-mail adresu.").optional()),
  phone: optionalText(40, "Predugo."),
});

export type PersonInputRaw = z.input<typeof personSchema>;

/** Adds a person, or updates the one with `id`. Names are unique, ignoring case. */
export async function savePerson(deps: ContractDeps, raw: PersonInputRaw, id?: string): Promise<Result<ContractPerson, ServiceError>> {
  const parsed = personSchema.safeParse(raw);
  if (!parsed.success) return err(validationError(fieldErrorsOf(parsed.error)));
  const people = await deps.store.listContractPeople();
  if (id && !people.some((p) => p.id === id)) return err({ code: "not_found", message: "Osoba nije pronađena." });
  const key = parsed.data.name.toLocaleLowerCase("bs");
  if (people.some((p) => p.id !== id && p.name.toLocaleLowerCase("bs") === key)) {
    return err(validationError({ name: `${parsed.data.name} je već na spisku.` }));
  }
  const { name, role, email, phone } = parsed.data;
  // The Dokumenti links are set on their own form; editing the person keeps them.
  const before = id ? people.find((p) => p.id === id) : undefined;
  const person: ContractPerson = {
    id: id ?? newIdOf(deps),
    name,
    ...(role && { role }),
    ...(email && { email }),
    ...(phone && { phone }),
    ...(before?.userId !== undefined && { userId: before.userId }),
    ...(before?.partnerId !== undefined && { partnerId: before.partnerId }),
  };
  return ok(await deps.store.upsertContractPerson(person));
}

/** Removes a person who holds no contracts. */
export async function deletePerson(deps: ContractDeps, id: string): Promise<Result<void, ServiceError>> {
  const count = (await deps.store.listContracts()).filter((c) => c.personId === id).length;
  if (count > 0) {
    return err({ code: "conflict", message: "Osoba ima ugovore. Prvo ih obrišite ili dodijelite drugoj osobi." });
  }
  try {
    await deps.store.deleteContractPerson(id);
  } catch (e) {
    if (e instanceof StoreError && e.code === "conflict") return err({ code: "conflict", message: e.message });
    throw e;
  }
  return ok(undefined);
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Unesite datum.");

const contractSchema = z
  .object({
    title: z.string().trim().min(1, "Naziv je obavezan.").max(160, "Naziv je predug."),
    personId: z.string().min(1, "Odaberite osobu."),
    kind: optionalText(80, "Predugo."),
    startDate: isoDate,
    endDate: z
      .string()
      .optional()
      .transform((s) => (s && s.trim() ? s.trim() : undefined))
      .pipe(isoDate.optional()),
    note: optionalText(2000, "Napomena je preduga."),
  })
  .refine((c) => !c.endDate || c.endDate >= c.startDate, { path: ["endDate"], message: "Kraj ne može biti prije početka." });

export type ContractInputRaw = z.input<typeof contractSchema>;

export interface ContractFileInput {
  name: string;
  type: string;
  bytes: Uint8Array;
}

export interface SaveContractOptions {
  id?: string;
  /** A new document; replaces the one already attached. */
  file?: ContractFileInput;
  /** Drops the attached document (ignored when a new one is given). */
  removeFile?: boolean;
}

function checkFile(file: ContractFileInput): string | undefined {
  if (file.bytes.byteLength === 0) return "Fajl je prazan.";
  if (file.bytes.byteLength > MAX_CONTRACT_FILE_BYTES) return "Fajl je veći od 4 MB.";
  if (!ALLOWED_FILE_TYPES.includes(file.type)) return "Dozvoljeni su PDF, JPG i PNG fajlovi.";
  return undefined;
}

/** Adds a contract, or updates the one with `id`, together with its document. */
export async function saveContract(
  deps: ContractDeps,
  raw: ContractInputRaw,
  options: SaveContractOptions = {},
): Promise<Result<Contract, ServiceError>> {
  const parsed = contractSchema.safeParse(raw);
  const fieldErrors = parsed.success ? {} : fieldErrorsOf(parsed.error);
  const fileError = options.file && checkFile(options.file);
  if (fileError) fieldErrors.file = fileError;
  if (!parsed.success || fileError) return err(validationError(fieldErrors));

  if (!(await deps.store.listContractPeople()).some((p) => p.id === parsed.data.personId)) {
    return err(validationError({ personId: "Odabrana osoba više ne postoji." }));
  }
  const existing = options.id ? await deps.store.getContract(options.id) : undefined;
  if (options.id && !existing) return err({ code: "not_found", message: "Ugovor nije pronađen." });

  let file: ContractFile | undefined = existing?.file;
  if (options.file) file = { name: options.file.name, type: options.file.type, size: options.file.bytes.byteLength };
  else if (options.removeFile) file = undefined;

  const { title, personId, kind, startDate, endDate, note } = parsed.data;
  const contract: Contract = {
    id: existing?.id ?? newIdOf(deps),
    title,
    personId,
    startDate,
    createdAt: existing?.createdAt ?? nowOf(deps).toISOString(),
    ...(kind && { kind }),
    ...(endDate && { endDate }),
    ...(note && { note }),
    ...(file && { file }),
  };
  const saved = await deps.store.upsertContract(contract);
  if (options.file) await deps.store.saveContractFile(saved.id, options.file.bytes);
  else if (options.removeFile && existing?.file) await deps.store.deleteContractFile(saved.id);
  return ok(saved);
}
