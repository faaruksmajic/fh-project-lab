/**
 * Domestic invoice (Bosnian, BAM), laid out after the company's existing
 * domestic invoice: logo, "RAČUN Za:" client block, number and terms, items
 * table, grey totals block, PDV exemption note, payment terms, electronic
 * validity note, responsible person and the company footer.
 */
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { domesticTexts, domesticVatExemption } from "@/config/company";
import {
  Footer,
  ItemsTable,
  Logo,
  Paragraph,
  TotalsBlock,
  formatDate,
  styles,
  type TemplateProps,
} from "./common";

const COLUMN_LABELS = [
  "In",
  "Opis proizvoda/Usluga",
  "Količina",
  "Jed. cijena",
  "Iznos bez PDV",
  "Iznos PDV-a",
  "Ukupno sa PDV",
] as const;

export function DomesticInvoice({ invoice, assets, company }: TemplateProps) {
  const { client, totals } = invoice;
  return (
    <Document title={`Račun ${invoice.number}`} author={company.legalName}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Logo assets={assets} />
          <View style={[styles.clientBlock, { marginTop: 66 }]}>
            <Text style={[styles.bold, { fontSize: 11.5, marginBottom: 10 }]}>RAČUN Za:</Text>
            <Text style={[styles.bold, styles.client, { fontSize: 11.5 }]}>{client.name}</Text>
            <Paragraph style={styles.client}>{client.address}</Paragraph>
            {client.idNumber ? <Paragraph style={styles.client}>ID broj: {client.idNumber}</Paragraph> : null}
            {client.vatNumber ? <Paragraph style={styles.client}>PDV:{client.vatNumber}</Paragraph> : null}
          </View>
        </View>

        <View style={[styles.metaRow, { marginTop: 34 }]}>
          <View style={styles.metaLeft}>
            <View style={styles.metaLabels}>
              <Text style={[styles.bold, styles.underline, styles.body]}>Broj računa:</Text>
              <Text style={[styles.bold, styles.underline, styles.body]}>Datum računa</Text>
            </View>
            <View>
              <Text style={[styles.bold, styles.body]}>{invoice.number}</Text>
              <Text style={[styles.bold, styles.body]}>{formatDate(invoice.date)}</Text>
            </View>
          </View>
          <View style={[styles.metaRight, { alignItems: "flex-end", paddingRight: 70 }]}>
            <Text style={[styles.bold, styles.body]}>
              <Text style={styles.underline}>Uslovi plaćanja</Text>: {invoice.paymentTermDays} dana
            </Text>
            <Text style={[styles.bold, styles.body]}>
              <Text style={styles.underline}>Uslovi isporuke:</Text> {invoice.deliveryTerms ?? ""}
            </Text>
          </View>
        </View>

        <ItemsTable invoice={invoice} labels={COLUMN_LABELS} />

        <TotalsBlock
          rows={[
            { label: "Ukupno za plaćanje", currency: "BAM", amountMinor: totals.netMinor },
            { label: "Iznos PDV-a", amountMinor: totals.vatMinor },
            { label: "Ukupno sa PDV-om", currency: "BAM", amountMinor: totals.grossMinor, boldAmount: true },
          ]}
        />

        <Paragraph style={{ marginTop: 16 }}>“ {domesticVatExemption(company)} “</Paragraph>

        <View style={{ marginTop: 40 }}>
          <Paragraph>Rok plaćanja {invoice.paymentTermDays} dana.</Paragraph>
          <Paragraph>Reklamacija {company.complaintDays} dana.</Paragraph>
          <Paragraph>Žiro račun broj {company.bankAccount}</Paragraph>
        </View>

        <Paragraph style={{ marginTop: 40 }}>{domesticTexts.electronic}</Paragraph>

        <View style={{ marginTop: 64 }}>
          <Paragraph>Odgovorna osoba</Paragraph>
          <Paragraph>{company.responsiblePerson}</Paragraph>
        </View>

        <Footer company={company} />
      </Page>
    </Document>
  );
}
