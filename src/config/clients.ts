import type { Client } from "@/domain/types";

/** Client data as printed on the company's earlier invoices. */
export type ClientDetails = Partial<Omit<Client, "id" | "name">>;

/**
 * Canonical client names. Every spelling listed under a client (compared
 * case- and whitespace-insensitively) is the same company: the history import
 * maps them to the canonical name, and existing records are merged into it.
 * `details` fill the client's empty fields; the invoice kind, currency, language
 * and payment term are set only on a record whose address was never filled in.
 */
export const CANONICAL_CLIENTS: { name: string; aliases: string[]; details?: ClientDetails }[] = [
  {
    name: "Lupon Technologies d.o.o.",
    aliases: ["Lupon Tech", "LuponTech", "Lupon Technologies", "Lupon Technologies doo"],
    details: {
      address: "Bratstvo I 6, 10410, Velika Gorica, Hrvatska",
      idNumber: "18397783239",
      kind: "inostrana",
      currency: "EUR",
      language: "en",
    },
  },
  {
    name: "Lupon Ventures d.o.o.",
    aliases: ["Lupon Ventures", "Lupon Sarajevo", "Lupon Ventures doo"],
    details: {
      address: "Trg Solidarnosti 4, 71000 Sarajevo",
      idNumber: "4227619600001",
      vatNumber: "227619600001",
      kind: "domaca",
      currency: "BAM",
      paymentTermDays: 7,
      language: "bs",
    },
  },
  {
    name: "Horvath Saudi Arabia LLC",
    aliases: ["Horvat", "Horvath"],
    details: {
      address: "Riyadh Business Front, 8884 Airport Road\nGround Floor, Building S4 (Servcorp)\n13413 Riyadh, Kingdom of Saudi Arabia",
      kind: "inostrana",
      currency: "SAR",
      paymentTermDays: 45,
      language: "en",
    },
  },
  {
    name: "Finrelay",
    aliases: ["FINRELAY"],
    details: {
      address: "9 Hr. Stanchev str, 1000 Sofia, Bulgaria",
      idNumber: "207421776",
      kind: "inostrana",
      currency: "EUR",
      language: "en",
    },
  },
  {
    name: "Effective Digital",
    aliases: ["Effective digital", "EFFECTIVE DIGITAL"],
    details: {
      address: "Nova cesta 62/1, 10000 Zagreb",
      idNumber: "37884244030",
      kind: "inostrana",
      currency: "EUR",
      language: "en",
    },
  },
  {
    name: "PCMC Engineering d.o.o.",
    aliases: ["Pcmc", "PCMC", "PCMC Engineering"],
    details: {
      address: "Ul. Branilaca Sarajeva 45, 71103 Sarajevo",
      idNumber: "4202947950009",
      vatNumber: "202947950009",
      kind: "domaca",
      currency: "BAM",
      paymentTermDays: 7,
      language: "bs",
    },
  },
];
