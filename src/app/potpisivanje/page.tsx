import { PdfSigner } from "@/components/signing/PdfSigner";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import { storeForPage } from "@/app/withStore";

export const dynamic = "force-dynamic";

export default async function PotpisivanjePage() {
  // Only checks the session; the document itself never reaches the server.
  await storeForPage();

  return (
    <Page>
      <PageHeader title="Potpisivanje" description="Učitaj PDF, stavi pečat, potpis ili oboje gdje treba i preuzmi potpisani dokument." />
      <PdfSigner />
    </Page>
  );
}
