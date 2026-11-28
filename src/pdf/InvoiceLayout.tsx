/**
 * The one invoice layout, after FH Project Lab's own invoices: the issuer at
 * top left and a large "INVOICE # n" at top right; Bill To on the left with
 * Date and a grey Balance Due bar on the right; a dark-headed items table;
 * the totals right-aligned under it; and the payment details as Notes.
 * Foreign invoices print in English, domestic ones in Bosnian with the texts
 * Bosnian invoices must carry. Every amount is printed exactly as entered.
 * Measurements are PDF points on A4, taken from the original invoices.
 */
import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/stylesheet";
import { domesticTexts, domesticVatExemption, foreignTexts, type InvoiceCompany } from "@/config/company";
import { formatMoney, lineAmounts } from "@/domain/money";
import type { Invoice, IsoDate } from "@/domain/types";
import { FONT_FAMILY, type TemplateProps } from "./common";

const INK = "#333333";
const MUTED = "#777777";
const BAR = "#f4f4f4";
const HEAD = "#3c3c3c";

/** Where the right-hand numbers end, measured from the page's left edge: 552pt. */
const PAGE_LEFT = 47;
const PAGE_RIGHT = 43;
/** The table and the Balance Due bar reach further out than the text, as on the originals. */
const TABLE_BLEED_LEFT = 18;
const TABLE_BLEED_RIGHT = 15;
const BAR_BLEED_RIGHT = 19;
/** Value column: from the label's right edge (450pt) to where the numbers end (552pt). */
const VALUE_WIDTH = 102;
/** Right-hand block (Date, Balance Due) starts at 309pt; its labels end at 450pt. */
const META_WIDTH = 552 - 309;
const LABEL_WIDTH = META_WIDTH - VALUE_WIDTH;

const s = StyleSheet.create({
  page: { fontFamily: FONT_FAMILY, fontSize: 10, color: INK, paddingTop: 22, paddingLeft: PAGE_LEFT, paddingRight: PAGE_RIGHT, paddingBottom: 40 },
  line: { fontSize: 10, lineHeight: 1.18 },
  bold: { fontWeight: 700 },
  muted: { color: MUTED },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  title: { fontSize: 34, lineHeight: 1, textAlign: "right", color: INK, marginTop: 2 },
  titleNumber: { fontSize: 12, color: MUTED, textAlign: "right", marginTop: 6, paddingRight: 3 },
  meta: { flexDirection: "row", marginTop: 34 },
  billTo: { flexGrow: 1, flexShrink: 1, marginTop: 13, paddingRight: 24 },
  metaRight: { width: META_WIDTH },
  metaRow: { flexDirection: "row", paddingVertical: 4 },
  metaLabel: { width: LABEL_WIDTH, textAlign: "right", color: MUTED },
  metaValue: { width: VALUE_WIDTH, textAlign: "right" },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: BAR,
    borderRadius: 3,
    marginTop: 4,
    marginRight: -BAR_BLEED_RIGHT,
    paddingRight: BAR_BLEED_RIGHT,
    paddingVertical: 6,
  },
  barText: { fontSize: 11.5, fontWeight: 700 },
  table: { marginTop: 34, marginLeft: -TABLE_BLEED_LEFT, marginRight: -TABLE_BLEED_RIGHT },
  tableHead: { flexDirection: "row", backgroundColor: HEAD, borderRadius: 3, minHeight: 20 },
  th: { color: "#ffffff", fontSize: 9.5, paddingVertical: 5 },
  thDivider: { borderLeftWidth: 0.6, borderLeftColor: "#555555" },
  row: { flexDirection: "row", paddingTop: 7 },
  colItem: { flexGrow: 1, flexShrink: 1, paddingLeft: 14, paddingRight: 10 },
  colQty: { width: 73, paddingLeft: 14 },
  colNum: { width: 73, paddingRight: TABLE_BLEED_RIGHT, textAlign: "right" },
  td: { fontSize: 9.5, lineHeight: 1.25 },
  totals: { marginTop: 46 },
  totalRow: { flexDirection: "row", justifyContent: "flex-end", paddingVertical: 5 },
  notes: { marginTop: 42 },
});

type Lang = "en" | "bs";

const LABELS = {
  en: {
    title: "INVOICE",
    billTo: "Bill To:",
    date: "Date:",
    terms: "Payment Terms:",
    delivery: "Delivery:",
    balance: "Balance Due:",
    item: "Item",
    quantity: "Quantity",
    rate: "Rate",
    amount: "Amount",
    subtotal: "Subtotal:",
    tax: "Tax",
    wht: "Withholding tax",
    total: "Total:",
    notes: "Notes:",
    days: (n: number) => `${n} days`,
  },
  bs: {
    title: "RAČUN",
    billTo: "Kupac:",
    date: "Datum:",
    terms: "Rok plaćanja:",
    delivery: "Uslovi isporuke:",
    balance: "Za plaćanje:",
    item: "Stavka",
    quantity: "Količina",
    rate: "Cijena",
    amount: "Iznos",
    subtotal: "Iznos bez PDV-a:",
    tax: "PDV",
    wht: "Porez po odbitku",
    total: "Ukupno:",
    notes: "Napomene:",
    days: (n: number) => `${n} dana`,
  },
} as const;

const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `2026-06-19` -> `Jun 19, 2026` (en) or `19.06.2026.` (bs). */
export function invoiceDate(iso: IsoDate, lang: Lang): string {
  const [y, m, d] = iso.split("-");
  return lang === "en" ? `${EN_MONTHS[Number(m) - 1]} ${Number(d)}, ${y}` : `${d}.${m}.${y}.`;
}

const SYMBOLS: Record<string, string> = { EUR: "€", USD: "$", GBP: "£" };

/** Amounts as entered: `€3,712.00` / `SAR 54,000.00` in English, `9779,00 BAM` in Bosnian. */
export function money(minor: number, currency: string, lang: Lang): string {
  if (lang === "bs") return `${formatMoney(minor)} ${currency}`;
  const abs = Math.abs(minor);
  const major = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const body = `${major}.${String(abs % 100).padStart(2, "0")}`;
  const symbol = SYMBOLS[currency];
  return `${minor < 0 ? "-" : ""}${symbol ? symbol : `${currency} `}${body}`;
}

/** Croatian companies are identified by their OIB; everyone else gets a plain "ID". */
export function idLabel(address: string, lang: Lang): string {
  if (/hrvatska|croatia/i.test(address)) return "OIB";
  return lang === "bs" ? "ID broj" : "ID";
}

/**
 * Exchange-rate note as printed: the text the user entered. Invoices created
 * before manual entry stored a rate, which is still appended to their note.
 */
export function conversionNote(invoice: Invoice): string {
  if (!invoice.rate) return invoice.rateNote?.trim() ?? "";
  const rateLine = `1 ${invoice.currency} = ${invoice.rate.replace(".", ",")} BAM`;
  const source = invoice.rateNote?.trim() || foreignTexts.defaultRateNote;
  if (source.includes(rateLine)) return source;
  return `${source.replace(/[\s:.]+$/, "")}: ${rateLine}`;
}

/** "OBRTNIČKA DJELATNOST: FH PROJECT LAB vl. Hadžiahmetović Fatima" prints its owner on a line of its own, as on the originals. */
function issuerLines(company: InvoiceCompany): { bold: string; rest: string[] } {
  const owner = company.responsiblePerson.trim();
  const name = company.legalName.trim();
  const address = company.address.split("\n").map((l) => l.trim()).filter(Boolean);
  if (owner && name.endsWith(owner) && name.length > owner.length) {
    return { bold: name.slice(0, -owner.length).trim(), rest: [owner, ...address] };
  }
  return { bold: name, rest: address };
}

function Lines({ lines, style }: { lines: string[]; style?: Style }) {
  return (
    <>
      {lines.map((l, i) =>
        // An empty line is a gap of one line's height, separating blocks inside the notes.
        l ? (
          <Text key={i} style={[s.line, style ?? {}]}>
            {l}
          </Text>
        ) : (
          <View key={i} style={{ height: 12 }} />
        ),
      )}
    </>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.metaRow}>
      <Text style={[s.line, s.metaLabel]}>{label}</Text>
      <Text style={[s.line, s.metaValue]}>{value}</Text>
    </View>
  );
}

function notesFor(invoice: Invoice, company: InvoiceCompany, lang: Lang): string[] {
  const join = (label: string, value: string) => (value.trim() ? [`${label}${value.trim()}`] : []);
  const address = company.address.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lang === "en") {
    const rate = conversionNote(invoice);
    return [
      ...join("Beneficiary bank name: ", company.bankName),
      ...join("Beneficiary bank address: ", company.bankAddress),
      ...join("City and country: ", company.bankCity),
      ...join("Beneficiary bank BIC code: ", company.swift),
      ...join("IBAN code: ", company.iban),
      "",
      "Beneficiary name:",
      company.legalName,
      ...address,
      ...(rate ? ["", rate, `Total BAM: ${money(invoice.totals.bamMinor, "BAM", "bs")}`] : []),
    ];
  }
  return [
    domesticVatExemption(company),
    "",
    `Rok plaćanja ${invoice.paymentTermDays} dana. Reklamacija ${company.complaintDays} dana.`,
    ...join("Žiro račun broj ", company.bankAccount),
    ...join("Banka: ", company.bankName),
    "",
    domesticTexts.electronic,
    "",
    ...join("Odgovorna osoba: ", company.responsiblePerson),
  ];
}

export function InvoiceLayout({ invoice, company, lang }: Pick<TemplateProps, "invoice" | "company"> & { lang: Lang }) {
  const L = LABELS[lang];
  const { client, currency, totals } = invoice;
  const cur = lang === "bs" ? "BAM" : currency;
  const issuer = issuerLines(company);
  const hasWht = totals.whtMinor !== 0 || (invoice.whtPercent ?? 0) !== 0;
  const taxLabel = totals.vatMinor === 0 ? `${L.tax} (0%):` : `${L.tax}:`;
  const balance = lang === "bs" ? totals.grossMinor : totals.payableMinor;
  const clientLines = [
    ...client.address.split("\n").map((l) => l.trim()).filter(Boolean),
    ...(client.idNumber ? [`${idLabel(client.address, lang)}: ${client.idNumber}`] : []),
    ...(client.vatNumber ? [`${lang === "bs" ? "PDV broj" : "VAT"}: ${client.vatNumber}`] : []),
  ];

  return (
    <Document title={`${lang === "en" ? "Invoice" : "Račun"} ${invoice.number}`} author={company.legalName}>
      <Page size="A4" style={s.page}>
        <View style={s.header}>
          <View style={{ maxWidth: 300, paddingTop: 2 }}>
            <Text style={[s.line, s.bold]}>{issuer.bold}</Text>
            <Lines lines={[...issuer.rest, ...(lang === "bs" && company.idNumber ? [`ID broj: ${company.idNumber}`] : [])]} />
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={s.title}>{L.title}</Text>
            <Text style={s.titleNumber}># {invoice.number}</Text>
          </View>
        </View>

        <View style={s.meta}>
          <View style={s.billTo}>
            <Text style={[s.line, s.muted, { marginBottom: 6 }]}>{L.billTo}</Text>
            <Text style={[s.line, s.bold]}>{client.name}</Text>
            <Lines lines={clientLines} />
          </View>
          <View style={s.metaRight}>
            <MetaRow label={L.date} value={invoiceDate(invoice.date, lang)} />
            {invoice.paymentTermDays > 0 ? <MetaRow label={L.terms} value={L.days(invoice.paymentTermDays)} /> : null}
            {invoice.deliveryTerms ? <MetaRow label={L.delivery} value={invoice.deliveryTerms} /> : null}
            <View style={s.bar}>
              <Text style={[s.barText, { width: LABEL_WIDTH, textAlign: "right" }]}>{L.balance}</Text>
              <Text style={[s.barText, { width: VALUE_WIDTH, textAlign: "right" }]}>{money(balance, cur, lang)}</Text>
            </View>
          </View>
        </View>

        <View style={s.table}>
          <View style={s.tableHead} fixed>
            <Text style={[s.th, s.colItem]}>{L.item}</Text>
            <Text style={[s.th, s.colQty, s.thDivider]}>{L.quantity}</Text>
            <Text style={[s.th, s.colNum, s.thDivider]}>{L.rate}</Text>
            <Text style={[s.th, s.colNum, s.thDivider]}>{L.amount}</Text>
          </View>
          {invoice.items.map((item, i) => (
            <View key={i} style={[s.row, i === 0 ? { paddingTop: 9 } : {}]} wrap={false}>
              <Text style={[s.td, s.colItem, s.bold]}>{item.description}</Text>
              <Text style={[s.td, s.colQty]}>{String(item.quantity).replace(".", lang === "bs" ? "," : ".")}</Text>
              <Text style={[s.td, s.colNum]}>{money(item.unitPriceMinor, cur, lang)}</Text>
              <Text style={[s.td, s.colNum]}>{money(lineAmounts(item).totalMinor, cur, lang)}</Text>
            </View>
          ))}
        </View>

        <View style={s.totals} wrap={false}>
          {[
            { label: L.subtotal, value: totals.netMinor },
            { label: taxLabel, value: totals.vatMinor },
            ...(hasWht ? [{ label: `${L.wht}${invoice.whtPercent ? ` (${invoice.whtPercent}%)` : ""}:`, value: -totals.whtMinor }] : []),
            { label: L.total, value: totals.grossMinor },
          ].map((r) => (
            <View key={r.label} style={s.totalRow}>
              <Text style={[s.line, s.metaLabel, { width: 220 }]}>{r.label}</Text>
              <Text style={[s.line, s.metaValue]}>{money(r.value, cur, lang)}</Text>
            </View>
          ))}
        </View>

        <View style={s.notes} wrap={false}>
          <Text style={[s.line, s.muted, { marginBottom: 6 }]}>{L.notes}</Text>
          <Lines lines={notesFor(invoice, company, lang)} style={{ lineHeight: 1.35 }} />
        </View>
      </Page>
    </Document>
  );
}
