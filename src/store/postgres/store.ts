/**
 * Store backed by Postgres. The full invoice and client live in a `data`
 * JSON column; the indexed columns beside it exist for the uniqueness rule
 * and for reading the table without the app. PDF bytes live next to their
 * invoice row. The schema is created on first use, once per store instance.
 */
import type { ActivityEvent } from "@/domain/activity";
import { normalizeEntry, type Partner, type PartnerEntry } from "@/domain/partners";
import { normalizeCompanyInfo } from "@/domain/companyInfo";
import type { Contract, ContractPerson } from "@/domain/contracts";
import type { PersonDocument } from "@/domain/documents";
import { normalizeSettings } from "@/domain/settings";
import { normalizeSetup, sniffImageType } from "@/domain/setup";
import type { AgentToken, TimeEntry, TimesheetSettings } from "@/domain/timesheet";
import type { Client, Invoice } from "@/domain/types";
import type { User } from "@/domain/users";
import { pdfUrl, StoreError, type Store, type UploadedPdf, type UploadPdfInput } from "../types";
import { FOREIGN_KEY_VIOLATION, RESTRICT_VIOLATION, sqlStateOf, UNIQUE_VIOLATION, type SqlClient, type SqlRow, type SqlStatement } from "./sql";

/**
 * Imported history legitimately repeats a running number (the old register
 * has duplicates), so only rows the app numbered itself are unique by Seq.
 */
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS invoices (
    id text PRIMARY KEY,
    seq integer NOT NULL,
    number text NOT NULL,
    date date NOT NULL,
    state text NOT NULL,
    payment_status text NOT NULL,
    imported boolean NOT NULL DEFAULT false,
    data jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS invoices_seq_unique ON invoices (seq) WHERE NOT imported`,
  `CREATE TABLE IF NOT EXISTS clients (
    id text PRIMARY KEY,
    name text NOT NULL,
    data jsonb NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS pdfs (
    invoice_id text PRIMARY KEY REFERENCES invoices (id) ON DELETE CASCADE,
    bytes bytea NOT NULL,
    file_name text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    key text PRIMARY KEY,
    data jsonb NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS brand_images (
    key text PRIMARY KEY,
    bytes bytea NOT NULL,
    content_type text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS partners (
    id text PRIMARY KEY,
    name text NOT NULL,
    data jsonb NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS partner_entries (
    id text PRIMARY KEY,
    partner_id text NOT NULL REFERENCES partners (id) ON DELETE CASCADE,
    date date NOT NULL,
    kind text NOT NULL,
    amount_minor bigint NOT NULL,
    data jsonb NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS partner_entries_partner ON partner_entries (partner_id)`,
  `CREATE TABLE IF NOT EXISTS contract_people (
    id text PRIMARY KEY,
    name text NOT NULL,
    data jsonb NOT NULL
  )`,
  // A person cannot be removed while contracts still point at them.
  `CREATE TABLE IF NOT EXISTS contracts (
    id text PRIMARY KEY,
    person_id text NOT NULL REFERENCES contract_people (id) ON DELETE RESTRICT,
    title text NOT NULL,
    start_date date NOT NULL,
    end_date date,
    data jsonb NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS contracts_person ON contracts (person_id)`,
  `CREATE TABLE IF NOT EXISTS contract_files (
    contract_id text PRIMARY KEY REFERENCES contracts (id) ON DELETE CASCADE,
    bytes bytea NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  // Like contracts, a person cannot be removed while documents still point at them.
  `CREATE TABLE IF NOT EXISTS person_documents (
    id text PRIMARY KEY,
    person_id text NOT NULL REFERENCES contract_people (id) ON DELETE RESTRICT,
    title text NOT NULL,
    created_at timestamptz NOT NULL,
    data jsonb NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS person_documents_person ON person_documents (person_id)`,
  `CREATE TABLE IF NOT EXISTS person_document_files (
    document_id text PRIMARY KEY REFERENCES person_documents (id) ON DELETE CASCADE,
    bytes bytea NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS activity_log (
    id text PRIMARY KEY,
    at timestamptz NOT NULL,
    area text NOT NULL,
    data jsonb NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS activity_log_area_at ON activity_log (area, at DESC)`,
  `CREATE INDEX IF NOT EXISTS activity_log_at ON activity_log (at DESC)`,
  `CREATE TABLE IF NOT EXISTS users (
    id text PRIMARY KEY,
    email text NOT NULL,
    name text NOT NULL,
    data jsonb NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (lower(email))`,
  // A user's rows, satnica and tokens go with the user.
  `CREATE TABLE IF NOT EXISTS time_entries (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    date date NOT NULL,
    created_at timestamptz NOT NULL,
    data jsonb NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS time_entries_user_date ON time_entries (user_id, date)`,
  `CREATE TABLE IF NOT EXISTS timesheet_settings (
    user_id text PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    data jsonb NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS agent_tokens (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    hash text NOT NULL UNIQUE,
    data jsonb NOT NULL
  )`,
  // Entries saved before the rename to uplata/isplata.
  `UPDATE partner_entries
     SET kind = CASE kind WHEN 'leglo' THEN 'uplata' ELSE 'isplata' END,
         data = jsonb_set(data, '{kind}', to_jsonb(CASE kind WHEN 'leglo' THEN 'uplata' ELSE 'isplata' END))
   WHERE kind IN ('leglo', 'uzeto')`,
];

/** All settings live in one row under this key. */
const SETTINGS_KEY = "app";
/** Info firme lives in the settings table under its own key. */
const COMPANY_INFO_KEY = "company";

/** Podešavanje firme progress, in the same settings table. */
const SETUP_KEY = "setup";

/** Serializes history imports across connections; any fixed key works as long as it is the only user. */
const IMPORT_LOCK_KEY = 727001;
const REGISTER_NOT_EMPTY = "register_not_empty";

const NOT_FOUND = (id: string) => new StoreError("not_found", `Faktura ${id} nije pronađena u evidenciji.`);

function parseJson<T>(value: unknown): T {
  return (typeof value === "string" ? JSON.parse(value) : value) as T;
}

function toBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (typeof value === "string" && value.startsWith("\\x")) {
    const hex = value.slice(2);
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return out;
  }
  throw new Error("PDF bytes came back in an unknown format.");
}

function insertInvoice(inv: Invoice): SqlStatement {
  return {
    text: `INSERT INTO invoices (id, seq, number, date, state, payment_status, imported, data, created_at)
           VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8::jsonb, $9::timestamptz)`,
    params: [inv.id, inv.seq, inv.number, inv.date, inv.state, inv.paymentStatus, inv.imported, JSON.stringify(inv), inv.createdAt],
  };
}

function upsertClient(c: Client): SqlStatement {
  return {
    text: `INSERT INTO clients (id, name, data) VALUES ($1, $2, $3::jsonb)
           ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, data = EXCLUDED.data`,
    params: [c.id, c.name, JSON.stringify(c)],
  };
}

export function createPostgresStore(sql: SqlClient): Store {
  let schemaReady: Promise<void> | undefined;

  function ready(): Promise<void> {
    schemaReady ??= (async () => {
      for (const statement of SCHEMA) await sql.query(statement);
    })().catch((e: unknown) => {
      schemaReady = undefined;
      throw e;
    });
    return schemaReady;
  }

  async function query(text: string, params: unknown[] = []): Promise<SqlRow[]> {
    await ready();
    return sql.query(text, params);
  }

  return {
    async listInvoices() {
      const rows = await query(`SELECT data FROM invoices ORDER BY created_at, seq, id`);
      return rows.map((r) => parseJson<Invoice>(r.data));
    },

    async getInvoice(id) {
      const rows = await query(`SELECT data FROM invoices WHERE id = $1`, [id]);
      return rows[0] ? parseJson<Invoice>(rows[0].data) : undefined;
    },

    async appendInvoice(invoice) {
      const { text, params } = insertInvoice(invoice);
      try {
        await query(text, params);
      } catch (e) {
        if (sqlStateOf(e) === UNIQUE_VIOLATION) {
          throw new StoreError("conflict", `Broj fakture ${invoice.number} je već zauzet u evidenciji.`);
        }
        throw e;
      }
      return invoice;
    },

    async updateInvoice(invoice) {
      const rows = await query(
        `UPDATE invoices
         SET seq = $2, number = $3, date = $4::date, state = $5, payment_status = $6, imported = $7, data = $8::jsonb
         WHERE id = $1 RETURNING id`,
        [invoice.id, invoice.seq, invoice.number, invoice.date, invoice.state, invoice.paymentStatus, invoice.imported, JSON.stringify(invoice)],
      );
      if (rows.length === 0) throw NOT_FOUND(invoice.id);
      return invoice;
    },

    async deleteInvoiceRow(id) {
      await query(`DELETE FROM invoices WHERE id = $1`, [id]);
    },

    async importHistory({ clients, invoices }) {
      await ready();
      // The lock is taken in its own statement so the emptiness check that follows
      // starts, and takes its snapshot, only after any concurrent commit has finished.
      const statements: SqlStatement[] = [
        { text: `SELECT pg_advisory_xact_lock($1)`, params: [IMPORT_LOCK_KEY] },
        {
          text: `DO $$ BEGIN
                   IF EXISTS (SELECT 1 FROM invoices) THEN RAISE EXCEPTION '${REGISTER_NOT_EMPTY}'; END IF;
                 END $$`,
        },
        ...clients.map(upsertClient),
        ...invoices.map(insertInvoice),
      ];
      try {
        await sql.transaction(statements);
      } catch (e) {
        if (e instanceof Error && e.message.includes(REGISTER_NOT_EMPTY)) {
          throw new StoreError("conflict", "Evidencija već sadrži fakture; uvoz historije je moguć samo u praznu evidenciju.");
        }
        throw e;
      }
    },

    async listClients() {
      const rows = await query(`SELECT data FROM clients ORDER BY name, id`);
      return rows.map((r) => parseJson<Client>(r.data));
    },

    async upsertClient(client) {
      const { text, params } = upsertClient(client);
      await query(text, params);
      return client;
    },

    async deleteClient(id) {
      await query(`DELETE FROM clients WHERE id = $1`, [id]);
    },

    async uploadPdf({ invoiceId, fileName, bytes }: UploadPdfInput): Promise<UploadedPdf> {
      await query(
        `INSERT INTO pdfs (invoice_id, bytes, file_name, updated_at) VALUES ($1, $2, $3, now())
         ON CONFLICT (invoice_id) DO UPDATE SET bytes = EXCLUDED.bytes, file_name = EXCLUDED.file_name, updated_at = now()`,
        [invoiceId, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), fileName],
      );
      return { fileId: invoiceId, url: pdfUrl(invoiceId) };
    },

    async getPdf(fileId) {
      const rows = await query(`SELECT bytes FROM pdfs WHERE invoice_id = $1`, [fileId]);
      if (!rows[0]) throw new StoreError("not_found", `PDF ${fileId} nije pronađen.`);
      return toBytes(rows[0].bytes);
    },

    async getSettings() {
      const rows = await query(`SELECT data FROM settings WHERE key = $1`, [SETTINGS_KEY]);
      return normalizeSettings(rows[0] ? parseJson(rows[0].data) : undefined);
    },

    async saveSettings(settings) {
      const value = normalizeSettings(settings);
      await query(
        `INSERT INTO settings (key, data) VALUES ($1, $2::jsonb)
         ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`,
        [SETTINGS_KEY, JSON.stringify(value)],
      );
      return value;
    },

    async getCompanyInfo() {
      const rows = await query(`SELECT data FROM settings WHERE key = $1`, [COMPANY_INFO_KEY]);
      return normalizeCompanyInfo(rows[0] ? parseJson(rows[0].data) : undefined);
    },

    async saveCompanyInfo(info) {
      const value = normalizeCompanyInfo(info);
      await query(
        `INSERT INTO settings (key, data) VALUES ($1, $2::jsonb)
         ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`,
        [COMPANY_INFO_KEY, JSON.stringify(value)],
      );
      return value;
    },

    async getSetup() {
      const rows = await query(`SELECT data FROM settings WHERE key = $1`, [SETUP_KEY]);
      return normalizeSetup(rows[0] ? parseJson(rows[0].data) : undefined);
    },

    async saveSetup(setup) {
      const value = normalizeSetup(setup);
      await query(
        `INSERT INTO settings (key, data) VALUES ($1, $2::jsonb)
         ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`,
        [SETUP_KEY, JSON.stringify(value)],
      );
      return value;
    },

    async getBrandImage(key) {
      const rows = await query(`SELECT bytes, content_type, updated_at FROM brand_images WHERE key = $1`, [key]);
      if (!rows[0]) return undefined;
      const bytes = toBytes(rows[0].bytes);
      return { bytes, contentType: sniffImageType(bytes) ?? "image/png", updatedAt: new Date(String(rows[0].updated_at)).toISOString() };
    },

    async saveBrandImage(key, image) {
      await query(
        `INSERT INTO brand_images (key, bytes, content_type, updated_at) VALUES ($1, $2, $3, $4)
         ON CONFLICT (key) DO UPDATE SET bytes = EXCLUDED.bytes, content_type = EXCLUDED.content_type, updated_at = EXCLUDED.updated_at`,
        [key, Buffer.from(image.bytes.buffer, image.bytes.byteOffset, image.bytes.byteLength), image.contentType, image.updatedAt],
      );
    },

    async listBrandImages() {
      const rows = await query(`SELECT key, updated_at FROM brand_images`);
      return Object.fromEntries(rows.map((r) => [String(r.key), new Date(String(r.updated_at)).toISOString()]));
    },

    async listPartners() {
      const rows = await query(`SELECT data FROM partners ORDER BY name, id`);
      return rows.map((r) => parseJson<Partner>(r.data));
    },

    async upsertPartner(partner) {
      await query(
        `INSERT INTO partners (id, name, data) VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, data = EXCLUDED.data`,
        [partner.id, partner.name, JSON.stringify(partner)],
      );
      return partner;
    },

    async deletePartner(id) {
      await query(`DELETE FROM partners WHERE id = $1`, [id]);
    },

    async listEntries(partnerId) {
      const rows = partnerId
        ? await query(`SELECT data FROM partner_entries WHERE partner_id = $1 ORDER BY date DESC, id`, [partnerId])
        : await query(`SELECT data FROM partner_entries ORDER BY date DESC, id`);
      return rows.map((r) => normalizeEntry(parseJson<PartnerEntry>(r.data)));
    },

    async upsertEntry(entry) {
      try {
        await query(
          `INSERT INTO partner_entries (id, partner_id, date, kind, amount_minor, data)
           VALUES ($1, $2, $3::date, $4, $5, $6::jsonb)
           ON CONFLICT (id) DO UPDATE SET partner_id = EXCLUDED.partner_id, date = EXCLUDED.date,
             kind = EXCLUDED.kind, amount_minor = EXCLUDED.amount_minor, data = EXCLUDED.data`,
          [entry.id, entry.partnerId, entry.date, entry.kind, entry.amountMinor, JSON.stringify(entry)],
        );
      } catch (e) {
        if (sqlStateOf(e) === FOREIGN_KEY_VIOLATION) throw new StoreError("not_found", "Partner nije pronađen.");
        throw e;
      }
      return entry;
    },

    async deleteEntry(id) {
      await query(`DELETE FROM partner_entries WHERE id = $1`, [id]);
    },

    async listContractPeople() {
      const rows = await query(`SELECT data FROM contract_people ORDER BY name, id`);
      return rows.map((r) => parseJson<ContractPerson>(r.data));
    },

    async upsertContractPerson(person) {
      await query(
        `INSERT INTO contract_people (id, name, data) VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, data = EXCLUDED.data`,
        [person.id, person.name, JSON.stringify(person)],
      );
      return person;
    },

    async deleteContractPerson(id) {
      try {
        await query(`DELETE FROM contract_people WHERE id = $1`, [id]);
      } catch (e) {
        const state = sqlStateOf(e);
        if (state === RESTRICT_VIOLATION || state === FOREIGN_KEY_VIOLATION) throw new StoreError("conflict", "Osoba još ima ugovore ili dokumente.");
        throw e;
      }
    },

    async listContracts() {
      const rows = await query(`SELECT data FROM contracts ORDER BY start_date DESC, id`);
      return rows.map((r) => parseJson<Contract>(r.data));
    },

    async getContract(id) {
      const rows = await query(`SELECT data FROM contracts WHERE id = $1`, [id]);
      return rows[0] ? parseJson<Contract>(rows[0].data) : undefined;
    },

    async upsertContract(contract) {
      try {
        await query(
          `INSERT INTO contracts (id, person_id, title, start_date, end_date, data)
           VALUES ($1, $2, $3, $4::date, $5::date, $6::jsonb)
           ON CONFLICT (id) DO UPDATE SET person_id = EXCLUDED.person_id, title = EXCLUDED.title,
             start_date = EXCLUDED.start_date, end_date = EXCLUDED.end_date, data = EXCLUDED.data`,
          [contract.id, contract.personId, contract.title, contract.startDate, contract.endDate ?? null, JSON.stringify(contract)],
        );
      } catch (e) {
        if (sqlStateOf(e) === FOREIGN_KEY_VIOLATION) throw new StoreError("not_found", "Osoba nije pronađena.");
        throw e;
      }
      return contract;
    },

    async deleteContract(id) {
      await query(`DELETE FROM contracts WHERE id = $1`, [id]);
    },

    async saveContractFile(contractId, bytes) {
      try {
        await query(
          `INSERT INTO contract_files (contract_id, bytes, updated_at) VALUES ($1, $2, now())
           ON CONFLICT (contract_id) DO UPDATE SET bytes = EXCLUDED.bytes, updated_at = now()`,
          [contractId, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)],
        );
      } catch (e) {
        if (sqlStateOf(e) === FOREIGN_KEY_VIOLATION) throw new StoreError("not_found", "Ugovor nije pronađen.");
        throw e;
      }
    },

    async getContractFile(contractId) {
      const rows = await query(`SELECT bytes FROM contract_files WHERE contract_id = $1`, [contractId]);
      if (!rows[0]) throw new StoreError("not_found", "Fajl ugovora nije pronađen.");
      return toBytes(rows[0].bytes);
    },

    async deleteContractFile(contractId) {
      await query(`DELETE FROM contract_files WHERE contract_id = $1`, [contractId]);
    },

    async listPersonDocuments(personId) {
      const rows = personId
        ? await query(`SELECT data FROM person_documents WHERE person_id = $1 ORDER BY created_at DESC, id`, [personId])
        : await query(`SELECT data FROM person_documents ORDER BY created_at DESC, id`);
      return rows.map((r) => parseJson<PersonDocument>(r.data));
    },

    async getPersonDocument(id) {
      const rows = await query(`SELECT data FROM person_documents WHERE id = $1`, [id]);
      return rows[0] ? parseJson<PersonDocument>(rows[0].data) : undefined;
    },

    async savePersonDocument(document, bytes) {
      await ready();
      const statements: SqlStatement[] = [
        {
          text: `INSERT INTO person_documents (id, person_id, title, created_at, data) VALUES ($1, $2, $3, $4::timestamptz, $5::jsonb)
                 ON CONFLICT (id) DO UPDATE SET person_id = EXCLUDED.person_id, title = EXCLUDED.title, data = EXCLUDED.data`,
          params: [document.id, document.personId, document.title, document.createdAt, JSON.stringify(document)],
        },
      ];
      if (bytes) {
        statements.push({
          text: `INSERT INTO person_document_files (document_id, bytes, updated_at) VALUES ($1, $2, now())
                 ON CONFLICT (document_id) DO UPDATE SET bytes = EXCLUDED.bytes, updated_at = now()`,
          params: [document.id, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)],
        });
      }
      try {
        await sql.transaction(statements);
      } catch (e) {
        if (sqlStateOf(e) === FOREIGN_KEY_VIOLATION) throw new StoreError("not_found", "Osoba nije pronađena.");
        throw e;
      }
      return document;
    },

    async deletePersonDocument(id) {
      await query(`DELETE FROM person_documents WHERE id = $1`, [id]);
    },

    async getPersonDocumentFile(id) {
      const rows = await query(`SELECT bytes FROM person_document_files WHERE document_id = $1`, [id]);
      if (!rows[0]) throw new StoreError("not_found", "Fajl dokumenta nije pronađen.");
      return toBytes(rows[0].bytes);
    },

    async listTimeEntries(userId, month) {
      const rows = month
        ? await query(
            `SELECT data FROM time_entries WHERE user_id = $1 AND date >= $2::date AND date < ($2::date + interval '1 month')
             ORDER BY date, created_at, id`,
            [userId, `${month}-01`],
          )
        : await query(`SELECT data FROM time_entries WHERE user_id = $1 ORDER BY date, created_at, id`, [userId]);
      return rows.map((r) => parseJson<TimeEntry>(r.data));
    },

    async listTimeEntryMonths(userId) {
      const rows = await query(`SELECT DISTINCT to_char(date, 'YYYY-MM') AS month FROM time_entries WHERE user_id = $1 ORDER BY month DESC`, [userId]);
      return rows.map((r) => String(r.month));
    },

    async getTimeEntry(id) {
      const rows = await query(`SELECT data FROM time_entries WHERE id = $1`, [id]);
      return rows[0] ? parseJson<TimeEntry>(rows[0].data) : undefined;
    },

    async saveTimeEntry(entry) {
      try {
        await query(
          `INSERT INTO time_entries (id, user_id, date, created_at, data) VALUES ($1, $2, $3::date, $4::timestamptz, $5::jsonb)
           ON CONFLICT (id) DO UPDATE SET date = EXCLUDED.date, data = EXCLUDED.data`,
          [entry.id, entry.userId, entry.date, entry.createdAt, JSON.stringify(entry)],
        );
      } catch (e) {
        if (sqlStateOf(e) === FOREIGN_KEY_VIOLATION) throw new StoreError("not_found", "Korisnik nije pronađen.");
        throw e;
      }
      return entry;
    },

    async deleteTimeEntry(id) {
      await query(`DELETE FROM time_entries WHERE id = $1`, [id]);
    },

    async replaceTimeEntries(userId, months, entries) {
      await ready();
      await sql.transaction([
        ...months.map((month) => ({
          text: `DELETE FROM time_entries WHERE user_id = $1 AND date >= $2::date AND date < ($2::date + interval '1 month')`,
          params: [userId, `${month}-01`],
        })),
        ...entries.map((e) => ({
          text: `INSERT INTO time_entries (id, user_id, date, created_at, data) VALUES ($1, $2, $3::date, $4::timestamptz, $5::jsonb)`,
          params: [e.id, e.userId, e.date, e.createdAt, JSON.stringify(e)],
        })),
      ]);
    },

    async getTimesheetSettings(userId) {
      const rows = await query(`SELECT data FROM timesheet_settings WHERE user_id = $1`, [userId]);
      return rows[0] ? parseJson<TimesheetSettings>(rows[0].data) : { userId, rates: [] };
    },

    async saveTimesheetSettings(settings) {
      await query(
        `INSERT INTO timesheet_settings (user_id, data) VALUES ($1, $2::jsonb)
         ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data`,
        [settings.userId, JSON.stringify(settings)],
      );
      return settings;
    },

    async listAgentTokens(userId) {
      const rows = await query(`SELECT data FROM agent_tokens WHERE user_id = $1 ORDER BY data->>'createdAt', id`, [userId]);
      return rows.map((r) => parseJson<AgentToken>(r.data));
    },

    async findAgentToken(hash) {
      const rows = await query(`SELECT data FROM agent_tokens WHERE hash = $1`, [hash]);
      return rows[0] ? parseJson<AgentToken>(rows[0].data) : undefined;
    },

    async saveAgentToken(token) {
      await query(
        `INSERT INTO agent_tokens (id, user_id, hash, data) VALUES ($1, $2, $3, $4::jsonb)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
        [token.id, token.userId, token.hash, JSON.stringify(token)],
      );
      return token;
    },

    async deleteAgentToken(id) {
      await query(`DELETE FROM agent_tokens WHERE id = $1`, [id]);
    },

    async listUsers() {
      const rows = await query(`SELECT data FROM users ORDER BY name, id`);
      return rows.map((r) => parseJson<User>(r.data));
    },

    async getUser(id) {
      const rows = await query(`SELECT data FROM users WHERE id = $1`, [id]);
      return rows[0] ? parseJson<User>(rows[0].data) : undefined;
    },

    async getUserByEmail(email) {
      const rows = await query(`SELECT data FROM users WHERE lower(email) = lower($1)`, [email.trim()]);
      return rows[0] ? parseJson<User>(rows[0].data) : undefined;
    },

    async saveUser(user) {
      try {
        await query(
          `INSERT INTO users (id, email, name, data) VALUES ($1, $2, $3, $4::jsonb)
           ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name, data = EXCLUDED.data`,
          [user.id, user.email, user.name, JSON.stringify(user)],
        );
      } catch (e) {
        if (sqlStateOf(e) === UNIQUE_VIOLATION) throw new StoreError("conflict", "Korisnik s tim e-mailom već postoji.");
        throw e;
      }
      return user;
    },

    async deleteUser(id) {
      await query(`DELETE FROM users WHERE id = $1`, [id]);
    },

    async appendActivity(event) {
      await query(`INSERT INTO activity_log (id, at, area, data) VALUES ($1, $2::timestamptz, $3, $4::jsonb)`, [
        event.id,
        event.at,
        event.area,
        JSON.stringify(event),
      ]);
    },

    async listActivity(area, { limit, before, actorId }) {
      const where: string[] = [];
      const params: unknown[] = [];
      if (area) where.push(`area = $${params.push(area)}`);
      if (before) where.push(`at < $${params.push(before)}::timestamptz`);
      if (actorId) where.push(`data->'actor'->>'id' = $${params.push(actorId)}`);
      const rows = await query(
        `SELECT data FROM activity_log ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY at DESC, id DESC LIMIT $${params.push(limit)}`,
        params,
      );
      return rows.map((r) => parseJson<ActivityEvent>(r.data));
    },
  };
}
