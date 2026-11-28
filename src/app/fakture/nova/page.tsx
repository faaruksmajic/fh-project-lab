import { InvoiceForm } from "@/components/InvoiceForm";
import { Page } from "@/components/ui/Page";
import { nextSeq } from "@/domain/numbering";
import { listClients } from "@/services/clients";
import { storeForPage } from "@/app/withStore";
import { createInvoiceAction } from "../actions";
import { emptyInvoiceFormValues } from "../form";

export const dynamic = "force-dynamic";

export default async function NovaFakturaPage() {
  const store = await storeForPage();
  const [clients, rows] = await Promise.all([listClients(store), store.listInvoices()]);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <Page>
      <InvoiceForm
        clients={clients}
        initial={emptyInvoiceFormValues(today, rows.length ? nextSeq(rows) : undefined)}
        action={createInvoiceAction}
        mode="create"
        heading="Nova faktura"
        registerEmpty={rows.length === 0}
        numbering={{ next: nextSeq(rows), taken: rows.map((r) => ({ seq: r.seq, number: r.number })) }}
      />
    </Page>
  );
}
