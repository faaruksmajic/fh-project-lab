/**
 * Obračun sa partnerima on top of a `Store`: partners who share in the income, the amounts
 * credited to them (uplata), paid out to them (isplata) or settled by hand
 * (poravnanje), and the saldo of each.
 */
import { z } from "zod";
import { balanceOf, invoiceEntries, sortEntries, type Balance, type Partner, type PartnerEntry } from "@/domain/partners";
import { decimalToMinor, parseDecimalInput } from "@/domain/money";
import { err, ok, type Result } from "@/domain/types";
import type { Store } from "@/store/types";
import { fieldErrorsOf, validationError, type ServiceError } from "./errors";

export interface PartnerDeps {
  store: Store;
  newId?: () => string;
  now?: () => Date;
}

const newIdOf = (deps: PartnerDeps) => (deps.newId ?? (() => crypto.randomUUID()))();
const nowOf = (deps: PartnerDeps) => (deps.now ?? (() => new Date()))();

const byName = (a: Partner, b: Partner) => a.name.localeCompare(b.name, "bs", { sensitivity: "base" });

export interface PartnerWithBalance extends Partner {
  balance: Balance;
}

export interface PartnersOverview {
  partners: PartnerWithBalance[];
}

export async function partnersOverview(store: Store): Promise<PartnersOverview> {
  const [partners, stored, invoices] = await Promise.all([store.listPartners(), store.listEntries(), store.listInvoices()]);
  const entries = [...stored, ...invoiceEntries(invoices)];
  return {
    partners: partners.sort(byName).map((p) => ({ ...p, balance: balanceOf(entries.filter((e) => e.partnerId === p.id)) })),
  };
}

export interface PartnerLedger {
  partner: Partner;
  entries: PartnerEntry[];
  balance: Balance;
}

export async function partnerLedger(store: Store, id: string): Promise<PartnerLedger | undefined> {
  const partner = (await store.listPartners()).find((p) => p.id === id);
  if (!partner) return undefined;
  const [stored, invoices] = await Promise.all([store.listEntries(id), store.listInvoices()]);
  const entries = sortEntries([...stored, ...invoiceEntries(invoices, id)]);
  return { partner, entries, balance: balanceOf(entries) };
}

const partnerSchema = z.object({ name: z.string().trim().min(1, "Ime je obavezno.").max(80, "Ime je predugo.") });

/** Adds a partner, or renames the one with `id`. Names are unique, ignoring case. */
export async function savePartner(deps: PartnerDeps, raw: { name: string }, id?: string): Promise<Result<Partner, ServiceError>> {
  const parsed = partnerSchema.safeParse(raw);
  if (!parsed.success) return err(validationError(fieldErrorsOf(parsed.error)));
  const partners = await deps.store.listPartners();
  if (id && !partners.some((p) => p.id === id)) return err({ code: "not_found", message: "Partner nije pronađen." });
  const key = parsed.data.name.toLocaleLowerCase("bs");
  if (partners.some((p) => p.id !== id && p.name.toLocaleLowerCase("bs") === key)) {
    return err(validationError({ name: `${parsed.data.name} je već na spisku.` }));
  }
  return ok(await deps.store.upsertPartner({ id: id ?? newIdOf(deps), name: parsed.data.name }));
}

const entrySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Unesite datum."),
  kind: z.enum(["uplata", "isplata", "poravnanje"], { message: "Odaberite vrstu stavke." }),
  /** Poravnanje only: whether it raises (plus, in the partner's favour) or lowers the saldo. */
  direction: z.enum(["plus", "minus"]).optional(),
  amount: z
    .string()
    .transform((s, ctx) => {
      const parsed = parseDecimalInput(s);
      if (!parsed.ok) {
        ctx.addIssue({ code: "custom", message: parsed.error.message });
        return z.NEVER;
      }
      const minor = decimalToMinor(parsed.value);
      if (minor <= 0) {
        ctx.addIssue({ code: "custom", message: "Iznos mora biti veći od nule." });
        return z.NEVER;
      }
      return minor;
    }),
  note: z
    .string()
    .optional()
    .transform((s) => (s && s.trim() ? s.trim() : undefined)),
});

export type EntryInputRaw = z.input<typeof entrySchema>;

/** Adds an entry for the partner, or updates the entry with `id`. */
export async function saveEntry(
  deps: PartnerDeps,
  partnerId: string,
  raw: EntryInputRaw,
  id?: string,
): Promise<Result<PartnerEntry, ServiceError>> {
  const parsed = entrySchema.safeParse(raw);
  if (!parsed.success) return err(validationError(fieldErrorsOf(parsed.error)));
  if (!(await deps.store.listPartners()).some((p) => p.id === partnerId)) {
    return err({ code: "not_found", message: "Partner nije pronađen." });
  }
  let createdAt = nowOf(deps).toISOString();
  if (id) {
    const existing = (await deps.store.listEntries(partnerId)).find((e) => e.id === id);
    if (!existing) return err({ code: "not_found", message: "Unos nije pronađen." });
    createdAt = existing.createdAt;
  }
  const { date, kind, amount, note, direction } = parsed.data;
  if (kind === "poravnanje") {
    const missing: Record<string, string> = {};
    if (!direction) missing.direction = "Odaberite da li poravnanje ide u korist ili na teret partnera.";
    if (!note) missing.note = "Upišite razlog poravnanja, npr. dug oprošten.";
    if (Object.keys(missing).length > 0) return err(validationError(missing));
  }
  const amountMinor = kind === "poravnanje" && direction === "minus" ? -amount : amount;
  const entry: PartnerEntry = { id: id ?? newIdOf(deps), partnerId, date, kind, amountMinor, createdAt, ...(note && { note }) };
  return ok(await deps.store.upsertEntry(entry));
}

const settleSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Unesite datum."),
  note: z.string().trim().min(1, "Upišite razlog poravnanja, npr. dug oprošten."),
});

/**
 * Brings the partner's saldo to zero with one poravnanje for the whole
 * difference, computed from the entries as they are when it is saved.
 */
export async function settleSaldo(
  deps: PartnerDeps,
  partnerId: string,
  raw: { date: string; note: string },
): Promise<Result<PartnerEntry, ServiceError>> {
  const parsed = settleSchema.safeParse(raw);
  if (!parsed.success) return err(validationError(fieldErrorsOf(parsed.error)));
  const ledger = await partnerLedger(deps.store, partnerId);
  if (!ledger) return err({ code: "not_found", message: "Partner nije pronađen." });
  if (ledger.balance.saldo === 0) return err({ ...validationError({}), message: "Saldo je već izmiren, nema šta da se poravna." });
  const entry: PartnerEntry = {
    id: newIdOf(deps),
    partnerId,
    date: parsed.data.date,
    kind: "poravnanje",
    amountMinor: -ledger.balance.saldo,
    note: parsed.data.note,
    createdAt: nowOf(deps).toISOString(),
  };
  return ok(await deps.store.upsertEntry(entry));
}
