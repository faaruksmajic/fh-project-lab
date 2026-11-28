/**
 * Layout pieces shared by the domestic and foreign invoice templates: page
 * frame, items table, totals block and footer with company details.
 * Measurements are in PDF points and follow the company's
 * existing invoices (A4, Arial-metric font).
 */
import { Image, Link, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/stylesheet";
import type { ReactNode } from "react";
import type { InvoiceCompany } from "@/config/company";
import { formatMoney, lineAmounts } from "@/domain/money";
import type { Invoice, IsoDate } from "@/domain/types";

export const FONT_FAMILY = "Arimo";

export interface PdfAssets {
  logo: { data: Buffer; format: "png" | "jpg" };
}

export interface TemplateProps {
  invoice: Invoice;
  assets: PdfAssets;
  /** Who is invoicing: Info firme over the `config/company` fallbacks. */
  company: InvoiceCompany;
}

export const GREY = "#dfdfdf";

export const styles = StyleSheet.create({
  page: {
    fontFamily: FONT_FAMILY,
    fontSize: 10.5,
    color: "#000000",
    paddingTop: 48,
    paddingLeft: 78,
    paddingRight: 41,
    paddingBottom: 92,
  },
  bold: { fontWeight: 700 },
  underline: { textDecoration: "underline" },
  /* react-pdf resolves a unitless lineHeight against the fontSize of the same
     style object, so every text style states both. */
  body: { fontSize: 10.5, lineHeight: 1.25 },
  small: { fontSize: 9, lineHeight: 1.3 },
  client: { fontSize: 11, lineHeight: 1.25 },
  header: { flexDirection: "row", alignItems: "flex-start" },
  logo: { width: 120 },
  clientBlock: { marginLeft: 134, width: 260 },
  metaRow: { flexDirection: "row", marginTop: 26 },
  metaLeft: { flexDirection: "row", width: 230 },
  metaLabels: { width: 88 },
  metaRight: { flexGrow: 1, paddingLeft: 64 },
  table: { marginTop: 10 },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: GREY,
    minHeight: 36,
    alignItems: "center",
    paddingVertical: 4,
  },
  tableRow: { flexDirection: "row", paddingTop: 12, paddingBottom: 4 },
  cell: { paddingHorizontal: 3 },
  cellHead: { fontWeight: 700, textAlign: "center", paddingHorizontal: 2, lineHeight: 1.2, fontSize: 10.5 },
  cellNum: { textAlign: "center", paddingTop: 14 },
  cellText: { textAlign: "left", fontSize: 10.5, lineHeight: 1.2 },
  totals: { marginTop: 16, backgroundColor: GREY, paddingVertical: 10 },
  totalsRow: { flexDirection: "row", paddingVertical: 4.5, paddingLeft: 32 },
  totalsLabel: { flexGrow: 1, fontWeight: 700 },
  totalsCurrency: { width: 34, fontWeight: 700 },
  totalsAmount: { width: 82, textAlign: "right", paddingRight: 24 },
  footer: {
    position: "absolute",
    left: 60,
    right: 58,
    bottom: 34,
    borderTopWidth: 1,
    borderTopColor: "#000000",
    paddingTop: 5,
    fontSize: 11,
    lineHeight: 1.3,
    textAlign: "center",
  },
  link: { color: "#1155cc", textDecoration: "underline" },
});

/** `2026-10-29` -> `29.10.2026`. */
export function formatDate(isoDate: IsoDate): string {
  const [y, m, d] = isoDate.split("-");
  return `${d}.${m}.${y}`;
}

/** Column widths in points for the seven-column items table (sums to 477). */
const COLUMNS = [28, 150, 56, 49, 59, 51, 84] as const;

/** Quantity as entered, comma decimal, no trailing zeros. */
export function formatQuantity(quantity: number): string {
  return String(quantity).replace(".", ",");
}

export function Logo({ assets }: { assets: PdfAssets }) {
  // react-pdf's Image has no alt attribute; the PDF logo is decorative.
  // eslint-disable-next-line jsx-a11y/alt-text
  return <Image src={assets.logo} style={styles.logo} />;
}

export function ItemsTable({ invoice, labels }: { invoice: Invoice; labels: readonly string[] }) {
  return (
    <View style={styles.table}>
      <View style={styles.tableHeader}>
        {labels.map((label, i) => (
          <Text
            key={label}
            style={[styles.cell, styles.cellHead, { width: COLUMNS[i], textAlign: i === 1 ? "left" : "center" }]}
          >
            {label}
          </Text>
        ))}
      </View>
      {invoice.items.map((item, index) => {
        const amounts = lineAmounts(item);
        const numbers = [
          formatQuantity(item.quantity),
          formatMoney(item.unitPriceMinor),
          formatMoney(amounts.netMinor),
          formatMoney(amounts.vatMinor),
          formatMoney(amounts.totalMinor),
        ];
        return (
          <View key={index} style={styles.tableRow} wrap={false}>
            <Text style={[styles.cell, styles.cellNum, { width: COLUMNS[0] }]}>{index + 1}.</Text>
            <Text style={[styles.cell, styles.cellText, { width: COLUMNS[1] }]}>
              {item.description}
            </Text>
            {numbers.map((value, i) => (
              <Text key={i} style={[styles.cell, styles.cellNum, { width: COLUMNS[i + 2] }]}>
                {value}
              </Text>
            ))}
          </View>
        );
      })}
    </View>
  );
}

export interface TotalsRow {
  label: string;
  currency?: string;
  amountMinor: number;
  boldAmount?: boolean;
}

export function TotalsBlock({ rows }: { rows: TotalsRow[] }) {
  return (
    <View style={styles.totals} wrap={false}>
      {rows.map((row) => (
        <View key={row.label} style={styles.totalsRow}>
          <Text style={styles.totalsLabel}>{row.label}</Text>
          <Text style={styles.totalsCurrency}>{row.currency ?? ""}</Text>
          <Text style={[styles.totalsAmount, row.boldAmount ? styles.bold : {}]}>
            {formatMoney(row.amountMinor)}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function Footer({ company }: { company: InvoiceCompany }) {
  return (
    <View style={styles.footer} fixed>
      <Text>
        {company.legalName} {company.address}, Tel: {company.phone}, Email:{" "}
        <Link src={`mailto:${company.email}`} style={styles.link}>
          {company.email}
        </Link>
        , ID: {company.idNumber}, Žiro račun {company.bankAccount}{"\n"}
        {company.bankName}
      </Text>
    </View>
  );
}

export function Paragraph({ children, style }: { children: ReactNode; style?: Style }) {
  return <Text style={[styles.body, style ?? {}]}>{children}</Text>;
}
