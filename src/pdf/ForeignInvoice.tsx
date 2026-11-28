/**
 * Foreign invoice (English, client's currency), laid out after the company's
 * existing Horvath invoice: "INVOICE TO:" block, number and terms, items table,
 * grey totals block with withholding tax and the BAM equivalent, VAT exemption
 * and exchange-rate notes, bank block with IBAN/SWIFT, electronic validity
 * note, responsible person and the company footer. The BF reference is
 * register-only and is never printed.
 */
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { foreignTexts } from "@/config/company";
import type { Invoice } from "@/domain/types";
import {
  Footer,
  ItemsTable,
  Logo,
  Paragraph,
  TotalsBlock,
  formatDate,
  styles,
  type TemplateProps,
  type TotalsRow,
} from "./common";

/**
 * Exchange-rate note as printed: the text the user entered. Invoices created
 * before manual entry stored a rate, which is still appended to their note.
 */
export function conversionNote(invoice: Invoice): string {
  if (!invoice.rate) return invoice.rateNote?.trim() ?? "";
  const rateDisplay = (invoice.rate ?? "").replace(".", ",");
  const rateLine = `1 ${invoice.currency} = ${rateDisplay} BAM`;
  const source = invoice.rateNote?.trim() || foreignTexts.defaultRateNote;
  if (source.includes(rateLine)) return source;
  return `${source.replace(/[\s:.]+$/, "")}: ${rateLine}`;
}

/** Croatian companies are identified by their OIB; everyone else gets a plain "ID". */
export function idLabel(address: string): string {
  return /hrvatska|croatia/i.test(address) ? "OIB" : "ID";
}

/**
 * Totals rows. With withholding tax (Horvath-style) the block shows the invoice
 * amount, WHT and the amount for payment; without it (the EUR invoices) only the
 * three rows those invoices always had.
 */
export function foreignTotalsRows(invoice: Invoice): TotalsRow[] {
  const { totals, currency } = invoice;
  const hasWht = totals.whtMinor !== 0 || (invoice.whtPercent ?? 0) !== 0;
  if (!hasWht) {
    return [
      { label: `Total ${currency} for payment`, currency, amountMinor: totals.payableMinor },
      { label: `VAT BAM/${currency}`, amountMinor: totals.vatMinor },
      { label: "Total BAM for payment", currency: "BAM", amountMinor: totals.bamMinor },
    ];
  }
  return [
    { label: `Total ${currency} (invoice amount)`, currency, amountMinor: totals.grossMinor },
    { label: "VAT", amountMinor: totals.vatMinor },
    {
      label: invoice.whtPercent ? `Withholding tax (WHT) ${invoice.whtPercent}%` : "Withholding tax (WHT)",
      currency,
      amountMinor: -totals.whtMinor,
    },
    { label: `Total ${currency} for payment`, currency, amountMinor: totals.payableMinor },
    { label: "Total BAM", currency: "BAM", amountMinor: totals.bamMinor },
  ];
}

export function ForeignInvoice({ invoice, assets, company }: TemplateProps) {
  const { client, currency } = invoice;
  const columnLabels = [
    "It",
    "Description",
    "Quantity",
    "Price UN",
    "Net Amount",
    "VAT",
    `Total in ${currency}`,
  ];
  return (
    <Document title={`Invoice ${invoice.number}`} author={company.legalName}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Logo assets={assets} />
          <View style={[styles.clientBlock, { marginTop: 38, marginLeft: 118 }]}>
            <Text style={[styles.bold, { fontSize: 11.5, marginBottom: 6 }]}>INVOICE TO:</Text>
            <Text style={[styles.bold, { fontSize: 11.5, marginBottom: 4 }]}>{client.name}</Text>
            <Paragraph style={{ fontSize: 11.5, lineHeight: 1.5 }}>{client.address}</Paragraph>
            {client.idNumber ? (
              <Paragraph style={{ fontSize: 11.5, lineHeight: 1.5 }}>
                {idLabel(client.address)}: {client.idNumber}
              </Paragraph>
            ) : null}
            {client.vatNumber ? (
              <Paragraph style={{ fontSize: 11.5, lineHeight: 1.5 }}>VAT: {client.vatNumber}</Paragraph>
            ) : null}
          </View>
        </View>

        <View style={[styles.metaRow, { marginTop: 46 }]}>
          <View style={styles.metaLeft}>
            <View style={styles.metaLabels}>
              <Text style={[styles.bold, styles.underline, styles.body]}>INVOICE-No:</Text>
              <Text style={[styles.bold, styles.underline, styles.body]}>INVOICE-Date:</Text>
            </View>
            <View>
              <Text style={[styles.bold, styles.body]}>{invoice.number}</Text>
              <Text style={[styles.bold, styles.body]}>{formatDate(invoice.date)}</Text>
            </View>
          </View>
          <View style={styles.metaRight}>
            <Text style={[styles.bold, styles.body]}>
              <Text style={styles.underline}>Terms of payment</Text>: {invoice.paymentTermDays} days
            </Text>
            <Text style={[styles.bold, styles.body]}>
              <Text style={styles.underline}>Terms of delivery:</Text> {invoice.deliveryTerms ?? ""}
            </Text>
          </View>
        </View>

        <ItemsTable invoice={invoice} labels={columnLabels} />

        <TotalsBlock rows={foreignTotalsRows(invoice)} />

        <Paragraph style={{ ...styles.small, marginTop: 26 }}>{foreignTexts.vatExemption}</Paragraph>
        {conversionNote(invoice) ? (
          <Paragraph style={{ ...styles.small, marginTop: 12 }}>{conversionNote(invoice)}</Paragraph>
        ) : null}
        <Paragraph style={{ ...styles.small, marginTop: 12 }}>{foreignTexts.paymentIntro}</Paragraph>

        <View style={{ marginTop: 10 }}>
          <Paragraph>{company.bankAccountHolder}</Paragraph>
          <Paragraph>{company.bankAddress}</Paragraph>
          <Paragraph>SWIFT: {company.swift}</Paragraph>
          <Paragraph>IBAN: {company.iban}</Paragraph>
          <Paragraph>Account number: {company.bankAccount}</Paragraph>
        </View>

        <Paragraph style={{ ...styles.small, marginTop: 12 }}>{foreignTexts.electronic}</Paragraph>

        <View style={{ flexDirection: "row", marginTop: 16 }}>
          <Text style={[styles.small, { width: 80 }]}>Respons.Person</Text>
          <Text style={styles.small}>{company.shortName}</Text>
        </View>

        <Footer company={company} />
      </Page>
    </Document>
  );
}
