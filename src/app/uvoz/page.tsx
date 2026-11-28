import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import { storeForPage } from "@/app/withStore";
import { UvozForm } from "./UvozForm";

export const dynamic = "force-dynamic";

export default async function UvozPage() {
  const store = await storeForPage();
  const registerEmpty = (await store.listInvoices()).length === 0;

  return (
    <Page>
      <PageHeader
        title="Uvoz historije"
        description="Učitaj postojeću datoteku Brojevi faktura.xlsx. Uvoze se listovi po godinama; list Uplate se preskače. Imena klijenata se ujednačavaju, a duplikati brojeva i brojevi bez vodećih nula ostaju označeni za provjeru. Uvoz je moguć samo dok je evidencija prazna."
      />
      <UvozForm registerEmpty={registerEmpty} />
    </Page>
  );
}
