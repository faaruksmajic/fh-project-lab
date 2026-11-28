/**
 * Company details printed on every invoice. This is the only place they live;
 * These are only the fallbacks: the values entered in Podešavanje firme / Info firme
 * (stored in the database) are what invoices print, see `invoiceCompany`.
 */
export const company = {
  legalName: "FH Project Lab",
  shortName: "FH Project Lab",
  /** Account holder name as printed in the bank block of foreign invoices. */
  bankAccountHolder: "FH PROJECT LAB",
  address: "",
  phone: "",
  email: "",
  idNumber: "",
  /** Žiro račun / account number at Addiko Bank. */
  bankAccount: "",
  bankName: "",
  /** Bank name and address as printed on foreign invoices. */
  bankAddress: "",
  /** City and country of the bank, its own line on foreign invoices. */
  bankCity: "",
  swift: "",
  iban: "",
  responsiblePerson: "",
  /** Days the client has to raise a complaint ("Reklamacija N dana"). */
  complaintDays: 5,
} as const;

/** Fixed texts on the domestic (Bosnian) invoice. */
export const domesticTexts = {
  electronic: "Ovaj račun je generiran elektronski i valjan je bez pečata i potpisa.",
} as const;

/** Fixed texts on the foreign (English) invoice. */
export const foreignTexts = {
  vatExemption:
    "Exempt from payment of VAT in accordance with Article 15, Sa 4, point c., of the Law on Value Added Tax of the Bosnia and Herzegovina.",
  /** Default source of the exchange rate; the rate itself is appended per invoice. */
  defaultRateNote:
    "Conversion to BAM at the middle exchange rate of the Central Bank of Bosnia and Herzegovina (CBBH)",
  paymentIntro: "Payment will be made to the following bank:",
  electronic:
    "Bill/ invoice was published electronically and is valid without the stamp and signature.",
} as const;

/** The company block an invoice prints: the saved Info firme values over the fallbacks above. */
export interface InvoiceCompany {
  legalName: string;
  shortName: string;
  bankAccountHolder: string;
  address: string;
  phone: string;
  email: string;
  idNumber: string;
  bankAccount: string;
  bankName: string;
  bankAddress: string;
  bankCity: string;
  swift: string;
  iban: string;
  responsiblePerson: string;
  complaintDays: number;
}

/** "<Naziv> nije u PDV sistemu ..." for the domestic invoice. */
export function domesticVatExemption(c: Pick<InvoiceCompany, "shortName" | "legalName">): string {
  return `${c.shortName || c.legalName} nije u PDV sistemu, oslobođen prema članu 57. Zakona o PDV-u.`;
}
