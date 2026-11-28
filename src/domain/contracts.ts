/**
 * Ugovori: contracts the firm keeps, each assigned to one person (a
 * contractor, an employee, a partner's representative). The people live on
 * their own list so one person can hold several contracts over time.
 */

export interface ContractPerson {
  id: string;
  name: string;
  /** What the person is to the firm, e.g. "Saradnik" or "Direktor". */
  role?: string;
  email?: string;
  phone?: string;
  /**
   * Dokumenti: the user account whose sihterice are the person's, and the
   * Obračun partner whose invoices are the person's. Absent: matched by name;
   * `null`: chosen "nije povezano".
   */
  userId?: string | null;
  partnerId?: string | null;
}

export interface ContractFile {
  name: string;
  /** MIME type as uploaded, e.g. `application/pdf`. */
  type: string;
  size: number;
}

export interface Contract {
  id: string;
  title: string;
  personId: string;
  /** Vrsta ugovora, e.g. "Ugovor o djelu"; free text with suggestions. */
  kind?: string;
  /** `YYYY-MM-DD` */
  startDate: string;
  /** `YYYY-MM-DD`; absent for a contract on indefinite time. */
  endDate?: string;
  note?: string;
  /** The scanned or signed document, when one was attached. */
  file?: ContractFile;
  createdAt: string;
}

export const CONTRACT_KINDS = ["Ugovor o djelu", "Ugovor o radu", "Autorski ugovor", "Ugovor o saradnji", "Ugovor o povjerljivosti (NDA)"];

export type ContractStatus = "aktivan" | "istekao" | "buduci";

export const CONTRACT_STATUS_LABEL: Record<ContractStatus, string> = { aktivan: "Aktivan", istekao: "Istekao", buduci: "Počinje" };

/** Where the contract stands on `today` (`YYYY-MM-DD`); the end date is the last day it holds. */
export function contractStatus(contract: Pick<Contract, "startDate" | "endDate">, today: string): ContractStatus {
  if (contract.startDate > today) return "buduci";
  if (contract.endDate && contract.endDate < today) return "istekao";
  return "aktivan";
}

/** Newest start first; same-day contracts by title. */
export function sortContracts(contracts: Contract[]): Contract[] {
  return [...contracts].sort((a, b) => b.startDate.localeCompare(a.startDate) || a.title.localeCompare(b.title, "bs"));
}

/** 389 → "389 B", 52000 → "51 KB", 3.2 MB → "3,1 MB". */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

export const contractFileUrl = (contractId: string): string => `/api/ugovori/${encodeURIComponent(contractId)}/fajl`;

/** "1 ugovor", "3 ugovora", "5 ugovora", "21 ugovor". */
export function ugovoraLabel(n: number): string {
  const ten = n % 10;
  const hundred = n % 100;
  return ten === 1 && hundred !== 11 ? `${n} ugovor` : `${n} ugovora`;
}
