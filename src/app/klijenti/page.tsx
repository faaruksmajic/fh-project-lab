import { ClientsView, type ClientWithStats } from "@/components/ClientsView";
import { Page } from "@/components/ui/Page";
import { clientNameKey } from "@/import/normalize";
import { listClients } from "@/services/clients";
import { storeForPage } from "@/app/withStore";

export const dynamic = "force-dynamic";

export default async function KlijentiPage() {
  const store = await storeForPage();
  const [clients, invoices] = await Promise.all([listClients(store), store.listInvoices()]);

  // Invoices count towards a client by its id, or by name for history rows without one; stornirane are left out.
  const withStats: ClientWithStats[] = clients.map((c) => {
    const key = clientNameKey(c.name);
    const own = invoices.filter(
      (i) => i.state !== "Stornirana" && (i.clientId === c.id || (!i.clientId && clientNameKey(i.client.name) === key)),
    );
    return { ...c, invoiceCount: own.length, invoicedMinor: own.reduce((s, i) => s + i.amountBamMinor, 0) };
  });

  return (
    <Page>
      <ClientsView clients={withStats} />
    </Page>
  );
}
