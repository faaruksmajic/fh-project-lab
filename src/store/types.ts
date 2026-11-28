/**
 * Persistence boundary. One implementation keeps everything in Postgres
 * (register rows, clients and PDF bytes); the other keeps it in process
 * memory for tests and local development. Services never talk to the
 * database directly.
 */
import type { ActivityArea, ActivityEvent, ActivityQuery } from "@/domain/activity";
import type { Partner, PartnerEntry } from "@/domain/partners";
import type { CompanyInfo } from "@/domain/companyInfo";
import type { Contract, ContractPerson } from "@/domain/contracts";
import type { PersonDocument } from "@/domain/documents";
import type { Settings } from "@/domain/settings";
import type { BrandImage, BrandImageKey, SetupState } from "@/domain/setup";
import type { AgentToken, TimeEntry, TimesheetSettings } from "@/domain/timesheet";
import type { Client, Invoice } from "@/domain/types";
import type { User } from "@/domain/users";

export interface UploadPdfInput {
  /** The invoice the PDF belongs to; its id is also the PDF's stable id. */
  invoiceId: string;
  /** Year of the invoice; kept for the file naming convention, not used for placement. */
  year: number;
  fileName: string;
  bytes: Uint8Array;
  /** When set, the existing file's content and name are replaced so its link stays stable. */
  existingFileId?: string;
}

export interface UploadedPdf {
  fileId: string;
  /** App-relative URL that streams the PDF. */
  url: string;
}

export interface ImportHistoryInput {
  /** Clients that no saved client matched by name; written together with the invoices. */
  clients: Client[];
  invoices: Invoice[];
}

export interface Store {
  /** All register rows in insertion order (storno and imported rows included). */
  listInvoices(): Promise<Invoice[]>;
  getInvoice(id: string): Promise<Invoice | undefined>;
  /**
   * Appends a new row; the number must already be assigned by the caller.
   * Fails with `conflict` when the id, or the Seq of a non-imported row, is already taken.
   */
  appendInvoice(invoice: Invoice): Promise<Invoice>;
  /** Rewrites the row whose ID matches; fails with `not_found` otherwise. */
  updateInvoice(invoice: Invoice): Promise<Invoice>;
  /** Removes the row whose ID matches, and its PDF; unknown IDs are ignored. */
  deleteInvoiceRow(id: string): Promise<void>;
  /**
   * History import: writes the clients and the rows atomically, and only into an
   * empty register; fails with `conflict` when any invoice row already exists.
   */
  importHistory(input: ImportHistoryInput): Promise<void>;

  listClients(): Promise<Client[]>;
  upsertClient(client: Client): Promise<Client>;
  /** Removes a client record; unknown IDs are ignored. Invoices keep their own client snapshot. */
  deleteClient(id: string): Promise<void>;

  uploadPdf(input: UploadPdfInput): Promise<UploadedPdf>;
  getPdf(fileId: string): Promise<Uint8Array>;

  /** App settings; defaults when nothing has been saved yet. */
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<Settings>;

  /** Info firme; defaults when nothing has been saved yet. */
  getCompanyInfo(): Promise<CompanyInfo>;
  saveCompanyInfo(info: CompanyInfo): Promise<CompanyInfo>;

  /** Podešavanje firme: which steps are done or skipped; nothing marked when nothing was saved. */
  getSetup(): Promise<SetupState>;
  saveSetup(state: SetupState): Promise<SetupState>;
  /** Uploaded logo, stamp and signature; undefined while the placeholder is in use. */
  getBrandImage(key: BrandImageKey): Promise<BrandImage | undefined>;
  saveBrandImage(key: BrandImageKey, image: BrandImage): Promise<void>;
  /** When each uploaded image last changed, without the bytes. */
  listBrandImages(): Promise<Partial<Record<BrandImageKey, string>>>;

  /** Obračun sa partnerima: partners sharing in the income, and their hand-entered amounts. */
  listPartners(): Promise<Partner[]>;
  upsertPartner(partner: Partner): Promise<Partner>;
  /** Removes the partner together with all their entries; unknown IDs are ignored. */
  deletePartner(id: string): Promise<void>;
  /** Every entry, or only the partner's when `partnerId` is given. */
  listEntries(partnerId?: string): Promise<PartnerEntry[]>;
  upsertEntry(entry: PartnerEntry): Promise<PartnerEntry>;
  deleteEntry(id: string): Promise<void>;

  /** Ugovori: the people contracts are assigned to, and the contracts themselves. */
  listContractPeople(): Promise<ContractPerson[]>;
  upsertContractPerson(person: ContractPerson): Promise<ContractPerson>;
  /** Fails with `conflict` while the person still holds contracts or documents; unknown IDs are ignored. */
  deleteContractPerson(id: string): Promise<void>;
  listContracts(): Promise<Contract[]>;
  getContract(id: string): Promise<Contract | undefined>;
  /** Fails with `not_found` when the contract's person does not exist. */
  upsertContract(contract: Contract): Promise<Contract>;
  /** Removes the contract and its file; unknown IDs are ignored. */
  deleteContract(id: string): Promise<void>;
  /** Replaces the contract's file; fails with `not_found` when the contract does not exist. */
  saveContractFile(contractId: string, bytes: Uint8Array): Promise<void>;
  getContractFile(contractId: string): Promise<Uint8Array>;
  deleteContractFile(contractId: string): Promise<void>;

  /** Dokumenti: files kept in a person's folder. */
  /** Every document, or only the person's when `personId` is given. */
  listPersonDocuments(personId?: string): Promise<PersonDocument[]>;
  getPersonDocument(id: string): Promise<PersonDocument | undefined>;
  /** Saves the record, and the file's bytes when given; fails with `not_found` when the person does not exist. */
  savePersonDocument(document: PersonDocument, bytes?: Uint8Array): Promise<PersonDocument>;
  /** Removes the document and its file; unknown IDs are ignored. */
  deletePersonDocument(id: string): Promise<void>;
  getPersonDocumentFile(id: string): Promise<Uint8Array>;

  /** Timesheet: each user's own rows, one per day of work. */
  /** The user's rows, oldest first; only the month's when `month` (`YYYY-MM`) is given. */
  listTimeEntries(userId: string, month?: string): Promise<TimeEntry[]>;
  /** Months (`YYYY-MM`) the user has rows in, newest first. */
  listTimeEntryMonths(userId: string): Promise<string[]>;
  getTimeEntry(id: string): Promise<TimeEntry | undefined>;
  saveTimeEntry(entry: TimeEntry): Promise<TimeEntry>;
  /** Unknown IDs are ignored. */
  deleteTimeEntry(id: string): Promise<void>;
  /** Atomically replaces the user's rows in those months with `entries` (an Excel import). */
  replaceTimeEntries(userId: string, months: string[], entries: TimeEntry[]): Promise<void>;
  /** Satnica; no rates when nothing has been saved yet. */
  getTimesheetSettings(userId: string): Promise<TimesheetSettings>;
  saveTimesheetSettings(settings: TimesheetSettings): Promise<TimesheetSettings>;

  /** Claude Code tokens; the plain token is never stored, only its hash. */
  listAgentTokens(userId: string): Promise<AgentToken[]>;
  findAgentToken(hash: string): Promise<AgentToken | undefined>;
  saveAgentToken(token: AgentToken): Promise<AgentToken>;
  /** Unknown IDs are ignored. */
  deleteAgentToken(id: string): Promise<void>;

  /** Korisnici, sorted by name. */
  listUsers(): Promise<User[]>;
  getUser(id: string): Promise<User | undefined>;
  /** Case-insensitive. */
  getUserByEmail(email: string): Promise<User | undefined>;
  /** Fails with `conflict` when another user already has the e-mail. */
  saveUser(user: User): Promise<User>;
  /** Unknown IDs are ignored. */
  deleteUser(id: string): Promise<void>;

  /** Dnevnik izmjena. */
  appendActivity(event: ActivityEvent): Promise<void>;
  /** The area's events (every area's when undefined), newest first; `before` (an ISO time) pages back to older ones. */
  listActivity(area: ActivityArea | undefined, options: ActivityQuery): Promise<ActivityEvent[]>;
}

export type StoreErrorCode = "not_found" | "conflict";

export class StoreError extends Error {
  readonly code: StoreErrorCode;

  constructor(code: StoreErrorCode, message: string) {
    super(message);
    this.name = "StoreError";
    this.code = code;
  }
}

export const pdfUrl = (invoiceId: string): string => `/api/pdf/${encodeURIComponent(invoiceId)}`;
