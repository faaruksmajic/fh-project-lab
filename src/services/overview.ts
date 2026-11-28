/**
 * The Dashboard: one look at everything the viewer may open. Each block
 * follows the access of its own section, so a block the viewer cannot open
 * elsewhere is left out here too.
 */
import { contractStatus, type Contract, type ContractPerson } from "@/domain/contracts";
import type { ActivityEvent } from "@/domain/activity";
import type { PersonDocument } from "@/domain/documents";
import { balanceOf, invoiceEntries, normalizeEntry } from "@/domain/partners";
import { monthOf, monthTotals, type MonthTotals } from "@/domain/timesheet";
import type { Invoice } from "@/domain/types";
import { hasAccess, type User } from "@/domain/users";
import type { Store } from "@/store/types";
import { todayOf } from "./contracts";
import { MONTHS } from "./dashboard";

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "Maj", "Jun", "Jul", "Avg", "Sep", "Okt", "Nov", "Dec"];

export interface MonthBar {
  key: string;
  label: string;
  title: string;
  bamMinor: number;
  count: number;
}

export interface InvoiceBlock {
  year: number;
  /** Invoiced this year, BAM, stornirane left out. */
  invoicedMinor: number;
  count: number;
  /** Same period last year (1 Jan – today's date), for the change. */
  lastYearToDateMinor: number;
  unpaidMinor: number;
  unpaidCount: number;
  withoutBfCount: number;
  clients: number;
  bars: MonthBar[];
  /** Newest first, by when they were made. */
  recent: Pick<Invoice, "id" | "number" | "date" | "client" | "amountBamMinor" | "state" | "paymentStatus" | "createdAt">[];
  topClients: { name: string; amountMinor: number; count: number }[];
}

export interface HoursRow extends MonthTotals {
  userId: string;
  name: string;
}

export interface Overview {
  today: string;
  invoices?: InvoiceBlock;
  contracts?: { active: number; total: number; ending: (Contract & { person?: ContractPerson; daysLeft: number })[] };
  /** This month's hours: everyone's for the admin, otherwise the viewer's own. */
  hours?: { month: string; rows: HoursRow[] };
  documents?: { total: number; people: number; recent: (PersonDocument & { personName?: string })[] };
  partners?: { id: string; name: string; saldo: number }[];
  /** The admin's alone. */
  activity?: ActivityEvent[];
}

const notStorno = (i: Invoice) => i.state !== "Stornirana";
const sum = (rows: Invoice[]) => rows.reduce((s, i) => s + i.amountBamMinor, 0);

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function invoiceBlock(invoices: Invoice[], today: string): InvoiceBlock {
  const year = Number(today.slice(0, 4));
  const live = invoices.filter(notStorno);
  const thisYear = live.filter((i) => i.date.startsWith(`${year}-`));
  const lastYearToDate = live.filter((i) => i.date.startsWith(`${year - 1}-`) && i.date.slice(5) <= today.slice(5));
  const unpaid = live.filter((i) => i.paymentStatus === "Nije plaćena");

  const byClient = new Map<string, { name: string; amountMinor: number; count: number }>();
  for (const i of thisYear) {
    const key = i.client.name.trim().toLocaleLowerCase("bs");
    const g = byClient.get(key) ?? { name: i.client.name.trim(), amountMinor: 0, count: 0 };
    g.amountMinor += i.amountBamMinor;
    g.count += 1;
    byClient.set(key, g);
  }

  return {
    year,
    invoicedMinor: sum(thisYear),
    count: thisYear.length,
    lastYearToDateMinor: sum(lastYearToDate),
    unpaidMinor: sum(unpaid),
    unpaidCount: unpaid.length,
    withoutBfCount: thisYear.filter((i) => !i.bf?.trim()).length,
    clients: new Set(invoices.map((i) => i.client.name.trim().toLocaleLowerCase("bs"))).size,
    bars: MONTHS.map((name, m) => {
      const rows = thisYear.filter((i) => Number(i.date.slice(5, 7)) === m + 1);
      return { key: `${year}-${String(m + 1).padStart(2, "0")}`, label: MONTHS_SHORT[m], title: `${name} ${year}`, bamMinor: sum(rows), count: rows.length };
    }),
    recent: [...invoices]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.seq - a.seq)
      .slice(0, 8)
      .map(({ id, number, date, client, amountBamMinor, state, paymentStatus, createdAt }) => ({ id, number, date, client, amountBamMinor, state, paymentStatus, createdAt })),
    topClients: [...byClient.values()].sort((a, b) => b.amountMinor - a.amountMinor).slice(0, 5),
  };
}

export async function buildOverview(
  deps: { store: Store; rawStore: Store; now?: () => Date },
  viewer: Pick<User, "id" | "name" | "role" | "access">,
): Promise<Overview> {
  const { store, rawStore } = deps;
  const today = todayOf((deps.now ?? (() => new Date()))());
  const can = (s: Parameters<typeof hasAccess>[1]) => hasAccess(viewer, s);
  const isAdmin = viewer.role === "admin";
  const overview: Overview = { today };

  const invoicesP = can("fakture") || can("evidencija") ? store.listInvoices() : undefined;

  await Promise.all([
    (async () => {
      if (!invoicesP) return;
      overview.invoices = invoiceBlock(await invoicesP, today);
    })(),
    (async () => {
      if (!can("ugovori")) return;
      const [contracts, people] = await Promise.all([store.listContracts(), store.listContractPeople()]);
      const active = contracts.filter((c) => contractStatus(c, today) === "aktivan");
      overview.contracts = {
        active: active.length,
        total: contracts.length,
        ending: active
          .filter((c) => c.endDate && daysBetween(today, c.endDate) <= 60)
          .map((c) => ({ ...c, person: people.find((p) => p.id === c.personId), daysLeft: daysBetween(today, c.endDate!) }))
          .sort((a, b) => a.daysLeft - b.daysLeft),
      };
    })(),
    (async () => {
      if (!can("timesheet")) return;
      const month = monthOf(today);
      const users = isAdmin ? (await rawStore.listUsers()).filter((u) => u.active && hasAccess(u, "timesheet")) : [viewer];
      const rows = await Promise.all(
        users.map(async (u) => {
          const [entries, settings] = await Promise.all([store.listTimeEntries(u.id, month), store.getTimesheetSettings(u.id)]);
          return { userId: u.id, name: u.name, ...monthTotals(entries, settings.rates) };
        }),
      );
      overview.hours = { month, rows: rows.sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name, "bs")) };
    })(),
    (async () => {
      if (!can("dokumenti")) return;
      const [documents, people] = await Promise.all([store.listPersonDocuments(), store.listContractPeople()]);
      overview.documents = {
        total: documents.length,
        people: people.length,
        recent: [...documents]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 5)
          .map((d) => ({ ...d, personName: people.find((p) => p.id === d.personId)?.name })),
      };
    })(),
    (async () => {
      if (!can("obracun") || !invoicesP) return;
      const [partners, entries, invoices] = await Promise.all([store.listPartners(), store.listEntries(), invoicesP]);
      const all = [...entries.map(normalizeEntry), ...invoiceEntries(invoices)];
      overview.partners = partners
        .map((p) => ({ id: p.id, name: p.name, saldo: balanceOf(all.filter((e) => e.partnerId === p.id)).saldo }))
        .sort((a, b) => a.name.localeCompare(b.name, "bs"));
    })(),
    (async () => {
      if (!isAdmin) return;
      overview.activity = await rawStore.listActivity(undefined, { limit: 10 });
    })(),
  ]);
  return overview;
}
