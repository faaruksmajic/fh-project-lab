/** Domestic invoice (Bosnian, BAM), in the shared layout of FH Project Lab's invoices. */
import type { TemplateProps } from "./common";
import { InvoiceLayout } from "./InvoiceLayout";

export function DomesticInvoice({ invoice, company }: TemplateProps) {
  return <InvoiceLayout invoice={invoice} company={company} lang="bs" />;
}
