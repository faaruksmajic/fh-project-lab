/** Foreign invoice (English, the client's currency), in the layout of FH Project Lab's invoices. */
import type { TemplateProps } from "./common";
import { InvoiceLayout } from "./InvoiceLayout";

export { conversionNote, idLabel } from "./InvoiceLayout";

export function ForeignInvoice({ invoice, company }: TemplateProps) {
  return <InvoiceLayout invoice={invoice} company={company} lang="en" />;
}
