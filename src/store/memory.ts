/**
 * In-memory store for tests and local development. State lives on the
 * process global so the Next.js dev server keeps it across requests; `resetMemoryStore`
 * clears it between tests and `seedMemoryStore` preloads fixtures.
 */
import type { ActivityEvent } from "@/domain/activity";
import type { Partner, PartnerEntry } from "@/domain/partners";
import { type CompanyInfo, normalizeCompanyInfo } from "@/domain/companyInfo";
import type { Contract, ContractPerson } from "@/domain/contracts";
import type { PersonDocument } from "@/domain/documents";
import { monthOf, sortEntries, type AgentToken, type TimeEntry, type TimesheetSettings } from "@/domain/timesheet";
import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from "@/domain/settings";
import { normalizeSetup, type BrandImage, type BrandImageKey, type SetupState } from "@/domain/setup";
import type { Client, Invoice } from "@/domain/types";
import type { User } from "@/domain/users";
import { pdfUrl, StoreError, type Store, type UploadedPdf, type UploadPdfInput } from "./types";

interface StoredPdf {
  year: number;
  fileName: string;
  bytes: Uint8Array;
}

interface MemoryState {
  invoices: Map<string, Invoice>;
  clients: Map<string, Client>;
  pdfs: Map<string, StoredPdf>;
  settings?: Settings;
  companyInfo?: CompanyInfo;
  setup?: SetupState;
  brandImages: Map<BrandImageKey, BrandImage>;
  partners: Map<string, Partner>;
  entries: Map<string, PartnerEntry>;
  contractPeople: Map<string, ContractPerson>;
  contracts: Map<string, Contract>;
  contractFiles: Map<string, Uint8Array>;
  personDocuments: Map<string, PersonDocument>;
  personDocumentFiles: Map<string, Uint8Array>;
  timeEntries: Map<string, TimeEntry>;
  timesheetSettings: Map<string, TimesheetSettings>;
  agentTokens: Map<string, AgentToken>;
  users: Map<string, User>;
  activity: ActivityEvent[];
}

// The Next.js dev server compiles server actions and pages as separate module
// graphs, so module scope alone would give each its own copy; globalThis is
// the one scope they share within the process.
const STATE_KEY = Symbol.for("fakture.memoryStore");
const globalState = globalThis as typeof globalThis & { [STATE_KEY]?: MemoryState };
const state: MemoryState = (globalState[STATE_KEY] ??= {
  invoices: new Map(),
  clients: new Map(),
  pdfs: new Map(),
  partners: new Map(),
  entries: new Map(),
  contractPeople: new Map(),
  contracts: new Map(),
  contractFiles: new Map(),
  personDocuments: new Map(),
  personDocumentFiles: new Map(),
  timeEntries: new Map(),
  timesheetSettings: new Map(),
  agentTokens: new Map(),
  users: new Map(),
  brandImages: new Map(),
  activity: [],
});
// State created by an older build of the dev server lacks the newer maps.
state.partners ??= new Map();
state.entries ??= new Map();
state.contractPeople ??= new Map();
state.contracts ??= new Map();
state.contractFiles ??= new Map();
state.personDocuments ??= new Map();
state.personDocumentFiles ??= new Map();
state.timeEntries ??= new Map();
state.timesheetSettings ??= new Map();
state.agentTokens ??= new Map();
state.users ??= new Map();
state.brandImages ??= new Map();
state.activity ??= [];

const clone = <T>(value: T): T => structuredClone(value);

export function resetMemoryStore(): void {
  state.invoices.clear();
  state.clients.clear();
  state.pdfs.clear();
  state.settings = undefined;
  state.companyInfo = undefined;
  state.setup = undefined;
  state.brandImages.clear();
  state.partners.clear();
  state.entries.clear();
  state.contractPeople.clear();
  state.contracts.clear();
  state.contractFiles.clear();
  state.personDocuments.clear();
  state.personDocumentFiles.clear();
  state.timeEntries.clear();
  state.timesheetSettings.clear();
  state.agentTokens.clear();
  state.users.clear();
  state.activity.length = 0;
}

export function seedMemoryStore(seed: { invoices?: Invoice[]; clients?: Client[] }): void {
  for (const inv of seed.invoices ?? []) state.invoices.set(inv.id, clone(inv));
  for (const c of seed.clients ?? []) state.clients.set(c.id, clone(c));
}

export function createMemoryStore(): Store {
  return {
    async listInvoices() {
      return [...state.invoices.values()].map(clone);
    },

    async getInvoice(id) {
      const inv = state.invoices.get(id);
      return inv ? clone(inv) : undefined;
    },

    async appendInvoice(invoice) {
      if (state.invoices.has(invoice.id)) {
        throw new StoreError("conflict", `Faktura ${invoice.id} već postoji u evidenciji.`);
      }
      state.invoices.set(invoice.id, clone(invoice));
      return clone(invoice);
    },

    async updateInvoice(invoice) {
      if (!state.invoices.has(invoice.id)) {
        throw new StoreError("not_found", `Faktura ${invoice.id} nije pronađena u evidenciji.`);
      }
      state.invoices.set(invoice.id, clone(invoice));
      return clone(invoice);
    },

    async deleteInvoiceRow(id) {
      const pdfId = state.invoices.get(id)?.pdfFileId;
      state.invoices.delete(id);
      state.pdfs.delete(id);
      if (pdfId) state.pdfs.delete(pdfId);
    },

    // No await between the check and the writes, so two concurrent commits cannot both pass.
    async importHistory({ clients, invoices }) {
      if (state.invoices.size > 0) {
        throw new StoreError("conflict", "Evidencija već sadrži fakture; uvoz historije je moguć samo u praznu evidenciju.");
      }
      for (const c of clients) state.clients.set(c.id, clone(c));
      for (const inv of invoices) state.invoices.set(inv.id, clone(inv));
    },

    async listClients() {
      return [...state.clients.values()].map(clone);
    },

    async upsertClient(client) {
      state.clients.set(client.id, clone(client));
      return clone(client);
    },

    async deleteClient(id) {
      state.clients.delete(id);
    },

    async uploadPdf({ invoiceId, year, fileName, bytes, existingFileId }: UploadPdfInput): Promise<UploadedPdf> {
      const fileId = existingFileId ?? invoiceId;
      state.pdfs.set(fileId, { year, fileName, bytes: new Uint8Array(bytes) });
      return { fileId, url: pdfUrl(fileId) };
    },

    async getPdf(fileId) {
      const pdf = state.pdfs.get(fileId);
      if (!pdf) throw new StoreError("not_found", `PDF ${fileId} nije pronađen.`);
      return new Uint8Array(pdf.bytes);
    },

    async getSettings() {
      return normalizeSettings(state.settings ?? DEFAULT_SETTINGS);
    },

    async saveSettings(settings) {
      state.settings = normalizeSettings(settings);
      return clone(state.settings);
    },

    async getCompanyInfo() {
      return normalizeCompanyInfo(state.companyInfo);
    },

    async saveCompanyInfo(info) {
      state.companyInfo = normalizeCompanyInfo(info);
      return clone(state.companyInfo);
    },

    async getSetup() {
      return normalizeSetup(state.setup);
    },

    async saveSetup(setup) {
      state.setup = normalizeSetup(setup);
      return clone(state.setup);
    },

    async getBrandImage(key) {
      const image = state.brandImages.get(key);
      return image && { ...image, bytes: new Uint8Array(image.bytes) };
    },

    async saveBrandImage(key, image) {
      state.brandImages.set(key, { ...image, bytes: new Uint8Array(image.bytes) });
    },

    async listBrandImages() {
      return Object.fromEntries([...state.brandImages].map(([k, v]) => [k, v.updatedAt]));
    },

    async listPartners() {
      return [...state.partners.values()].map(clone);
    },

    async upsertPartner(partner) {
      state.partners.set(partner.id, clone(partner));
      return clone(partner);
    },

    async deletePartner(id) {
      state.partners.delete(id);
      for (const [entryId, e] of state.entries) if (e.partnerId === id) state.entries.delete(entryId);
    },

    async listEntries(partnerId) {
      return [...state.entries.values()].filter((e) => !partnerId || e.partnerId === partnerId).map(clone);
    },

    async upsertEntry(entry) {
      if (!state.partners.has(entry.partnerId)) throw new StoreError("not_found", "Partner nije pronađen.");
      state.entries.set(entry.id, clone(entry));
      return clone(entry);
    },

    async deleteEntry(id) {
      state.entries.delete(id);
    },

    async listContractPeople() {
      return [...state.contractPeople.values()].map(clone);
    },

    async upsertContractPerson(person) {
      state.contractPeople.set(person.id, clone(person));
      return clone(person);
    },

    async deleteContractPerson(id) {
      if ([...state.contracts.values()].some((c) => c.personId === id)) {
        throw new StoreError("conflict", "Osoba još ima ugovore.");
      }
      if ([...state.personDocuments.values()].some((d) => d.personId === id)) {
        throw new StoreError("conflict", "Osoba još ima dokumente.");
      }
      state.contractPeople.delete(id);
    },

    async listContracts() {
      return [...state.contracts.values()].map(clone);
    },

    async getContract(id) {
      const c = state.contracts.get(id);
      return c ? clone(c) : undefined;
    },

    async upsertContract(contract) {
      if (!state.contractPeople.has(contract.personId)) throw new StoreError("not_found", "Osoba nije pronađena.");
      state.contracts.set(contract.id, clone(contract));
      return clone(contract);
    },

    async deleteContract(id) {
      state.contracts.delete(id);
      state.contractFiles.delete(id);
    },

    async saveContractFile(contractId, bytes) {
      if (!state.contracts.has(contractId)) throw new StoreError("not_found", "Ugovor nije pronađen.");
      state.contractFiles.set(contractId, new Uint8Array(bytes));
    },

    async getContractFile(contractId) {
      const bytes = state.contractFiles.get(contractId);
      if (!bytes) throw new StoreError("not_found", "Fajl ugovora nije pronađen.");
      return new Uint8Array(bytes);
    },

    async deleteContractFile(contractId) {
      state.contractFiles.delete(contractId);
    },

    async listPersonDocuments(personId) {
      return [...state.personDocuments.values()].filter((d) => !personId || d.personId === personId).map(clone);
    },

    async getPersonDocument(id) {
      const d = state.personDocuments.get(id);
      return d ? clone(d) : undefined;
    },

    async savePersonDocument(document, bytes) {
      if (!state.contractPeople.has(document.personId)) throw new StoreError("not_found", "Osoba nije pronađena.");
      state.personDocuments.set(document.id, clone(document));
      if (bytes) state.personDocumentFiles.set(document.id, new Uint8Array(bytes));
      return clone(document);
    },

    async deletePersonDocument(id) {
      state.personDocuments.delete(id);
      state.personDocumentFiles.delete(id);
    },

    async getPersonDocumentFile(id) {
      const bytes = state.personDocumentFiles.get(id);
      if (!bytes) throw new StoreError("not_found", "Fajl dokumenta nije pronađen.");
      return new Uint8Array(bytes);
    },

    async listTimeEntries(userId, month) {
      const rows = [...state.timeEntries.values()].filter((e) => e.userId === userId && (!month || monthOf(e.date) === month));
      return sortEntries(rows).map(clone);
    },

    async listTimeEntryMonths(userId) {
      const months = new Set([...state.timeEntries.values()].filter((e) => e.userId === userId).map((e) => monthOf(e.date)));
      return [...months].sort().reverse();
    },

    async getTimeEntry(id) {
      const e = state.timeEntries.get(id);
      return e ? clone(e) : undefined;
    },

    async saveTimeEntry(entry) {
      state.timeEntries.set(entry.id, clone(entry));
      return clone(entry);
    },

    async deleteTimeEntry(id) {
      state.timeEntries.delete(id);
    },

    async replaceTimeEntries(userId, months, entries) {
      for (const [id, e] of state.timeEntries) if (e.userId === userId && months.includes(monthOf(e.date))) state.timeEntries.delete(id);
      for (const e of entries) state.timeEntries.set(e.id, clone(e));
    },

    async getTimesheetSettings(userId) {
      return clone(state.timesheetSettings.get(userId) ?? { userId, rates: [] });
    },

    async saveTimesheetSettings(settings) {
      state.timesheetSettings.set(settings.userId, clone(settings));
      return clone(settings);
    },

    async listAgentTokens(userId) {
      return [...state.agentTokens.values()].filter((t) => t.userId === userId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(clone);
    },

    async findAgentToken(hash) {
      const t = [...state.agentTokens.values()].find((x) => x.hash === hash);
      return t ? clone(t) : undefined;
    },

    async saveAgentToken(token) {
      state.agentTokens.set(token.id, clone(token));
      return clone(token);
    },

    async deleteAgentToken(id) {
      state.agentTokens.delete(id);
    },

    async listUsers() {
      return [...state.users.values()].map(clone).sort((a, b) => a.name.localeCompare(b.name, "bs") || a.id.localeCompare(b.id));
    },

    async getUser(id) {
      const u = state.users.get(id);
      return u ? clone(u) : undefined;
    },

    async getUserByEmail(email) {
      const key = email.trim().toLowerCase();
      const u = [...state.users.values()].find((x) => x.email.toLowerCase() === key);
      return u ? clone(u) : undefined;
    },

    async saveUser(user) {
      const key = user.email.toLowerCase();
      if ([...state.users.values()].some((x) => x.id !== user.id && x.email.toLowerCase() === key)) {
        throw new StoreError("conflict", "Korisnik s tim e-mailom već postoji.");
      }
      state.users.set(user.id, clone(user));
      return clone(user);
    },

    async deleteUser(id) {
      state.users.delete(id);
      for (const [k, e] of state.timeEntries) if (e.userId === id) state.timeEntries.delete(k);
      for (const [k, t] of state.agentTokens) if (t.userId === id) state.agentTokens.delete(k);
      state.timesheetSettings.delete(id);
    },

    async appendActivity(event) {
      state.activity.push(clone(event));
    },

    async listActivity(area, { limit, before, actorId }) {
      return state.activity
        .filter((e) => (!area || e.area === area) && (!before || e.at < before) && (!actorId || e.actor?.id === actorId))
        .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
        .slice(0, limit)
        .map(clone);
    },
  };
}
