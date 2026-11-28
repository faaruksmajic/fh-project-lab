/**
 * Client management on top of a `Store`. Clients are saved once and picked
 * when creating an invoice; the invoice keeps its own snapshot of the client
 * data, so editing a client never changes an existing invoice.
 */
import { z } from "zod";
import type { Client, Result } from "@/domain/types";
import { err, ok } from "@/domain/types";
import { CANONICAL_CLIENTS, type ClientDetails } from "@/config/clients";
import { clientNameKey, normalizeClientName } from "@/import/normalize";
import type { Store } from "@/store/types";
import { fieldErrorsOf, validationError, type ServiceError } from "./errors";

const optionalText = z
  .string()
  .optional()
  .transform((s) => (s && s.trim() ? s.trim() : undefined));

export const clientInputSchema = z.object({
  name: z.string().trim().min(1, "Naziv je obavezan."),
  address: z.string().trim(),
  idNumber: optionalText,
  vatNumber: optionalText,
  kind: z.enum(["domaca", "inostrana"], { message: "Odaberite vrstu fakture." }),
  currency: z
    .string()
    .trim()
    .min(1, "Valuta je obavezna.")
    .max(3, "Valuta je troslovna oznaka, npr. BAM.")
    .transform((s) => s.toUpperCase()),
  paymentTermDays: z
    .string()
    .trim()
    .regex(/^\d+$/, "Rok plaćanja je cijeli broj dana.")
    .transform(Number),
  language: z.enum(["bs", "en"], { message: "Odaberite jezik." }),
});

export type ClientInputRaw = z.input<typeof clientInputSchema>;

export interface ClientDeps {
  store: Store;
  newId?: () => string;
}

export async function listClients(store: Store): Promise<Client[]> {
  const clients = await store.listClients();
  return clients.sort((a, b) => a.name.localeCompare(b.name, "bs", { sensitivity: "base" }));
}

/** Creates a client, or updates the one with `id` when given. */
export async function saveClient(
  deps: ClientDeps,
  raw: ClientInputRaw,
  id?: string,
): Promise<Result<Client, ServiceError>> {
  const parsed = clientInputSchema.safeParse(raw);
  if (!parsed.success) return err(validationError(fieldErrorsOf(parsed.error)));

  if (id) {
    const existing = (await deps.store.listClients()).find((c) => c.id === id);
    if (!existing) return err({ code: "not_found", message: "Klijent nije pronađen." });
  }
  const client: Client = { id: id ?? (deps.newId ?? (() => crypto.randomUUID()))(), ...parsed.data };
  return ok(await deps.store.upsertClient(client));
}

const CLIENT_FIELDS = ["address", "idNumber", "vatNumber"] as const;

/**
 * Fills the client's empty address and ID fields from the known details. The
 * invoice kind, currency, language and term are set only while the address is
 * still empty, i.e. on a record nobody has filled in by hand yet.
 */
function withDetails(client: Client, details: ClientDetails | undefined): Client {
  if (!details) return client;
  let out = client;
  if (!client.address.trim()) {
    const { kind, currency, language, paymentTermDays } = details;
    out = {
      ...out,
      ...(kind && { kind }),
      ...(currency && { currency }),
      ...(language && { language }),
      ...(paymentTermDays !== undefined && { paymentTermDays }),
    };
  }
  for (const f of CLIENT_FIELDS) if (!out[f]?.trim() && details[f]) out = { ...out, [f]: details[f] };
  return out;
}

/**
 * Merges client records that are different spellings of the same company (per
 * the canonical client list) into one record with the canonical name, fills its
 * empty fields from the known client details, moves their invoices to it and
 * renames the client on those invoices. Stored PDFs are not touched. Running it
 * again changes nothing.
 */
export async function consolidateClients(store: Store): Promise<{ clientsRemoved: number; invoicesUpdated: number }> {
  const clients = await store.listClients();
  const invoices = await store.listInvoices();
  let clientsRemoved = 0;
  let invoicesUpdated = 0;

  for (const canonical of CANONICAL_CLIENTS) {
    const key = clientNameKey(canonical.name);
    const isThisCompany = (name: string) => clientNameKey(normalizeClientName(name)) === key;
    const group = clients.filter((c) => isThisCompany(c.name));
    const affected = invoices.filter((i) => isThisCompany(i.client.name) || group.some((c) => c.id === i.clientId));
    if (group.length === 0 && affected.length === 0) continue;

    // Keep the record already named canonically, else the first one; fill its empty fields from the others.
    const keep = group.find((c) => c.name === canonical.name) ?? group[0];
    let target: Client;
    if (keep) {
      target = { ...keep, name: canonical.name };
      for (const other of group) {
        for (const f of CLIENT_FIELDS) if (!target[f] && other[f]) target = { ...target, [f]: other[f] };
      }
      target = withDetails(target, canonical.details);
      if (JSON.stringify(target) !== JSON.stringify(keep)) await store.upsertClient(target);
    } else {
      target = await store.upsertClient(
        withDetails(
          {
            id: crypto.randomUUID(),
            name: canonical.name,
            address: "",
            kind: "domaca",
            currency: "BAM",
            paymentTermDays: 7,
            language: "bs",
          },
          canonical.details,
        ),
      );
    }

    for (const inv of affected) {
      if (inv.clientId === target.id && inv.client.name === canonical.name) continue;
      await store.updateInvoice({ ...inv, clientId: target.id, client: { ...inv.client, name: canonical.name } });
      invoicesUpdated += 1;
    }
    for (const other of group) {
      if (other.id === target.id) continue;
      await store.deleteClient(other.id);
      clientsRemoved += 1;
    }
  }
  return { clientsRemoved, invoicesUpdated };
}
