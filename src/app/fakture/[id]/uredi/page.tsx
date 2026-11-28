import { notFound } from "next/navigation";
import { InvoiceForm } from "@/components/InvoiceForm";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import { canEdit } from "@/domain/lifecycle";
import { listClients } from "@/services/clients";
import { storeForPage } from "@/app/withStore";
import { editInvoiceAction } from "../../actions";
import { invoiceToFormValues } from "../../form";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export default async function UrediFakturuPage({ params }: Props) {
  const { id } = await params;
  const store = await storeForPage();
  const invoice = await store.getInvoice(id);
  if (!invoice) notFound();

  const editable = canEdit(invoice.state);
  if (!editable.ok) {
    return (
      <Page>
        <PageHeader
          title={`Faktura ${invoice.number}`}
          crumbs={[
            { href: "/", label: "Fakture" },
            { href: `/fakture/${invoice.id}`, label: `Faktura ${invoice.number}` },
          ]}
          crumbLabel="Izmjena"
        />
        <Alert tone="warning" role="alert">
          {editable.error.message}
        </Alert>
        <ButtonLink href={`/fakture/${invoice.id}`} variant="secondary">
          Nazad na fakturu
        </ButtonLink>
      </Page>
    );
  }

  const clients = await listClients(store);

  return (
    <Page>
      <InvoiceForm
        clients={clients}
        initial={invoiceToFormValues(invoice)}
        action={editInvoiceAction.bind(null, invoice.id)}
        mode="edit"
        heading={`Uredi fakturu ${invoice.number}`}
        cancelHref={`/fakture/${invoice.id}`}
      />
    </Page>
  );
}
