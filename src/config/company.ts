/**
 * Company details printed on every invoice. This is the only place they live;
 * TODO: fill in FH Project Lab's real details before issuing invoices.
 */
export const company = {
  legalName: "FH Project Lab",
  shortName: "FH Project Lab",
  /** Account holder name as printed in the bank block of foreign invoices. */
  bankAccountHolder: "FH PROJECT LAB",
  address: "TODO adresa",
  phone: "TODO telefon",
  email: "TODO email",
  idNumber: "TODO ID broj",
  /** Žiro račun / account number at Addiko Bank. */
  bankAccount: "TODO žiro račun",
  bankName: "TODO banka",
  /** Bank name and address as printed on foreign invoices. */
  bankAddress: "TODO banka i adresa banke",
  swift: "TODO SWIFT",
  iban: "TODO IBAN",
  responsiblePerson: "TODO odgovorno lice",
  /** Days the client has to raise a complaint ("Reklamacija N dana"). */
  complaintDays: 5,
} as const;

/** Fixed texts on the domestic (Bosnian) invoice. */
export const domesticTexts = {
  vatExemption: "FH Project Lab nije u PDV sistemu, oslobođen prema članu 57. Zakona o PDV-u.",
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
