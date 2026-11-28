/**
 * Data-level access check for non-admin users. Every page and action already
 * checks the path it was opened on, but a server action can be posted from
 * any page, so the store itself refuses data outside the user's sections.
 * Each method names the sections that may use it; typing the table by
 * `keyof Store` means a new store method does not compile until it is listed.
 */
import { ForbiddenError } from "@/auth/session";
import { homePath, type Section, type User } from "@/domain/users";
import type { Store } from "./types";

/** Sections, any signed-in user, or the admin alone. */
type Rule = readonly Section[] | "any" | "admin";

/** Fakture and everything built on the invoice register. */
const REGISTER: readonly Section[] = ["fakture", "klijenti", "evidencija", "obracun", "uvoz"];

const RULES: Record<keyof Store, Rule> = {
  listInvoices: REGISTER,
  getInvoice: REGISTER,
  appendInvoice: ["fakture"],
  updateInvoice: ["fakture", "klijenti", "uvoz"],
  deleteInvoiceRow: ["fakture"],
  importHistory: ["uvoz"],
  listClients: REGISTER,
  upsertClient: ["fakture", "klijenti", "uvoz"],
  deleteClient: ["klijenti"],
  uploadPdf: ["fakture", "uvoz"],
  getPdf: ["fakture"],
  getSettings: "any",
  saveSettings: ["postavke"],
  getCompanyInfo: "any",
  saveCompanyInfo: ["firma"],
  getSetup: "any",
  saveSetup: ["firma"],
  // The routes serving the stamp and signature check potpisivanje/firma themselves.
  getBrandImage: "any",
  saveBrandImage: ["firma"],
  listBrandImages: "any",
  listPartners: ["obracun", "fakture"],
  upsertPartner: ["obracun"],
  deletePartner: ["obracun"],
  listEntries: ["obracun"],
  upsertEntry: ["obracun", "fakture"],
  deleteEntry: ["obracun"],
  listContractPeople: ["ugovori", "dokumenti"],
  upsertContractPerson: ["ugovori", "dokumenti"],
  deleteContractPerson: ["ugovori", "dokumenti"],
  listContracts: ["ugovori"],
  getContract: ["ugovori"],
  upsertContract: ["ugovori"],
  deleteContract: ["ugovori"],
  saveContractFile: ["ugovori"],
  getContractFile: ["ugovori"],
  deleteContractFile: ["ugovori"],
  listPersonDocuments: ["dokumenti"],
  getPersonDocument: ["dokumenti"],
  savePersonDocument: ["dokumenti"],
  deletePersonDocument: ["dokumenti"],
  getPersonDocumentFile: ["dokumenti"],
  // Whose rows: the services let a non-admin reach only their own.
  listTimeEntries: ["timesheet"],
  listTimeEntryMonths: ["timesheet"],
  getTimeEntry: ["timesheet"],
  saveTimeEntry: ["timesheet"],
  deleteTimeEntry: ["timesheet"],
  replaceTimeEntries: ["timesheet"],
  getTimesheetSettings: ["timesheet"],
  saveTimesheetSettings: ["timesheet"],
  // Tokens are handled on the user's own profile and by the agent endpoint, both on the unguarded store.
  listAgentTokens: "admin",
  findAgentToken: "admin",
  saveAgentToken: "admin",
  deleteAgentToken: "admin",
  listUsers: "admin",
  getUser: "admin",
  getUserByEmail: "admin",
  saveUser: "admin",
  deleteUser: "admin",
  // Every change is logged, whoever makes it; reading the log is on the Postavke page.
  appendActivity: "any",
  listActivity: ["postavke"],
};

function allowed(user: User, rule: Rule): boolean {
  if (rule === "any") return true;
  if (rule === "admin") return false;
  return rule.some((s) => user.access.includes(s));
}

/** The store as the user may use it; the admin gets it unchanged. */
export function guardStore(store: Store, user: User): Store {
  if (user.role === "admin") return store;
  return new Proxy(store, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== "function") return value;
      const rule = RULES[prop as keyof Store];
      const deny = async () => {
        throw new ForbiddenError(homePath(user));
      };
      if (!rule || !allowed(user, rule)) return deny;
      // The users' log names people and their access, and the log of every area is the Logovi page; both stay with the admin.
      if (prop === "listActivity") {
        return (area: Parameters<Store["listActivity"]>[0], options: Parameters<Store["listActivity"]>[1]) =>
          !area || area === "korisnici" ? deny() : target.listActivity(area, options);
      }
      return value.bind(target);
    },
  });
}
